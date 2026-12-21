package com.ledger.allocation.api;

import com.ledger.allocation.api.dto.response.HoldResponse;
import com.ledger.allocation.api.dto.response.SlotResponse;
import com.ledger.allocation.support.IntegrationTestBase;
import com.ledger.allocation.support.TestDataFactory;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

import java.time.Duration;
import java.util.UUID;

import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.notNullValue;
import static org.hamcrest.Matchers.startsWith;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Checks paths, status codes and response/error shapes from the PS-02 API contract. */
@AutoConfigureMockMvc
class AllocationApiContractTest extends IntegrationTestBase {

    @Autowired
    private MockMvc mvc;

    @Test
    @DisplayName("POST /holds -> 201 { holdId, status: HELD, expiresAt }")
    void createHold() throws Exception {
        SlotResponse slot = data.quantitySlot(5, 2);

        mvc.perform(post("/api/v1/allocations/holds").header("Idempotency-Key", key())
                        .contentType(MediaType.APPLICATION_JSON).content(body(slot.id(), TestDataFactory.newUser(), 2)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.holdId").value(notNullValue()))
                .andExpect(jsonPath("$.status").value("HELD"))
                .andExpect(jsonPath("$.expiresAt").value(notNullValue()));
    }

    @Test
    @DisplayName("POST /holds/{id}/confirm -> 200 { bookingId, status: CONFIRMED }")
    void confirmHold() throws Exception {
        SlotResponse slot = data.quantitySlot(5, 1);
        HoldResponse hold = data.hold(slot.id(), TestDataFactory.newUser(), 1);

        mvc.perform(post("/api/v1/allocations/holds/{id}/confirm", hold.holdId()).header("Idempotency-Key", key()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.bookingId").value(startsWith("BK-")))
                .andExpect(jsonPath("$.status").value("CONFIRMED"));
    }

    @Test
    @DisplayName("Sold out -> 409 INSUFFICIENT_INVENTORY with structured error body")
    void soldOut() throws Exception {
        SlotResponse slot = data.quantitySlot(1, 1);
        data.hold(slot.id(), TestDataFactory.newUser(), 1);

        mvc.perform(post("/api/v1/allocations/holds").header("Idempotency-Key", key())
                        .contentType(MediaType.APPLICATION_JSON).content(body(slot.id(), TestDataFactory.newUser(), 1)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("INSUFFICIENT_INVENTORY"))
                .andExpect(jsonPath("$.message").value(notNullValue()))
                .andExpect(jsonPath("$.timestamp").value(notNullValue()));
    }

    @Test
    @DisplayName("Confirm after expiry -> 410 HOLD_EXPIRED")
    void confirmExpired() throws Exception {
        SlotResponse slot = data.quantitySlot(5, 1);
        HoldResponse hold = data.hold(slot.id(), TestDataFactory.newUser(), 1);
        clock.advance(Duration.ofSeconds(200));

        mvc.perform(post("/api/v1/allocations/holds/{id}/confirm", hold.holdId()).header("Idempotency-Key", key()))
                .andExpect(status().isGone())
                .andExpect(jsonPath("$.code").value("HOLD_EXPIRED"));
    }

    @Test
    @DisplayName("Unknown event -> 404, invalid quantity -> 400")
    void errors() throws Exception {
        mvc.perform(post("/api/v1/allocations/holds").header("Idempotency-Key", key())
                        .contentType(MediaType.APPLICATION_JSON).content(body(999_999L, "u1", 1)))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("SLOT_NOT_FOUND"));

        mvc.perform(post("/api/v1/allocations/holds").header("Idempotency-Key", key())
                        .contentType(MediaType.APPLICATION_JSON).content(body(1L, "u1", 0)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
    }

    @Test
    @DisplayName("Seat map: hold specific seats, they show as HELD")
    void seatHold() throws Exception {
        SlotResponse slot = data.seatedSlot();
        String json = "{\"slotId\":" + slot.id() + ",\"userId\":\"" + TestDataFactory.newUser()
                + "\",\"quantity\":2,\"seatIds\":[\"A1\",\"A2\"]}";

        mvc.perform(post("/api/v1/allocations/holds").header("Idempotency-Key", key())
                        .contentType(MediaType.APPLICATION_JSON).content(json))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.seatIds", contains("A1", "A2")));

        mvc.perform(get("/api/v1/slots/{id}/seats", slot.id()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].status").value("HELD"))
                .andExpect(jsonPath("$[1].status").value("HELD"))
                .andExpect(jsonPath("$[2].status").value("AVAILABLE"));
    }

    private static String key() {
        return UUID.randomUUID().toString();
    }

    private static String body(Long slotId, String userId, int quantity) {
        return "{\"slotId\":" + slotId + ",\"userId\":\"" + userId + "\",\"quantity\":" + quantity + "}";
    }
}
