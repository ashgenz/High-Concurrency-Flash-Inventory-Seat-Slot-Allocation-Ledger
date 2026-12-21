package com.ledger.allocation.domain.policy;

import com.ledger.allocation.domain.entity.InventorySlot;
import com.ledger.allocation.domain.enums.HoldStatus;
import com.ledger.allocation.domain.exception.QuotaExceededException;
import com.ledger.allocation.infrastructure.time.ClockProvider;
import com.ledger.allocation.repository.ReservationHoldRepository;
import org.springframework.stereotype.Component;

/**
 * Anti-hoarding rule from PS-02: a user may hold at most N active holds and M units per event,
 * so bots cannot lock the whole inventory with throwaway requests.
 */
@Component
public class HoldQuotaPolicy {

    private final ReservationHoldRepository holds;
    private final ClockProvider clock;

    public HoldQuotaPolicy(ReservationHoldRepository holds, ClockProvider clock) {
        this.holds = holds;
        this.clock = clock;
    }

    public void check(InventorySlot slot, String userId, int quantity) {
        if (quantity > slot.getMaxUnitsPerUser()) {
            throw new QuotaExceededException("UNIT_LIMIT_EXCEEDED",
                    "You can hold at most " + slot.getMaxUnitsPerUser() + " units for this event");
        }
        long active = holds.countByUserIdAndSlotIdAndStatusAndExpiresAtAfter(
                userId, slot.getId(), HoldStatus.HELD, clock.now());
        if (active >= slot.getMaxActiveHoldsPerUser()) {
            throw new QuotaExceededException("USER_HOLD_QUOTA_EXCEEDED",
                    "You already have " + active + " active hold(s) for this event");
        }
    }
}
