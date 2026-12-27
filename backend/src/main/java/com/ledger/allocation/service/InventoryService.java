package com.ledger.allocation.service;

import com.ledger.allocation.api.dto.request.CreateSlotRequest;
import com.ledger.allocation.api.dto.response.BalanceResponse;
import com.ledger.allocation.api.dto.response.SeatResponse;
import com.ledger.allocation.api.dto.response.ShardResponse;
import com.ledger.allocation.api.dto.response.SlotResponse;
import com.ledger.allocation.api.dto.response.TierResponse;
import com.ledger.allocation.domain.entity.InventoryShard;
import com.ledger.allocation.domain.entity.InventorySlot;
import com.ledger.allocation.domain.entity.ReservationHold;
import com.ledger.allocation.domain.entity.Seat;
import com.ledger.allocation.domain.enums.SeatStatus;
import com.ledger.allocation.domain.exception.BadRequestException;
import com.ledger.allocation.domain.exception.NotFoundException;
import com.ledger.allocation.infrastructure.time.ClockProvider;
import com.ledger.allocation.repository.InventoryShardRepository;
import com.ledger.allocation.repository.InventorySlotRepository;
import com.ledger.allocation.repository.SeatRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.dao.TransientDataAccessException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Events (slots), their inventory (shards or seats) and the read model
 * total == available + held + sold.
 */
@Service
public class InventoryService {

    private static final Logger log = LoggerFactory.getLogger(InventoryService.class);

    private final InventorySlotRepository slots;
    private final InventoryShardRepository shards;
    private final SeatRepository seats;
    private final ClockProvider clock;
    private final int defaultTtlSeconds;
    private final boolean seedDemoData;

    public InventoryService(InventorySlotRepository slots, InventoryShardRepository shards, SeatRepository seats,
                            ClockProvider clock,
                            @Value("${allocation.default-hold-ttl-seconds:120}") int defaultTtlSeconds,
                            @Value("${app.seed-demo-data:true}") boolean seedDemoData) {
        this.slots = slots;
        this.shards = shards;
        this.seats = seats;
        this.clock = clock;
        this.defaultTtlSeconds = defaultTtlSeconds;
        this.seedDemoData = seedDemoData;
    }

    // ------------------------------------------------------------------ create / read

    @Transactional
    public SlotResponse createSlot(CreateSlotRequest r) {
        InventorySlot slot = new InventorySlot();
        slot.setTitle(r.title());
        slot.setCategory(r.category());
        slot.setVenue(r.venue());
        slot.setStartsAt(r.startsAt());
        slot.setHoldTtlSeconds(r.holdTtlSeconds() != null ? r.holdTtlSeconds() : defaultTtlSeconds);
        slot.setMaxUnitsPerUser(r.maxUnitsPerUser() != null ? r.maxUnitsPerUser() : 4);
        slot.setMaxActiveHoldsPerUser(r.maxActiveHoldsPerUser() != null ? r.maxActiveHoldsPerUser() : 1);
        slot.setUnitPrice(r.unitPrice());
        slot.setSeated(r.seated());
        slot.setCreatedAt(clock.now());

        if (r.seated()) {
            if (r.sections() == null || r.sections().isEmpty()) {
                throw new BadRequestException("SECTIONS_REQUIRED", "A seated event needs at least one section");
            }
            int count = r.sections().stream().mapToInt(s -> s.rows().size() * s.seatsPerRow()).sum();
            slot.setTotalCapacity(count);
            slot.setShardCount(1);
            slot = slots.save(slot);
            List<Seat> created = new ArrayList<>();
            for (CreateSlotRequest.SectionSpec section : r.sections()) {
                for (String row : section.rows()) {
                    for (int n = 1; n <= section.seatsPerRow(); n++) {
                        Seat seat = new Seat();
                        seat.setSlotId(slot.getId());
                        seat.setSeatLabel(row + n);
                        seat.setSection(section.name());
                        seat.setRowLabel(row);
                        seat.setSeatNumber(n);
                        seat.setPrice(section.price());
                        seat.setStatus(SeatStatus.AVAILABLE);
                        created.add(seat);
                    }
                }
            }
            seats.saveAll(created);
        } else {
            int shardCount = r.shardCount() != null ? r.shardCount() : 1;
            shardCount = Math.max(1, Math.min(shardCount, Math.max(1, r.totalCapacity())));
            slot.setTotalCapacity(r.totalCapacity());
            slot.setShardCount(shardCount);
            slot = slots.save(slot);
            int base = r.totalCapacity() / shardCount;
            int remainder = r.totalCapacity() % shardCount;
            for (int i = 0; i < shardCount; i++) {
                InventoryShard shard = new InventoryShard();
                shard.setSlotId(slot.getId());
                shard.setShardIndex(i);
                shard.setAvailableCount(base + (i < remainder ? 1 : 0));
                shard.setHeldCount(0);
                shard.setSoldCount(0);
                shards.save(shard);
            }
        }
        return toResponse(slot);
    }

    @Transactional(readOnly = true)
    public List<SlotResponse> listSlots() {
        return slots.findAll().stream().map(this::toResponse).toList();
    }

    @Transactional(readOnly = true)
    public SlotResponse getSlot(Long slotId) {
        return toResponse(getSlotEntity(slotId));
    }

    public InventorySlot getSlotEntity(Long slotId) {
        return slots.findById(slotId)
                .orElseThrow(() -> new NotFoundException("SLOT_NOT_FOUND", "No event with id " + slotId));
    }

    @Transactional(readOnly = true)
    public List<SeatResponse> seats(Long slotId) {
        getSlotEntity(slotId);
        return seats.findBySlotIdOrderByIdAsc(slotId).stream()
                .map(s -> new SeatResponse(s.getId(), s.getSeatLabel(), s.getSection(), s.getRowLabel(),
                        s.getSeatNumber(), s.getPrice(), s.getStatus().name()))
                .toList();
    }

    @Transactional(readOnly = true)
    public List<ShardResponse> shards(Long slotId) {
        getSlotEntity(slotId);
        return shards.findBySlotIdOrderByShardIndexAsc(slotId).stream()
                .map(s -> new ShardResponse(s.getShardIndex(), s.getAvailableCount(), s.getHeldCount(),
                        s.getSoldCount(), s.getVersion() == null ? 0 : s.getVersion()))
                .toList();
    }

    @Transactional(readOnly = true)
    public List<TierResponse> tiers(Long slotId) {
        getSlotEntity(slotId);
        Map<String, int[]> countsBySection = new LinkedHashMap<>();
        Map<String, Integer> priceBySection = new LinkedHashMap<>();
        for (Seat seat : seats.findBySlotIdOrderByIdAsc(slotId)) {
            int[] c = countsBySection.computeIfAbsent(seat.getSection(), k -> new int[4]);
            priceBySection.putIfAbsent(seat.getSection(), seat.getPrice());
            c[0]++;
            if (seat.getStatus() == SeatStatus.AVAILABLE) {
                c[1]++;
            } else if (seat.getStatus() == SeatStatus.HELD) {
                c[2]++;
            } else if (seat.getStatus() == SeatStatus.SOLD) {
                c[3]++;
            }
        }
        return countsBySection.entrySet().stream()
                .map(e -> {
                    int[] c = e.getValue();
                    return new TierResponse(e.getKey(), priceBySection.get(e.getKey()), c[0], c[1], c[2], c[3]);
                })
                .toList();
    }

    @Transactional(readOnly = true)
    public BalanceResponse balance(Long slotId) {
        InventorySlot slot = getSlotEntity(slotId);
        int[] c = counts(slot);
        int total = slot.getTotalCapacity();
        boolean balanced = total == c[0] + c[1] + c[2] && c[0] >= 0 && c[1] >= 0 && c[2] >= 0;
        return new BalanceResponse(slotId, total, c[0], c[1], c[2], balanced);
    }

    // ------------------------------------------------------------------ inventory movements
    // Called inside the caller's transaction. Optimistic-lock failures propagate so callers retry.

    /** HELD -> AVAILABLE (release / expiry). */
    public void restoreHeld(ReservationHold hold) {
        InventorySlot slot = getSlotEntity(hold.getSlotId());
        if (slot.isSeated()) {
            List<Seat> held = seats.findByHoldId(hold.getId());
            for (Seat s : held) {
                if (s.getStatus() == SeatStatus.HELD) {
                    s.setStatus(SeatStatus.AVAILABLE);
                    s.setHoldId(null);
                }
            }
            seats.saveAllAndFlush(held);
        } else {
            InventoryShard shard = shardOf(hold);
            if (shard.getHeldCount() < hold.getQuantity()) {
                throw new IllegalStateException("Shard held count would go negative for hold " + hold.getId());
            }
            shard.setHeldCount(shard.getHeldCount() - hold.getQuantity());
            shard.setAvailableCount(shard.getAvailableCount() + hold.getQuantity());
            shards.saveAndFlush(shard);
        }
    }

    /** HELD -> SOLD (confirmation). */
    public void commitSold(ReservationHold hold) {
        InventorySlot slot = getSlotEntity(hold.getSlotId());
        if (slot.isSeated()) {
            List<Seat> held = seats.findByHoldId(hold.getId());
            for (Seat s : held) {
                s.setStatus(SeatStatus.SOLD);
            }
            seats.saveAllAndFlush(held);
        } else {
            InventoryShard shard = shardOf(hold);
            if (shard.getHeldCount() < hold.getQuantity()) {
                throw new IllegalStateException("Shard held count would go negative for hold " + hold.getId());
            }
            shard.setHeldCount(shard.getHeldCount() - hold.getQuantity());
            shard.setSoldCount(shard.getSoldCount() + hold.getQuantity());
            shards.saveAndFlush(shard);
        }
    }

    /** SOLD -> AVAILABLE (refund of confirmed seats). */
    public void restoreSoldSeats(List<Seat> seatsToRestore) {
        for (Seat s : seatsToRestore) {
            if (s.getStatus() != SeatStatus.SOLD) {
                throw new IllegalStateException("Seat " + s.getSeatLabel() + " is not SOLD");
            }
            s.setStatus(SeatStatus.AVAILABLE);
            s.setHoldId(null);
        }
        seats.saveAllAndFlush(seatsToRestore);
    }

    /** SOLD -> AVAILABLE (refund of quantity-pool units). */
    public void restoreSoldUnits(ReservationHold hold, int quantity) {
        InventoryShard shard = shardOf(hold);
        if (shard.getSoldCount() < quantity) {
            throw new IllegalStateException("Shard sold count would go negative for hold " + hold.getId());
        }
        shard.setSoldCount(shard.getSoldCount() - quantity);
        shard.setAvailableCount(shard.getAvailableCount() + quantity);
        shards.saveAndFlush(shard);
    }

    /** Price of a hold: sum of seat prices, or quantity x unit price. */
    @Transactional(readOnly = true)
    public long amountFor(ReservationHold hold) {
        InventorySlot slot = getSlotEntity(hold.getSlotId());
        if (slot.isSeated()) {
            return seats.findByHoldId(hold.getId()).stream().mapToLong(Seat::getPrice).sum();
        }
        return (long) hold.getQuantity() * slot.getUnitPrice();
    }

    @Transactional(readOnly = true)
    public List<String> seatLabelsForHold(Long holdId) {
        return seats.findByHoldId(holdId).stream().map(Seat::getSeatLabel).toList();
    }

    /** True for optimistic-lock / lock-timeout style failures that are safe to retry. */
    public static boolean isRetryable(Throwable e) {
        for (Throwable t = e; t != null; t = t.getCause()) {
            if (t instanceof TransientDataAccessException
                    || t instanceof jakarta.persistence.OptimisticLockException
                    || t instanceof org.hibernate.StaleStateException) {
                return true;
            }
            String msg = t.getMessage();
            if (msg != null && (msg.contains("90131") || msg.contains("Concurrent update")
                    || msg.contains("could not serialize") || msg.contains("deadlock"))) {
                return true;
            }
        }
        return false;
    }

    // ------------------------------------------------------------------ helpers

    private InventoryShard shardOf(ReservationHold hold) {
        return shards.findBySlotIdAndShardIndex(hold.getSlotId(), hold.getShardIndex())
                .orElseThrow(() -> new IllegalStateException("Missing shard " + hold.getShardIndex()));
    }

    /** [available, held, sold] */
    private int[] counts(InventorySlot slot) {
        if (slot.isSeated()) {
            return new int[]{
                    (int) seats.countBySlotIdAndStatus(slot.getId(), SeatStatus.AVAILABLE),
                    (int) seats.countBySlotIdAndStatus(slot.getId(), SeatStatus.HELD),
                    (int) seats.countBySlotIdAndStatus(slot.getId(), SeatStatus.SOLD)};
        }
        int a = 0, h = 0, s = 0;
        for (InventoryShard shard : shards.findBySlotIdOrderByShardIndexAsc(slot.getId())) {
            a += shard.getAvailableCount();
            h += shard.getHeldCount();
            s += shard.getSoldCount();
        }
        return new int[]{a, h, s};
    }

    private SlotResponse toResponse(InventorySlot slot) {
        int[] c = counts(slot);
        return new SlotResponse(slot.getId(), slot.getTitle(), slot.getCategory(), slot.getVenue(),
                slot.getStartsAt(), slot.getTotalCapacity(), c[0], c[1], c[2], slot.getHoldTtlSeconds(),
                slot.getMaxUnitsPerUser(), slot.getMaxActiveHoldsPerUser(), slot.getUnitPrice(),
                slot.isSeated(), slot.getShardCount());
    }

    // ------------------------------------------------------------------ demo data

    @EventListener(ApplicationReadyEvent.class)
    public void seedDemoData() {
        if (!seedDemoData || slots.count() > 0) {
            return;
        }
        Instant tonight = clock.now().truncatedTo(ChronoUnit.DAYS).plus(19, ChronoUnit.HOURS).plus(30, ChronoUnit.MINUTES);
        createSlot(new CreateSlotRequest("Coldplay · Music of the Spheres", "CONCERT", "DY Patil Stadium",
                tonight.plus(5, ChronoUnit.DAYS), 0, 150, null, 5, 1, 0, true, List.of(
                new CreateSlotRequest.SectionSpec("VIP Pit", List.of("VIP-A", "VIP-B"), 10, 12000),
                new CreateSlotRequest.SectionSpec("Gold Stand", List.of("GLD-A", "GLD-B", "GLD-C"), 12, 8000),
                new CreateSlotRequest.SectionSpec("Silver Stand", List.of("SLV-A", "SLV-B", "SLV-C"), 14, 4500),
                new CreateSlotRequest.SectionSpec("Bronze Stand", List.of("GEN-A", "GEN-B"), 16, 2500))));
        createSlot(new CreateSlotRequest("Interstellar Rush · Audi 1", "CINEMA", "FlashLedger Cinemas",
                tonight, 0, null, null, 5, 1, 0, true, List.of(
                new CreateSlotRequest.SectionSpec("Silver", List.of("A", "B", "C"), 10, 200),
                new CreateSlotRequest.SectionSpec("Gold", List.of("D", "E", "F"), 10, 350),
                new CreateSlotRequest.SectionSpec("Recliner", List.of("G", "H"), 8, 600))));
        createSlot(new CreateSlotRequest("Flight FL-409 · DEL → BOM", "FLIGHT", "Terminal 3",
                tonight.plus(1, ChronoUnit.DAYS), 0, null, null, 4, 1, 0, true, List.of(
                new CreateSlotRequest.SectionSpec("Business", List.of("A", "B"), 4, 15000),
                new CreateSlotRequest.SectionSpec("Economy", List.of("C", "D", "E", "F", "G", "H"), 6, 5500))));
        createSlot(new CreateSlotRequest("Flash Sale · Last 5 Units", "FLASH_SALE", "Online",
                null, 5, null, 2, 1, 1, 999, false, null));
        log.info("Seeded demo events: Coldplay, Cinema, Flight, Flash Sale");
    }
}
