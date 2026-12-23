package com.ledger.allocation.expiry;

import com.ledger.allocation.api.dto.response.HoldResponse;
import com.ledger.allocation.api.dto.response.SlotResponse;
import com.ledger.allocation.domain.enums.LedgerEventType;
import com.ledger.allocation.domain.exception.ApiException;
import com.ledger.allocation.repository.LedgerEntryRepository;
import com.ledger.allocation.service.AllocationService;
import com.ledger.allocation.service.ExpirySweeperService;
import com.ledger.allocation.service.InventoryService;
import com.ledger.allocation.support.IntegrationTestBase;
import com.ledger.allocation.support.TestDataFactory;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.time.Duration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** Ghost hold: 30 extra seconds to pay, once per hold. */
class GhostHoldTest extends IntegrationTestBase {

    @Autowired
    private AllocationService allocation;

    @Autowired
    private ExpirySweeperService expiry;

    @Autowired
    private InventoryService inventory;

    @Autowired
    private LedgerEntryRepository ledger;

    @Test
    @DisplayName("Extends by 30 s only once, even when called twice")
    void extendsOnce() {
        SlotResponse slot = data.quantitySlot(5, 1);
        String user = TestDataFactory.newUser();
        HoldResponse hold = data.hold(slot.id(), user, 2);

        HoldResponse first = allocation.extend(hold.holdId(), user);
        HoldResponse second = allocation.extend(hold.holdId(), user);

        assertThat(Duration.between(hold.expiresAt(), first.expiresAt()).toMillis()).isBetween(29_999L, 30_001L);
        assertThat(second.expiresAt()).isEqualTo(first.expiresAt());
        assertThat(ledger.countByHoldIdAndEventType(hold.holdId(), LedgerEventType.HOLD_EXTENDED)).isEqualTo(1);
    }

    @Test
    @DisplayName("Can still be confirmed during the extra time")
    void confirmDuringExtraTime() {
        SlotResponse slot = data.quantitySlot(5, 1);
        String user = TestDataFactory.newUser();
        HoldResponse hold = data.hold(slot.id(), user, 1);
        allocation.extend(hold.holdId(), user);

        clock.advance(Duration.between(clock.now(), hold.expiresAt()).plusSeconds(10));
        expiry.sweep();

        assertThat(allocation.confirm(hold.holdId(), user, null).status()).isEqualTo("CONFIRMED");
        assertThat(inventory.balance(slot.id()).sold()).isEqualTo(1);
    }

    @Test
    @DisplayName("Seats go back on sale when the extra time ends; too late to extend -> 410")
    void releasedAfterExtraTime() {
        SlotResponse slot = data.quantitySlot(5, 1);
        String user = TestDataFactory.newUser();
        HoldResponse hold = data.hold(slot.id(), user, 2);
        allocation.extend(hold.holdId(), user);

        clock.advance(Duration.between(clock.now(), hold.expiresAt()).plusSeconds(31));
        expiry.sweep();

        assertThat(inventory.balance(slot.id()).available()).isEqualTo(5);
        assertThatThrownBy(() -> allocation.extend(hold.holdId(), user))
                .isInstanceOf(ApiException.class)
                .satisfies(e -> assertThat(((ApiException) e).getCode()).isEqualTo("HOLD_EXPIRED"));
    }

    @Test
    @DisplayName("Released holds and other users' holds cannot be extended")
    void onlyMyActiveHold() {
        SlotResponse slot = data.quantitySlot(5, 1);
        String user = TestDataFactory.newUser();
        HoldResponse hold = data.hold(slot.id(), user, 1);

        assertThatThrownBy(() -> allocation.extend(hold.holdId(), TestDataFactory.newUser()))
                .isInstanceOf(ApiException.class)
                .satisfies(e -> assertThat(((ApiException) e).getCode()).isEqualTo("HOLD_NOT_FOUND"));

        allocation.release(hold.holdId(), user);
        assertThatThrownBy(() -> allocation.extend(hold.holdId(), user))
                .isInstanceOf(ApiException.class)
                .satisfies(e -> assertThat(((ApiException) e).getCode()).isEqualTo("HOLD_NOT_ACTIVE"));
    }
}
