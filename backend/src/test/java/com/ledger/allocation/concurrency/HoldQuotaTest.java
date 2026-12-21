package com.ledger.allocation.concurrency;

import com.ledger.allocation.api.dto.response.SlotResponse;
import com.ledger.allocation.domain.exception.ApiException;
import com.ledger.allocation.domain.exception.QuotaExceededException;
import com.ledger.allocation.support.IntegrationTestBase;
import com.ledger.allocation.support.TestDataFactory;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** Anti-hoarding: max 1 active hold and 4 units per user per event. */
class HoldQuotaTest extends IntegrationTestBase {

    @Test
    @DisplayName("Same user cannot hold twice at the same time")
    void secondActiveHoldRejected() {
        SlotResponse slot = data.quantitySlot(10, 2);
        String user = TestDataFactory.newUser();

        data.hold(slot.id(), user, 1);

        assertThatThrownBy(() -> data.hold(slot.id(), user, 1))
                .isInstanceOf(QuotaExceededException.class)
                .satisfies(e -> assertThat(((ApiException) e).getCode()).isEqualTo("USER_HOLD_QUOTA_EXCEEDED"));
    }

    @Test
    @DisplayName("Asking for more units than allowed per user is rejected")
    void unitLimit() {
        SlotResponse slot = data.quantitySlot(10, 2);

        assertThatThrownBy(() -> data.hold(slot.id(), TestDataFactory.newUser(), 5))
                .isInstanceOf(QuotaExceededException.class)
                .satisfies(e -> assertThat(((ApiException) e).getCode()).isEqualTo("UNIT_LIMIT_EXCEEDED"));
    }
}
