package com.ledger.allocation.expiry;

import com.ledger.allocation.api.dto.request.CreateHoldRequest;
import com.ledger.allocation.api.dto.response.HoldResponse;
import com.ledger.allocation.api.dto.response.SeatResponse;
import com.ledger.allocation.api.dto.response.SlotResponse;
import com.ledger.allocation.service.AllocationService;
import com.ledger.allocation.service.ExpirySweeperService;
import com.ledger.allocation.service.InventoryService;
import com.ledger.allocation.support.IntegrationTestBase;
import com.ledger.allocation.support.TestDataFactory;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.time.Duration;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/** Seat maps (cinema / flight): an unpaid seat hold expires and the seats can be booked again. */
class SeatHoldExpiryTest extends IntegrationTestBase {

    @Autowired
    private AllocationService allocation;

    @Autowired
    private ExpirySweeperService expiry;

    @Autowired
    private InventoryService inventory;

    @Test
    @DisplayName("Expired seat hold frees A1 and A2 for the next buyer")
    void seatsFreedAfterExpiry() {
        SlotResponse slot = data.seatedSlot();
        String first = TestDataFactory.newUser();
        allocation.createHold(new CreateHoldRequest(slot.id(), first, 2, List.of("A1", "A2")), first);
        assertThat(status(slot.id(), "A1")).isEqualTo("HELD");

        clock.advance(Duration.ofSeconds(200));
        expiry.sweep();

        assertThat(status(slot.id(), "A1")).isEqualTo("AVAILABLE");
        assertThat(status(slot.id(), "A2")).isEqualTo("AVAILABLE");
        assertThat(inventory.balance(slot.id()).held()).isZero();

        String second = TestDataFactory.newUser();
        HoldResponse next = allocation.createHold(new CreateHoldRequest(slot.id(), second, 1, List.of("A1")), second);
        assertThat(next.seatIds()).containsExactly("A1");
    }

    @Test
    @DisplayName("Confirmed seats become SOLD and stay sold")
    void confirmedSeatsSold() {
        SlotResponse slot = data.seatedSlot();
        String user = TestDataFactory.newUser();
        HoldResponse hold = allocation.createHold(new CreateHoldRequest(slot.id(), user, 2, List.of("B1", "B2")), user);

        allocation.confirm(hold.holdId(), user, null);
        clock.advance(Duration.ofSeconds(200));
        expiry.sweep();

        assertThat(status(slot.id(), "B1")).isEqualTo("SOLD");
        assertThat(inventory.balance(slot.id()).sold()).isEqualTo(2);
        assertThat(inventory.balance(slot.id()).balanced()).isTrue();
    }

    private String status(Long slotId, String label) {
        return inventory.seats(slotId).stream()
                .filter(s -> s.label().equals(label))
                .map(SeatResponse::status)
                .findFirst().orElseThrow();
    }
}
