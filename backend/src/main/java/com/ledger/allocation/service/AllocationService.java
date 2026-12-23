package com.ledger.allocation.service;

import com.ledger.allocation.api.dto.request.CreateHoldRequest;
import com.ledger.allocation.api.dto.response.ConfirmResponse;
import com.ledger.allocation.api.dto.response.HoldResponse;
import com.ledger.allocation.domain.entity.BookingConfirmation;
import com.ledger.allocation.domain.entity.HoldSeat;
import com.ledger.allocation.domain.entity.InventoryShard;
import com.ledger.allocation.domain.entity.InventorySlot;
import com.ledger.allocation.domain.entity.ReservationHold;
import com.ledger.allocation.domain.entity.Seat;
import com.ledger.allocation.domain.enums.HoldStatus;
import com.ledger.allocation.domain.enums.LedgerEventType;
import com.ledger.allocation.domain.enums.SeatStatus;
import com.ledger.allocation.domain.exception.BadRequestException;
import com.ledger.allocation.domain.exception.ConflictException;
import com.ledger.allocation.domain.exception.GoneException;
import com.ledger.allocation.domain.exception.NotFoundException;
import com.ledger.allocation.domain.policy.HoldQuotaPolicy;
import com.ledger.allocation.domain.policy.JitterPolicy;
import com.ledger.allocation.domain.policy.ShardSelectionPolicy;
import com.ledger.allocation.infrastructure.queue.HoldExpiryDelayQueue;
import com.ledger.allocation.infrastructure.time.ClockProvider;
import com.ledger.allocation.repository.BookingConfirmationRepository;
import com.ledger.allocation.repository.HoldSeatRepository;
import com.ledger.allocation.repository.InventoryShardRepository;
import com.ledger.allocation.repository.ReservationHoldRepository;
import com.ledger.allocation.repository.SeatRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ThreadLocalRandom;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Core of PS-02: atomic hold, confirm and release.
 * <ul>
 *   <li>Quantity pools: inventory split into K shards with @Version; a collision retries on another shard.</li>
 *   <li>Seat maps: each seat row has @Version, so two buyers can never hold the same seat.</li>
 *   <li>Confirm checks "HELD and expiresAt > now" inside the UPDATE (lazy expiry); late = 410 + ledger.</li>
 * </ul>
 */
@Service
public class AllocationService {

    private final InventoryService inventory;
    private final ReservationHoldRepository holds;
    private final InventoryShardRepository shards;
    private final SeatRepository seats;
    private final HoldSeatRepository holdSeats;
    private final BookingConfirmationRepository bookings;
    private final LedgerService ledger;
    private final HoldQuotaPolicy quotaPolicy;
    private final ShardSelectionPolicy shardPolicy;
    private final JitterPolicy jitterPolicy;
    private final HoldExpiryDelayQueue expiryQueue;
    private final ExpirySweeperService expiryService;
    private final ClockProvider clock;
    private final TransactionTemplate tx;
    private final int maxRetries;
    private final int ghostHoldSeconds;

    public AllocationService(InventoryService inventory, ReservationHoldRepository holds,
                             InventoryShardRepository shards, SeatRepository seats, HoldSeatRepository holdSeats,
                             BookingConfirmationRepository bookings, LedgerService ledger,
                             HoldQuotaPolicy quotaPolicy, ShardSelectionPolicy shardPolicy, JitterPolicy jitterPolicy,
                             HoldExpiryDelayQueue expiryQueue, ExpirySweeperService expiryService,
                             ClockProvider clock, PlatformTransactionManager txManager,
                             @Value("${allocation.max-retries:8}") int maxRetries,
                             @Value("${allocation.ghost-hold-seconds:30}") int ghostHoldSeconds) {
        this.inventory = inventory;
        this.holds = holds;
        this.shards = shards;
        this.seats = seats;
        this.holdSeats = holdSeats;
        this.bookings = bookings;
        this.ledger = ledger;
        this.quotaPolicy = quotaPolicy;
        this.shardPolicy = shardPolicy;
        this.jitterPolicy = jitterPolicy;
        this.expiryQueue = expiryQueue;
        this.expiryService = expiryService;
        this.clock = clock;
        this.tx = new TransactionTemplate(txManager);
        this.maxRetries = maxRetries;
        this.ghostHoldSeconds = ghostHoldSeconds;
    }

    // ================================================================== HOLD

    public HoldResponse createHold(CreateHoldRequest request, String userId) {
        InventorySlot slot = inventory.getSlotEntity(request.slotId());
        List<String> seatLabels = request.seatIds() == null ? List.of()
                : new ArrayList<>(new LinkedHashSet<>(request.seatIds().stream().map(String::trim).toList()));
        Map<String, Integer> tierQuantities = normalizeTiers(request.tierQuantities());

        if (!tierQuantities.isEmpty()) {
            if (!seatLabels.isEmpty()) {
                throw new BadRequestException("AMBIGUOUS_SEAT_SELECTION", "Provide either seatIds or tierQuantities, not both");
            }
            if (!slot.isSeated()) {
                throw new BadRequestException("TIERS_NOT_SUPPORTED", "This event does not support tier selection");
            }
            int quantity = tierQuantities.values().stream().mapToInt(Integer::intValue).sum();
            quotaPolicy.check(slot, userId, quantity);
            HoldResponse response = holdByTiers(slot, userId, tierQuantities, quantity);
            expiryQueue.schedule(response.holdId(), response.expiresAt());
            return response;
        }

        if (slot.isSeated() && seatLabels.isEmpty()) {
            throw new BadRequestException("SEAT_IDS_REQUIRED", "Choose seats or tiers for this event");
        }
        int quantity = slot.isSeated() ? seatLabels.size() : request.quantity();
        quotaPolicy.check(slot, userId, quantity);

        HoldResponse response = slot.isSeated()
                ? holdSeats(slot, userId, seatLabels)
                : holdUnits(slot, userId, quantity);
        expiryQueue.schedule(response.holdId(), response.expiresAt());
        return response;
    }

    private static Map<String, Integer> normalizeTiers(Map<String, Integer> raw) {
        if (raw == null || raw.isEmpty()) {
            return Map.of();
        }
        Map<String, Integer> normalized = new LinkedHashMap<>();
        for (Map.Entry<String, Integer> entry : raw.entrySet()) {
            String key = entry.getKey() == null ? "" : entry.getKey().trim();
            int count = entry.getValue() == null ? 0 : entry.getValue();
            if (count < 0) {
                throw new BadRequestException("INVALID_TIER_QUANTITY", "Tier quantity cannot be negative");
            }
            if (count > 0) {
                if (key.isEmpty()) {
                    throw new BadRequestException("UNKNOWN_TIER", "Tier name cannot be blank");
                }
                normalized.merge(key, count, Integer::sum);
            }
        }
        return normalized;
    }

    /** Quantity pool: optimistic retry loop across shards. */
    private HoldResponse holdUnits(InventorySlot slot, String userId, int quantity) {
        for (int attempt = 1; attempt <= maxRetries; attempt++) {
            final int currentAttempt = attempt;
            try {
                return tx.execute(status -> tryHoldUnits(slot, userId, quantity, currentAttempt));
            } catch (RuntimeException e) {
                if (!InventoryService.isRetryable(e)) {
                    throw e;
                }
                backoff(attempt);
            }
        }
        throw new ConflictException("HIGH_CONTENTION", "Too many buyers at the same moment, please retry");
    }

    private HoldResponse tryHoldUnits(InventorySlot slot, String userId, int quantity, int attempt) {
        Map<Integer, InventoryShard> byIndex = shards.findBySlotIdOrderByShardIndexAsc(slot.getId()).stream()
                .collect(Collectors.toMap(InventoryShard::getShardIndex, Function.identity()));
        for (int index : shardPolicy.order(userId, byIndex.size(), attempt - 1)) {
            InventoryShard shard = byIndex.get(index);
            if (shard != null && shard.getAvailableCount() >= quantity) {
                shard.setAvailableCount(shard.getAvailableCount() - quantity);
                shard.setHeldCount(shard.getHeldCount() + quantity);
                shards.saveAndFlush(shard); // version check happens here

                ReservationHold hold = holds.save(newHold(slot, userId, quantity, index));
                ledger.record(LedgerEventType.HOLD_CREATED, hold.getId(), slot.getId(), quantity,
                        "user=" + userId + ", shard=" + index + ", attempt=" + attempt);
                return toResponse(hold, List.of(), attempt);
            }
        }
        throw new ConflictException("INSUFFICIENT_INVENTORY", "Not enough units left for this request");
    }

    /** Seat map: all requested seats must be AVAILABLE; @Version blocks a parallel buyer. */
    private HoldResponse holdSeats(InventorySlot slot, String userId, List<String> labels) {
        try {
            return tx.execute(status -> tryHoldSeats(slot, userId, labels));
        } catch (RuntimeException e) {
            if (InventoryService.isRetryable(e)) {
                throw new ConflictException("SEAT_UNAVAILABLE", "One of these seats was just taken by someone else");
            }
            throw e;
        }
    }

    private HoldResponse tryHoldSeats(InventorySlot slot, String userId, List<String> labels) {
        List<Seat> chosen = seats.findBySlotIdAndSeatLabelIn(slot.getId(), labels);
        if (chosen.size() != labels.size()) {
            throw new BadRequestException("UNKNOWN_SEAT", "One or more seats do not exist for this event");
        }
        for (Seat seat : chosen) {
            if (seat.getStatus() != SeatStatus.AVAILABLE) {
                throw new ConflictException("SEAT_UNAVAILABLE", "Seat " + seat.getSeatLabel() + " is not available");
            }
        }
        ReservationHold hold = holds.save(newHold(slot, userId, chosen.size(), null));
        List<HoldSeat> links = new ArrayList<>();
        for (Seat seat : chosen) {
            seat.setStatus(SeatStatus.HELD);
            seat.setHoldId(hold.getId());
            HoldSeat link = new HoldSeat();
            link.setHoldId(hold.getId());
            link.setSeatId(seat.getId());
            links.add(link);
        }
        seats.saveAllAndFlush(chosen); // version check happens here
        holdSeats.saveAll(links);
        ledger.record(LedgerEventType.HOLD_CREATED, hold.getId(), slot.getId(), chosen.size(),
                "user=" + userId + ", seats=" + String.join(",", labels));
        return toResponse(hold, labels, 1);
    }

    /** Multi-tier seat map: auto-assigns available seats per requested tier, retrying on concurrent contention. */
    private HoldResponse holdByTiers(InventorySlot slot, String userId, Map<String, Integer> tierQuantities, int totalQuantity) {
        for (int attempt = 1; attempt <= maxRetries; attempt++) {
            final int currentAttempt = attempt;
            try {
                return tx.execute(status -> tryHoldByTiers(slot, userId, tierQuantities, totalQuantity, currentAttempt));
            } catch (RuntimeException e) {
                if (!InventoryService.isRetryable(e)) {
                    throw e;
                }
                backoff(attempt);
            }
        }
        throw new ConflictException("HIGH_CONTENTION", "Too many buyers at the same moment, please retry");
    }

    private HoldResponse tryHoldByTiers(InventorySlot slot, String userId, Map<String, Integer> tierQuantities,
                                        int totalQuantity, int attempt) {
        List<Seat> chosen = new ArrayList<>(totalQuantity);
        for (Map.Entry<String, Integer> entry : tierQuantities.entrySet()) {
            String tier = entry.getKey();
            int needed = entry.getValue();
            if (!seats.existsBySlotIdAndSection(slot.getId(), tier)) {
                throw new BadRequestException("UNKNOWN_TIER", "Tier '" + tier + "' does not exist for this event");
            }
            List<Seat> available = seats.findBySlotIdAndSectionAndStatusOrderByIdAsc(slot.getId(), tier, SeatStatus.AVAILABLE);
            if (available.size() < needed) {
                throw new ConflictException("INSUFFICIENT_INVENTORY", "Not enough seats left in tier " + tier);
            }
            chosen.addAll(available.subList(0, needed));
        }

        ReservationHold hold = holds.save(newHold(slot, userId, chosen.size(), null));
        List<HoldSeat> links = new ArrayList<>(chosen.size());
        List<String> labels = new ArrayList<>(chosen.size());
        for (Seat seat : chosen) {
            seat.setStatus(SeatStatus.HELD);
            seat.setHoldId(hold.getId());
            labels.add(seat.getSeatLabel());
            HoldSeat link = new HoldSeat();
            link.setHoldId(hold.getId());
            link.setSeatId(seat.getId());
            links.add(link);
        }
        seats.saveAllAndFlush(chosen); // @Version check protects against concurrent buyers
        holdSeats.saveAll(links);
        ledger.record(LedgerEventType.HOLD_CREATED, hold.getId(), slot.getId(), chosen.size(),
                "user=" + userId + ", tiers=" + tierQuantities + ", seats=" + String.join(",", labels) + ", attempt=" + attempt);
        return toResponse(hold, labels, attempt);
    }

    // ================================================================== CONFIRM

    /**
     * Confirms a hold before it expires. Late confirmations are rejected with 410 HOLD_EXPIRED,
     * the units are released and LATE_PAYMENT_CONFLICT is written to the ledger.
     */
    public ConfirmResponse confirm(Long holdId, String userId, Long paymentId) {
        ReservationHold hold = loadOwned(holdId, userId);
        if (hold.getStatus() == HoldStatus.CONFIRMED) {
            return existingBooking(hold);
        }
        boolean contended = false;
        for (int attempt = 1; attempt <= maxRetries; attempt++) {
            Instant now = clock.now();
            try {
                ConfirmResponse result = tx.execute(status -> tryConfirm(holdId, now, paymentId));
                if (result != null) {
                    expiryQueue.cancel(holdId);
                    return result;
                }
                contended = false;
                break; // not active: find out why below
            } catch (RuntimeException e) {
                if (!InventoryService.isRetryable(e)) {
                    throw e;
                }
                contended = true;
                backoff(attempt);
            }
        }
        if (contended) {
            throw new ConflictException("HIGH_CONTENTION", "Could not confirm right now, please retry");
        }

        ReservationHold fresh = holds.findById(holdId).orElseThrow();
        if (fresh.getStatus() == HoldStatus.CONFIRMED) {
            return existingBooking(fresh);
        }
        Instant now = clock.now();
        boolean expired = fresh.getStatus() == HoldStatus.EXPIRED
                || (fresh.getStatus() == HoldStatus.HELD && !fresh.getExpiresAt().isAfter(now));
        if (expired) {
            expiryService.expireHold(holdId);
            ledger.recordIndependently(LedgerEventType.LATE_PAYMENT_CONFLICT, holdId, fresh.getSlotId(),
                    fresh.getQuantity(), "confirmation at " + now + " after expiresAt=" + fresh.getExpiresAt());
            throw new GoneException("HOLD_EXPIRED",
                    "This hold expired at " + fresh.getExpiresAt() + " and the units were released");
        }
        throw new ConflictException("HOLD_NOT_ACTIVE", "Hold is " + fresh.getStatus());
    }

    private ConfirmResponse tryConfirm(Long holdId, Instant now, Long paymentId) {
        int rows = holds.confirmIfActive(holdId, HoldStatus.HELD, HoldStatus.CONFIRMED, now);
        if (rows == 0) {
            return null;
        }
        ReservationHold hold = holds.findById(holdId).orElseThrow();
        inventory.commitSold(hold);
        long amount = inventory.amountFor(hold);

        BookingConfirmation booking = new BookingConfirmation();
        booking.setBookingRef(newBookingRef());
        booking.setHoldId(holdId);
        booking.setUserId(hold.getUserId());
        booking.setSlotId(hold.getSlotId());
        booking.setPaymentId(paymentId);
        booking.setAmount(amount);
        booking.setStatus(HoldStatus.CONFIRMED.name());
        booking.setCreatedAt(now);
        bookings.save(booking);

        ledger.record(LedgerEventType.CONFIRMED, holdId, hold.getSlotId(), hold.getQuantity(),
                "booking=" + booking.getBookingRef());
        return new ConfirmResponse(booking.getBookingRef(), HoldStatus.CONFIRMED.name(), holdId, amount);
    }

    // ================================================================== GHOST HOLD

    /**
     * Gives an unpaid hold extra time, once. Calling again changes nothing and returns the same expiry,
     * so nobody can keep seats forever.
     */
    public HoldResponse extend(Long holdId, String userId) {
        ReservationHold hold = loadOwned(holdId, userId);
        Instant now = clock.now();
        Instant newExpiresAt = hold.getExpiresAt().plusSeconds(ghostHoldSeconds);
        Boolean extended = tx.execute(status -> {
            if (holds.extendOnce(holdId, HoldStatus.HELD, newExpiresAt, now) == 0) {
                return false;
            }
            ledger.record(LedgerEventType.HOLD_EXTENDED, holdId, hold.getSlotId(), hold.getQuantity(),
                    "expiresAt=" + newExpiresAt);
            return true;
        });
        ReservationHold fresh = holds.findById(holdId).orElseThrow();
        if (Boolean.TRUE.equals(extended)) {
            expiryQueue.cancel(holdId);
            expiryQueue.schedule(holdId, fresh.getExpiresAt());
        } else if (fresh.getStatus() == HoldStatus.EXPIRED
                || (fresh.getStatus() == HoldStatus.HELD && !fresh.getExpiresAt().isAfter(now))) {
            throw new GoneException("HOLD_EXPIRED", "This hold already expired");
        } else if (fresh.getStatus() != HoldStatus.HELD) {
            throw new ConflictException("HOLD_NOT_ACTIVE", "Hold is " + fresh.getStatus());
        }
        return toResponse(fresh, inventory.seatLabelsForHold(holdId), 1);
    }

    // ================================================================== RELEASE

    public HoldResponse release(Long holdId, String userId) {
        loadOwned(holdId, userId);
        for (int attempt = 1; attempt <= maxRetries; attempt++) {
            Instant now = clock.now();
            final int currentAttempt = attempt;
            try {
                HoldResponse released = tx.execute(status -> {
                    int rows = holds.transition(holdId, HoldStatus.HELD, HoldStatus.RELEASED, now);
                    if (rows == 0) {
                        return null;
                    }
                    ReservationHold hold = holds.findById(holdId).orElseThrow();
                    List<String> labels = inventory.seatLabelsForHold(holdId);
                    inventory.restoreHeld(hold);
                    ledger.record(LedgerEventType.RELEASED, holdId, hold.getSlotId(), hold.getQuantity(), "by user");
                    return toResponse(hold, labels, currentAttempt);
                });
                if (released != null) {
                    expiryQueue.cancel(holdId);
                    return released;
                }
                break;
            } catch (RuntimeException e) {
                if (!InventoryService.isRetryable(e) || attempt == maxRetries) {
                    throw e;
                }
                backoff(attempt);
            }
        }
        ReservationHold fresh = holds.findById(holdId).orElseThrow();
        if (fresh.getStatus() == HoldStatus.RELEASED) {
            return toResponse(fresh, List.of(), 1); // already released: same result
        }
        throw new ConflictException("HOLD_NOT_ACTIVE", "Hold is " + fresh.getStatus());
    }

    // ================================================================== READ

    public HoldResponse getHold(Long holdId) {
        ReservationHold hold = holds.findById(holdId)
                .orElseThrow(() -> new NotFoundException("HOLD_NOT_FOUND", "No hold with id " + holdId));
        return toResponse(hold, inventory.seatLabelsForHold(holdId), 1);
    }

    public List<HoldResponse> activeHolds(String userId) {
        return holds.findByUserIdAndStatusOrderByIdDesc(userId, HoldStatus.HELD).stream()
                .map(h -> toResponse(h, inventory.seatLabelsForHold(h.getId()), 1))
                .toList();
    }

    // ================================================================== helpers

    private ReservationHold loadOwned(Long holdId, String userId) {
        ReservationHold hold = holds.findById(holdId)
                .orElseThrow(() -> new NotFoundException("HOLD_NOT_FOUND", "No hold with id " + holdId));
        if (userId != null && !userId.equals(hold.getUserId())) {
            throw new NotFoundException("HOLD_NOT_FOUND", "No hold with id " + holdId);
        }
        return hold;
    }

    private ConfirmResponse existingBooking(ReservationHold hold) {
        BookingConfirmation b = bookings.findByHoldId(hold.getId())
                .orElseThrow(() -> new IllegalStateException("Confirmed hold without booking: " + hold.getId()));
        return new ConfirmResponse(b.getBookingRef(), b.getStatus(), hold.getId(), b.getAmount());
    }

    private ReservationHold newHold(InventorySlot slot, String userId, int quantity, Integer shardIndex) {
        Instant now = clock.now();
        ReservationHold hold = new ReservationHold();
        hold.setSlotId(slot.getId());
        hold.setUserId(userId);
        hold.setQuantity(quantity);
        hold.setShardIndex(shardIndex);
        hold.setStatus(HoldStatus.HELD);
        hold.setExpiresAt(jitterPolicy.expiresAt(now, slot.getHoldTtlSeconds()));
        hold.setRetried(false);
        hold.setCreatedAt(now);
        hold.setUpdatedAt(now);
        return hold;
    }

    private static HoldResponse toResponse(ReservationHold h, List<String> seatLabels, int attempts) {
        return new HoldResponse(h.getId(), h.getSlotId(), h.getUserId(), h.getStatus().name(), h.getExpiresAt(),
                h.getQuantity(), h.getShardIndex(), seatLabels, attempts);
    }

    private static String newBookingRef() {
        return "BK-" + Long.toString(System.currentTimeMillis(), 36).toUpperCase()
                + Integer.toString(ThreadLocalRandom.current().nextInt(36 * 36 * 36), 36).toUpperCase();
    }

    private static void backoff(int attempt) {
        try {
            Thread.sleep(ThreadLocalRandom.current().nextInt(1, 5 * attempt + 2));
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }
}
