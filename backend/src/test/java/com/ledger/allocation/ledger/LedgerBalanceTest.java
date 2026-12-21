package com.ledger.allocation.ledger;

import com.ledger.allocation.api.dto.response.BalanceResponse;
import com.ledger.allocation.api.dto.response.HoldResponse;
import com.ledger.allocation.api.dto.response.LedgerEntryResponse;
import com.ledger.allocation.api.dto.response.SlotResponse;
import com.ledger.allocation.service.AllocationService;
import com.ledger.allocation.service.ExpirySweeperService;
import com.ledger.allocation.service.InventoryService;
import com.ledger.allocation.service.LedgerService;
import com.ledger.allocation.support.IntegrationTestBase;
import com.ledger.allocation.support.TestDataFactory;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.time.Duration;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/** Invariant: total == available + held + sold after every kind of movement, all of it in the ledger. */
class LedgerBalanceTest extends IntegrationTestBase {

    @Autowired
    private AllocationService allocation;

    @Autowired
    private ExpirySweeperService expiry;

    @Autowired
    private InventoryService inventory;

    @Autowired
    private LedgerService ledger;

    @Test
    @DisplayName("Hold, confirm, release and expire keep the balance and are all logged")
    void balanceAndLedger() {
        SlotResponse slot = data.quantitySlot(10, 2);

        HoldResponse confirmed = data.hold(slot.id(), TestDataFactory.newUser(), 2);
        allocation.confirm(confirmed.holdId(), null, null);

        HoldResponse released = data.hold(slot.id(), TestDataFactory.newUser(), 3);
        allocation.release(released.holdId(), null);

        data.hold(slot.id(), TestDataFactory.newUser(), 1);
        clock.advance(Duration.ofSeconds(200));
        expiry.sweep();

        data.hold(slot.id(), TestDataFactory.newUser(), 2); // still active

        BalanceResponse balance = inventory.balance(slot.id());
        assertThat(balance.total()).isEqualTo(10);
        assertThat(balance.sold()).isEqualTo(2);
        assertThat(balance.held()).isEqualTo(2);
        assertThat(balance.available()).isEqualTo(6);
        assertThat(balance.balanced()).isTrue();

        List<String> events = ledger.entriesForSlot(slot.id()).stream().map(LedgerEntryResponse::eventType).toList();
        assertThat(events).filteredOn("HOLD_CREATED"::equals).hasSize(4);
        assertThat(events).contains("CONFIRMED", "RELEASED", "HOLD_EXPIRED");
    }
}
