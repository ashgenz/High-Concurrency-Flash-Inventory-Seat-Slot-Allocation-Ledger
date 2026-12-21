package com.ledger.allocation.concurrency;

import com.ledger.allocation.api.dto.response.BalanceResponse;
import com.ledger.allocation.api.dto.response.SlotResponse;
import com.ledger.allocation.service.InventoryService;
import com.ledger.allocation.support.IntegrationTestBase;
import com.ledger.allocation.support.TestDataFactory.RaceResult;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import static org.assertj.core.api.Assertions.assertThat;

class OversellStressTest extends IntegrationTestBase {

    @Autowired
    private InventoryService inventory;

    @Test
    @DisplayName("100 users race for 5 units across 2 shards: zero overselling")
    void hundredUsersFiveUnits() throws Exception {
        SlotResponse slot = data.quantitySlot(5, 2);

        RaceResult result = data.race(100, 16, user -> data.hold(slot.id(), user, 1));

        assertThat(result.succeeded()).isEqualTo(5);
        assertThat(result.rejectionCodes()).hasSize(95);
        assertThat(result.errors()).isZero();

        BalanceResponse balance = inventory.balance(slot.id());
        assertThat(balance.total()).isEqualTo(5);
        assertThat(balance.available()).isZero();
        assertThat(balance.held()).isEqualTo(5);
        assertThat(balance.balanced()).isTrue();
    }
}
