package com.ledger.allocation.expiry;

import com.ledger.allocation.api.dto.response.BalanceResponse;
import com.ledger.allocation.api.dto.response.ConfirmResponse;
import com.ledger.allocation.api.dto.response.HoldResponse;
import com.ledger.allocation.api.dto.response.SlotResponse;
import com.ledger.allocation.domain.enums.HoldStatus;
import com.ledger.allocation.domain.enums.LedgerEventType;
import com.ledger.allocation.domain.exception.ApiException;
import com.ledger.allocation.domain.exception.GoneException;
import com.ledger.allocation.repository.LedgerEntryRepository;
import com.ledger.allocation.repository.ReservationHoldRepository;
import com.ledger.allocation.service.AllocationService;
import com.ledger.allocation.service.InventoryService;
import com.ledger.allocation.support.IntegrationTestBase;
import com.ledger.allocation.support.TestDataFactory;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.time.Duration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** PS-02 edge case: confirming a hold after expiresAt is rejected and reconciled. */
class LatePaymentConflictTest extends IntegrationTestBase {

    @Autowired
    private AllocationService allocation;

    @Autowired
    private InventoryService inventory;

    @Autowired
    private ReservationHoldRepository holds;

    @Autowired
    private LedgerEntryRepository ledger;

    @Test
    @DisplayName("Confirm in time: CONFIRMED with a bookingId, unit counted as sold")
    void confirmInTime() {
        SlotResponse slot = data.quantitySlot(5, 1);
        HoldResponse hold = data.hold(slot.id(), TestDataFactory.newUser(), 1);

        ConfirmResponse confirmed = allocation.confirm(hold.holdId(), null, null);

        assertThat(confirmed.status()).isEqualTo("CONFIRMED");
        assertThat(confirmed.bookingId()).startsWith("BK-");
        BalanceResponse balance = inventory.balance(slot.id());
        assertThat(balance.sold()).isEqualTo(1);
        assertThat(balance.held()).isZero();
        assertThat(balance.balanced()).isTrue();
    }

    @Test
    @DisplayName("Confirming again returns the same booking (no double booking)")
    void confirmTwiceSameBooking() {
        SlotResponse slot = data.quantitySlot(5, 1);
        HoldResponse hold = data.hold(slot.id(), TestDataFactory.newUser(), 1);

        ConfirmResponse first = allocation.confirm(hold.holdId(), null, null);
        ConfirmResponse second = allocation.confirm(hold.holdId(), null, null);

        assertThat(second.bookingId()).isEqualTo(first.bookingId());
        assertThat(inventory.balance(slot.id()).sold()).isEqualTo(1);
    }

    @Test
    @DisplayName("Confirm after expiry: 410 HOLD_EXPIRED, units released, LATE_PAYMENT_CONFLICT logged")
    void confirmAfterExpiry() {
        SlotResponse slot = data.quantitySlot(5, 1);
        HoldResponse hold = data.hold(slot.id(), TestDataFactory.newUser(), 1);

        clock.advance(Duration.ofSeconds(200));

        assertThatThrownBy(() -> allocation.confirm(hold.holdId(), null, null))
                .isInstanceOf(GoneException.class)
                .satisfies(e -> assertThat(((ApiException) e).getCode()).isEqualTo("HOLD_EXPIRED"));

        assertThat(holds.findById(hold.holdId()).orElseThrow().getStatus()).isEqualTo(HoldStatus.EXPIRED);
        BalanceResponse balance = inventory.balance(slot.id());
        assertThat(balance.available()).isEqualTo(5);
        assertThat(balance.sold()).isZero();
        assertThat(ledger.countByHoldIdAndEventType(hold.holdId(), LedgerEventType.LATE_PAYMENT_CONFLICT)).isEqualTo(1);
    }
}
