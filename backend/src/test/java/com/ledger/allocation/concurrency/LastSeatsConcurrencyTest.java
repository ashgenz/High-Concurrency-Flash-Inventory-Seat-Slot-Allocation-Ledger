package com.ledger.allocation.concurrency;

import com.ledger.allocation.api.dto.request.CreateHoldRequest;
import com.ledger.allocation.api.dto.response.BalanceResponse;
import com.ledger.allocation.api.dto.response.SlotResponse;
import com.ledger.allocation.service.AllocationService;
import com.ledger.allocation.service.InventoryService;
import com.ledger.allocation.support.IntegrationTestBase;
import com.ledger.allocation.support.TestDataFactory.RaceResult;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/** PS-02 edge case: ten parallel requests try to book the last 3 seats. */
class LastSeatsConcurrencyTest extends IntegrationTestBase {

    @Autowired
    private InventoryService inventory;

    @Autowired
    private AllocationService allocation;

    @Test
    @DisplayName("10 parallel requests for the last 3 units: exactly 3 succeed, stock never negative")
    void tenRequestsForLastThreeUnits() throws Exception {
        SlotResponse slot = data.quantitySlot(3, 2);

        RaceResult result = data.race(10, 10, user -> data.hold(slot.id(), user, 1));

        assertThat(result.succeeded()).isEqualTo(3);
        assertThat(result.rejectionCodes()).hasSize(7).containsOnly("INSUFFICIENT_INVENTORY");
        assertThat(result.errors()).isZero();

        BalanceResponse balance = inventory.balance(slot.id());
        assertThat(balance.available()).isZero();
        assertThat(balance.held()).isEqualTo(3);
        assertThat(balance.balanced()).isTrue();
        assertThat(inventory.shards(slot.id())).allSatisfy(s -> assertThat(s.available()).isNotNegative());
    }

    @Test
    @DisplayName("10 users pick the same seat at once: only one gets it")
    void tenUsersSameSeat() throws Exception {
        SlotResponse slot = data.seatedSlot();

        RaceResult result = data.race(10, 10,
                user -> allocation.createHold(new CreateHoldRequest(slot.id(), user, 1, List.of("A1")), user));

        assertThat(result.succeeded()).isEqualTo(1);
        assertThat(result.rejectionCodes()).hasSize(9).containsOnly("SEAT_UNAVAILABLE");
        assertThat(inventory.balance(slot.id()).held()).isEqualTo(1);
        assertThat(inventory.balance(slot.id()).balanced()).isTrue();
    }
}
