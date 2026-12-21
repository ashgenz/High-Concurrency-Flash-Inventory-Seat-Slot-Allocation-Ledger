package com.ledger.allocation.expiry;

import com.ledger.allocation.api.dto.response.BalanceResponse;
import com.ledger.allocation.api.dto.response.HoldResponse;
import com.ledger.allocation.api.dto.response.SlotResponse;
import com.ledger.allocation.domain.enums.HoldStatus;
import com.ledger.allocation.domain.enums.LedgerEventType;
import com.ledger.allocation.repository.LedgerEntryRepository;
import com.ledger.allocation.repository.ReservationHoldRepository;
import com.ledger.allocation.service.ExpirySweeperService;
import com.ledger.allocation.service.InventoryService;
import com.ledger.allocation.support.IntegrationTestBase;
import com.ledger.allocation.support.TestDataFactory;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.time.Duration;

import static org.assertj.core.api.Assertions.assertThat;

class HoldExpiryTest extends IntegrationTestBase {

    @Autowired
    private ExpirySweeperService expiry;

    @Autowired
    private ReservationHoldRepository holds;

    @Autowired
    private InventoryService inventory;

    @Autowired
    private LedgerEntryRepository ledger;

    @Test
    @DisplayName("Hold is not released early, is released after TTL, and only once")
    void expiresOnTimeAndOnlyOnce() {
        SlotResponse slot = data.quantitySlot(5, 1);
        HoldResponse hold = data.hold(slot.id(), TestDataFactory.newUser(), 2);

        clock.advance(Duration.ofSeconds(30));
        expiry.sweep();
        assertThat(holds.findById(hold.holdId()).orElseThrow().getStatus()).isEqualTo(HoldStatus.HELD);
        assertThat(inventory.balance(slot.id()).held()).isEqualTo(2);

        clock.advance(Duration.ofSeconds(200)); // past 120 s TTL + max 5 s jitter
        expiry.sweep();

        assertThat(holds.findById(hold.holdId()).orElseThrow().getStatus()).isEqualTo(HoldStatus.EXPIRED);
        BalanceResponse balance = inventory.balance(slot.id());
        assertThat(balance.available()).isEqualTo(5);
        assertThat(balance.held()).isZero();
        assertThat(balance.balanced()).isTrue();

        assertThat(expiry.expireHold(hold.holdId())).isFalse(); // second release is a no-op
        assertThat(ledger.countByHoldIdAndEventType(hold.holdId(), LedgerEventType.HOLD_EXPIRED)).isEqualTo(1);
    }

    @Test
    @DisplayName("Expiry date includes TTL plus jitter (0-5 s)")
    void jitterApplied() {
        SlotResponse slot = data.quantitySlot(5, 1);
        HoldResponse hold = data.hold(slot.id(), TestDataFactory.newUser(), 1);

        long ttlMs = Duration.between(clock.now(), hold.expiresAt()).toMillis();
        assertThat(ttlMs).isBetween(120_000L, 125_000L);
    }
}
