package com.ledger.allocation.allocation;

import com.ledger.allocation.api.dto.response.HoldResponse;
import com.ledger.allocation.api.dto.response.SlotResponse;
import com.ledger.allocation.domain.enums.LedgerEventType;
import com.ledger.allocation.domain.exception.ApiException;
import com.ledger.allocation.repository.LedgerEntryRepository;
import com.ledger.allocation.service.AllocationService;
import com.ledger.allocation.service.InventoryService;
import com.ledger.allocation.support.IntegrationTestBase;
import com.ledger.allocation.support.TestDataFactory;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** Cancelling a hold returns the units once; a released hold cannot be confirmed. */
class ReleaseTest extends IntegrationTestBase {

    @Autowired
    private AllocationService allocation;

    @Autowired
    private InventoryService inventory;

    @Autowired
    private LedgerEntryRepository ledger;

    @Test
    @DisplayName("Release returns units; releasing again changes nothing")
    void releaseOnce() {
        SlotResponse slot = data.quantitySlot(5, 1);
        String user = TestDataFactory.newUser();
        HoldResponse hold = data.hold(slot.id(), user, 3);

        HoldResponse released = allocation.release(hold.holdId(), user);
        assertThat(released.status()).isEqualTo("RELEASED");
        assertThat(inventory.balance(slot.id()).available()).isEqualTo(5);

        HoldResponse again = allocation.release(hold.holdId(), user);
        assertThat(again.status()).isEqualTo("RELEASED");
        assertThat(inventory.balance(slot.id()).available()).isEqualTo(5);
        assertThat(ledger.countByHoldIdAndEventType(hold.holdId(), LedgerEventType.RELEASED)).isEqualTo(1);
    }

    @Test
    @DisplayName("A released hold cannot be confirmed -> 409 HOLD_NOT_ACTIVE")
    void confirmAfterRelease() {
        SlotResponse slot = data.quantitySlot(5, 1);
        String user = TestDataFactory.newUser();
        HoldResponse hold = data.hold(slot.id(), user, 1);
        allocation.release(hold.holdId(), user);

        assertThatThrownBy(() -> allocation.confirm(hold.holdId(), user, null))
                .isInstanceOf(ApiException.class)
                .satisfies(e -> assertThat(((ApiException) e).getCode()).isEqualTo("HOLD_NOT_ACTIVE"));
        assertThat(inventory.balance(slot.id()).sold()).isZero();
    }

    @Test
    @DisplayName("Another user cannot release my hold -> 404")
    void ownerOnly() {
        SlotResponse slot = data.quantitySlot(5, 1);
        HoldResponse hold = data.hold(slot.id(), TestDataFactory.newUser(), 1);

        assertThatThrownBy(() -> allocation.release(hold.holdId(), TestDataFactory.newUser()))
                .isInstanceOf(ApiException.class)
                .satisfies(e -> assertThat(((ApiException) e).getCode()).isEqualTo("HOLD_NOT_FOUND"));
        assertThat(inventory.balance(slot.id()).held()).isEqualTo(1);
    }
}
