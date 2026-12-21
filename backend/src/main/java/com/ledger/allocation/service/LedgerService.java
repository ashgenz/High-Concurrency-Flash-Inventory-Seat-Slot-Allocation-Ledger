package com.ledger.allocation.service;

import com.ledger.allocation.api.dto.response.LedgerEntryResponse;
import com.ledger.allocation.domain.entity.LedgerEntry;
import com.ledger.allocation.domain.enums.LedgerEventType;
import com.ledger.allocation.infrastructure.time.ClockProvider;
import com.ledger.allocation.repository.LedgerEntryRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

/** Append-only ledger: every movement (hold, expiry, confirm, release, conflict) is recorded. */
@Service
public class LedgerService {

    private final LedgerEntryRepository ledger;
    private final ClockProvider clock;

    public LedgerService(LedgerEntryRepository ledger, ClockProvider clock) {
        this.ledger = ledger;
        this.clock = clock;
    }

    /** Joins the caller's transaction: rolled back together with the inventory change. */
    @Transactional
    public void record(LedgerEventType type, Long holdId, Long slotId, int quantity, String details) {
        ledger.save(build(type, holdId, slotId, quantity, details));
    }

    /** Own transaction: kept even if the caller fails (used for conflicts and failed payments). */
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void recordIndependently(LedgerEventType type, Long holdId, Long slotId, int quantity, String details) {
        ledger.save(build(type, holdId, slotId, quantity, details));
    }

    @Transactional(readOnly = true)
    public List<LedgerEntryResponse> entriesForSlot(Long slotId) {
        return ledger.findTop100BySlotIdOrderByIdDesc(slotId).stream().map(LedgerService::toResponse).toList();
    }

    @Transactional(readOnly = true)
    public List<LedgerEntryResponse> entriesForHold(Long holdId) {
        return ledger.findByHoldIdOrderByIdAsc(holdId).stream().map(LedgerService::toResponse).toList();
    }

    private LedgerEntry build(LedgerEventType type, Long holdId, Long slotId, int quantity, String details) {
        LedgerEntry e = new LedgerEntry();
        e.setEventType(type);
        e.setHoldId(holdId);
        e.setSlotId(slotId);
        e.setQuantity(quantity);
        e.setDetails(details == null ? null : details.length() > 500 ? details.substring(0, 500) : details);
        e.setCreatedAt(clock.now());
        return e;
    }

    private static LedgerEntryResponse toResponse(LedgerEntry e) {
        return new LedgerEntryResponse(e.getId(), e.getHoldId(), e.getSlotId(), e.getEventType().name(),
                e.getQuantity(), e.getDetails(), e.getCreatedAt());
    }
}
