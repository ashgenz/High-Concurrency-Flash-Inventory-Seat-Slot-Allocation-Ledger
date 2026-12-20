package com.flashledger.allocation;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.orm.ObjectOptimisticLockingFailureException;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ThreadLocalRandom;

@Service
public class AllocationService {

    private final Map<String, PoolState> pools = new ConcurrentHashMap<>();
    private final Map<String, IdempotencyEntry> idempotencyMap = new ConcurrentHashMap<>();

    @Value("${flashledger.default-ttl-ms:120000}")
    private long defaultTtlMs;

    @Value("${flashledger.jitter-max-ms:1500}")
    private long jitterMaxMs;

    @Value("${flashledger.max-active-holds-per-user:100}")
    private int maxActiveHoldsPerUser;

    public void ensurePoolSeeded(String poolId, String label, int totalCapacity, int shardCount) {
        pools.computeIfAbsent(poolId, id -> {
            List<ShardState> shards = new ArrayList<>();
            int base = totalCapacity / shardCount;
            int rem = totalCapacity % shardCount;
            for (int i = 0; i < shardCount; i++) {
                int cap = base + (i < rem ? 1 : 0);
                shards.add(new ShardState("shard-" + i, cap, 0, 0, 1L));
            }
            return new PoolState(id, label, totalCapacity, shards);
        });
    }

    public Map<String, Object> getPoolSnapshot(String poolId) {
        PoolState pool = pools.get(poolId);
        if (pool == null) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "POOL_NOT_FOUND");
        }
        synchronized (pool) {
            expireDueHoldsLocked(pool, false);
            return buildSnapshotLocked(pool);
        }
    }

    @Transactional
    public Map<String, Object> createHold(String idempotencyKey, Map<String, Object> req) {
        String poolId = Objects.toString(req.getOrDefault("poolId", "coldplay-vip"));
        String userId = Objects.toString(req.getOrDefault("userId", "guest-user"));
        @SuppressWarnings("unchecked")
        List<String> seatIds = req.get("seatIds") instanceof List<?> list
                ? list.stream().map(Object::toString).toList()
                : List.of();
        int qty = seatIds.isEmpty()
                ? Integer.parseInt(Objects.toString(req.getOrDefault("quantity", "1")))
                : seatIds.size();

        if (qty <= 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "INVALID_QUANTITY");
        }

        String effectiveKey = (idempotencyKey == null || idempotencyKey.isBlank())
                ? "idem-" + UUID.randomUUID()
                : idempotencyKey.trim();

        String payloadHash = sha256(poolId + "|" + userId + "|" + qty + "|" + String.join(",", seatIds));
        IdempotencyEntry existing = idempotencyMap.get(effectiveKey);
        if (existing != null) {
            if (!existing.payloadHash().equals(payloadHash)) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "IDEMPOTENCY_PAYLOAD_MISMATCH");
            }
            Map<String, Object> replay = new LinkedHashMap<>(existing.response());
            replay.put("replayed", true);
            return replay;
        }

        PoolState pool = pools.get(poolId);
        if (pool == null) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "POOL_NOT_FOUND");
        }

        int maxRetries = 5;
        for (int attempt = 0; attempt < maxRetries; attempt++) {
            try {
                synchronized (pool) {
                    expireDueHoldsLocked(pool, false);

                    long activeUserHolds = pool.holds.values().stream()
                            .filter(h -> userId.equals(h.userId) && "HELD".equals(h.status))
                            .count();
                    if (activeUserHolds >= maxActiveHoldsPerUser) {
                        throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "USER_ACTIVE_HOLD_LIMIT_EXCEEDED");
                    }

                    int availableTotal = pool.shards.stream().mapToInt(ShardState::getAvailable).sum();
                    if (availableTotal < qty) {
                        throw new ResponseStatusException(HttpStatus.CONFLICT, "INSUFFICIENT_CAPACITY");
                    }

                    int startIdx = ThreadLocalRandom.current().nextInt(pool.shards.size());
                    int remaining = qty;
                    List<Map<String, Object>> allocated = new ArrayList<>();

                    for (int offset = 0; offset < pool.shards.size() && remaining > 0; offset++) {
                        ShardState shard = pool.shards.get((startIdx + offset) % pool.shards.size());
                        if (shard.getAvailable() > 0) {
                            int take = Math.min(shard.getAvailable(), remaining);
                            long expectedVer = shard.getVersion();
                            shard.setAvailable(shard.getAvailable() - take);
                            shard.setHeld(shard.getHeld() + take);
                            shard.setVersion(expectedVer + 1L);
                            remaining -= take;
                            Map<String, Object> allocItem = new LinkedHashMap<>();
                            allocItem.put("shardId", shard.getShardId());
                            allocItem.put("qty", take);
                            allocated.add(allocItem);
                        }
                    }

                    long jitter = ThreadLocalRandom.current().nextLong(0, jitterMaxMs + 1);
                    long expiresAtEpochMs = Instant.now().toEpochMilli() + defaultTtlMs + jitter;
                    String holdId = "hold-" + UUID.randomUUID().toString().substring(0, 8);

                    HoldRecord hold = new HoldRecord(
                            holdId, poolId, userId, qty, seatIds, allocated,
                            "HELD", expiresAtEpochMs, Instant.now().toEpochMilli()
                    );
                    pool.holds.put(holdId, hold);
                    appendLedgerLocked(pool, holdId, "HELD", qty, seatIds);

                    Map<String, Object> resp = new LinkedHashMap<>();
                    resp.put("hold", hold.toMap());
                    resp.put("poolSnapshot", buildSnapshotLocked(pool));
                    resp.put("replayed", false);

                    idempotencyMap.put(effectiveKey, new IdempotencyEntry(payloadHash, resp, 201));
                    return resp;
                }
            } catch (ObjectOptimisticLockingFailureException ex) {
                if (attempt == maxRetries - 1) {
                    throw new ResponseStatusException(HttpStatus.CONFLICT, "OPTIMISTIC_LOCK_CONTENTION");
                }
            }
        }
        throw new ResponseStatusException(HttpStatus.CONFLICT, "ALLOCATION_FAILED");
    }

    @Transactional
    public Map<String, Object> confirmHold(String poolId, String holdId) {
        PoolState pool = pools.get(poolId);
        if (pool == null) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "POOL_NOT_FOUND");
        }
        synchronized (pool) {
            HoldRecord hold = pool.holds.get(holdId);
            if (hold == null) {
                throw new ResponseStatusException(HttpStatus.NOT_FOUND, "HOLD_NOT_FOUND");
            }
            if ("HELD".equals(hold.status) && Instant.now().toEpochMilli() > hold.expiresAtEpochMs) {
                expireSingleHoldLocked(pool, hold, true);
                throw new ResponseStatusException(HttpStatus.CONFLICT, "LATE_PAYMENT_CONFLICT");
            }
            if (!"HELD".equals(hold.status)) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "INVALID_HOLD_STATE");
            }
            for (Map<String, Object> alloc : hold.allocatedShards) {
                String shardId = Objects.toString(alloc.get("shardId"));
                int qty = Integer.parseInt(Objects.toString(alloc.get("qty")));
                pool.shards.stream().filter(s -> s.getShardId().equals(shardId)).findFirst().ifPresent(s -> {
                    s.setHeld(s.getHeld() - qty);
                    s.setSold(s.getSold() + qty);
                    s.setVersion(s.getVersion() + 1L);
                });
            }
            hold.status = "CONFIRMED";
            appendLedgerLocked(pool, holdId, "CONFIRMED", hold.quantity, hold.seatIds);

            Map<String, Object> resp = new LinkedHashMap<>();
            resp.put("hold", hold.toMap());
            resp.put("poolSnapshot", buildSnapshotLocked(pool));
            return resp;
        }
    }

    @Transactional
    public Map<String, Object> expireHold(String poolId, String holdId) {
        PoolState pool = pools.get(poolId);
        if (pool == null) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "POOL_NOT_FOUND");
        }
        synchronized (pool) {
            HoldRecord hold = pool.holds.get(holdId);
            if (hold == null) {
                throw new ResponseStatusException(HttpStatus.NOT_FOUND, "HOLD_NOT_FOUND");
            }
            expireSingleHoldLocked(pool, hold, false);
            Map<String, Object> resp = new LinkedHashMap<>();
            resp.put("hold", hold.toMap());
            resp.put("poolSnapshot", buildSnapshotLocked(pool));
            return resp;
        }
    }

    @Scheduled(fixedDelay = 2000)
    public void sweepExpiredHolds() {
        for (PoolState pool : pools.values()) {
            synchronized (pool) {
                expireDueHoldsLocked(pool, false);
            }
        }
    }

    private void expireDueHoldsLocked(PoolState pool, boolean latePaymentConflict) {
        long now = Instant.now().toEpochMilli();
        for (HoldRecord hold : pool.holds.values()) {
            if ("HELD".equals(hold.status) && now > hold.expiresAtEpochMs) {
                expireSingleHoldLocked(pool, hold, latePaymentConflict);
            }
        }
    }

    private void expireSingleHoldLocked(PoolState pool, HoldRecord hold, boolean latePaymentConflict) {
        if (!"HELD".equals(hold.status)) return;
        for (Map<String, Object> alloc : hold.allocatedShards) {
            String shardId = Objects.toString(alloc.get("shardId"));
            int qty = Integer.parseInt(Objects.toString(alloc.get("qty")));
            pool.shards.stream().filter(s -> s.getShardId().equals(shardId)).findFirst().ifPresent(s -> {
                s.setHeld(s.getHeld() - qty);
                s.setAvailable(s.getAvailable() + qty);
                s.setVersion(s.getVersion() + 1L);
            });
        }
        hold.status = "EXPIRED";
        appendLedgerLocked(pool, hold.holdId, latePaymentConflict ? "LATE_PAYMENT_CONFLICT" : "EXPIRED", hold.quantity, hold.seatIds);
    }

    private void appendLedgerLocked(PoolState pool, String holdId, String eventType, int quantity, List<String> seatIds) {
        Map<String, Object> entry = new LinkedHashMap<>();
        entry.put("id", "led-" + UUID.randomUUID().toString().substring(0, 8));
        entry.put("holdId", holdId);
        entry.put("poolId", pool.poolId);
        entry.put("event", eventType);
        entry.put("quantity", quantity);
        entry.put("seatIds", seatIds);
        entry.put("timestamp", Instant.now().toString());
        pool.ledger.addFirst(entry);
        if (pool.ledger.size() > 500) {
            pool.ledger.removeLast();
        }
    }

    private Map<String, Object> buildSnapshotLocked(PoolState pool) {
        int available = pool.shards.stream().mapToInt(ShardState::getAvailable).sum();
        int held = pool.shards.stream().mapToInt(ShardState::getHeld).sum();
        int sold = pool.shards.stream().mapToInt(ShardState::getSold).sum();

        Map<String, Object> snap = new LinkedHashMap<>();
        snap.put("id", pool.poolId);
        snap.put("label", pool.label);
        snap.put("totalCapacity", pool.totalCapacity);
        snap.put("available", available);
        snap.put("held", held);
        snap.put("sold", sold);
        snap.put("invariantValid", pool.totalCapacity == (available + held + sold) && available >= 0 && held >= 0 && sold >= 0);
        snap.put("shards", pool.shards.stream().map(ShardState::toMap).toList());
        snap.put("holds", pool.holds.values().stream().map(HoldRecord::toMap).toList());
        snap.put("ledger", List.copyOf(pool.ledger));
        return snap;
    }

    private static String sha256(String input) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] digest = md.digest(input.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    private record IdempotencyEntry(String payloadHash, Map<String, Object> response, int httpStatus) {}

    private static final class PoolState {
        final String poolId;
        final String label;
        final int totalCapacity;
        final List<ShardState> shards;
        final Map<String, HoldRecord> holds = new LinkedHashMap<>();
        final Deque<Map<String, Object>> ledger = new ArrayDeque<>();

        PoolState(String poolId, String label, int totalCapacity, List<ShardState> shards) {
            this.poolId = poolId;
            this.label = label;
            this.totalCapacity = totalCapacity;
            this.shards = shards;
        }
    }

    private static final class ShardState {
        private final String shardId;
        private int available;
        private int held;
        private int sold;
        private long version;

        ShardState(String shardId, int available, int held, int sold, long version) {
            this.shardId = shardId;
            this.available = available;
            this.held = held;
            this.sold = sold;
            this.version = version;
        }

        public String getShardId() { return shardId; }
        public int getAvailable() { return available; }
        public void setAvailable(int available) { this.available = available; }
        public int getHeld() { return held; }
        public void setHeld(int held) { this.held = held; }
        public int getSold() { return sold; }
        public void setSold(int sold) { this.sold = sold; }
        public long getVersion() { return version; }
        public void setVersion(long version) { this.version = version; }

        Map<String, Object> toMap() {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("shardId", shardId);
            m.put("available", available);
            m.put("held", held);
            m.put("sold", sold);
            m.put("version", version);
            return m;
        }
    }

    private static final class HoldRecord {
        final String holdId;
        final String poolId;
        final String userId;
        final int quantity;
        final List<String> seatIds;
        final List<Map<String, Object>> allocatedShards;
        String status;
        final long expiresAtEpochMs;
        final long createdAtEpochMs;

        HoldRecord(String holdId, String poolId, String userId, int quantity, List<String> seatIds,
                   List<Map<String, Object>> allocatedShards, String status, long expiresAtEpochMs, long createdAtEpochMs) {
            this.holdId = holdId;
            this.poolId = poolId;
            this.userId = userId;
            this.quantity = quantity;
            this.seatIds = seatIds;
            this.allocatedShards = allocatedShards;
            this.status = status;
            this.expiresAtEpochMs = expiresAtEpochMs;
            this.createdAtEpochMs = createdAtEpochMs;
        }

        Map<String, Object> toMap() {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("holdId", holdId);
            m.put("poolId", poolId);
            m.put("userId", userId);
            m.put("quantity", quantity);
            m.put("seatIds", seatIds);
            m.put("allocatedShards", allocatedShards);
            m.put("status", status);
            m.put("expiresAt", expiresAtEpochMs);
            m.put("createdAt", createdAtEpochMs);
            return m;
        }
    }
}
