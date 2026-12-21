package com.ledger.allocation.idempotency;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.ledger.allocation.api.dto.response.HoldResponse;
import com.ledger.allocation.api.dto.response.SlotResponse;
import com.ledger.allocation.domain.enums.HoldStatus;
import com.ledger.allocation.repository.ReservationHoldRepository;
import com.ledger.allocation.support.IntegrationTestBase;
import com.ledger.allocation.support.TestDataFactory;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** PS-02 edge case: a retry with the same Idempotency-Key never creates a second hold / booking. */
@AutoConfigureMockMvc
class IdempotencyReplayTest extends IntegrationTestBase {

    @Autowired
    private MockMvc mvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private ReservationHoldRepository holds;

    @Test
    @DisplayName("Same key + same body: same holdId, only one hold created")
    void sameKeySameBody() throws Exception {
        SlotResponse slot = data.quantitySlot(5, 1);
        String user = TestDataFactory.newUser();
        String key = UUID.randomUUID().toString();
        String body = holdBody(slot.id(), user, 1);

        JsonNode first = postHold(key, body, 201);
        JsonNode second = postHold(key, body, 201);

        assertThat(second.get("holdId").asLong()).isEqualTo(first.get("holdId").asLong());
        assertThat(holds.findByUserIdAndStatusOrderByIdDesc(user, HoldStatus.HELD)).hasSize(1);
    }

    @Test
    @DisplayName("Same key + different body: 409 IDEMPOTENCY_KEY_REUSED")
    void sameKeyDifferentBody() throws Exception {
        SlotResponse slot = data.quantitySlot(5, 1);
        String user = TestDataFactory.newUser();
        String key = UUID.randomUUID().toString();

        postHold(key, holdBody(slot.id(), user, 1), 201);

        mvc.perform(post("/api/v1/allocations/holds").header("Idempotency-Key", key)
                        .contentType(MediaType.APPLICATION_JSON).content(holdBody(slot.id(), user, 2)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("IDEMPOTENCY_KEY_REUSED"));
    }

    @Test
    @DisplayName("Missing Idempotency-Key: 400")
    void missingKey() throws Exception {
        SlotResponse slot = data.quantitySlot(5, 1);

        mvc.perform(post("/api/v1/allocations/holds")
                        .contentType(MediaType.APPLICATION_JSON).content(holdBody(slot.id(), TestDataFactory.newUser(), 1)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("IDEMPOTENCY_KEY_REQUIRED"));
    }

    @Test
    @DisplayName("Network timeout after confirm: retry with same key returns the same bookingId")
    void confirmRetryReturnsSameBooking() throws Exception {
        SlotResponse slot = data.quantitySlot(5, 1);
        HoldResponse hold = data.hold(slot.id(), TestDataFactory.newUser(), 1);
        String key = UUID.randomUUID().toString();

        String first = confirm(hold.holdId(), key);
        String second = confirm(hold.holdId(), key);

        assertThat(second).isEqualTo(first);
    }

    private JsonNode postHold(String key, String body, int expectedStatus) throws Exception {
        String json = mvc.perform(post("/api/v1/allocations/holds").header("Idempotency-Key", key)
                        .contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().is(expectedStatus))
                .andReturn().getResponse().getContentAsString();
        return objectMapper.readTree(json);
    }

    private String confirm(Long holdId, String key) throws Exception {
        String json = mvc.perform(post("/api/v1/allocations/holds/{id}/confirm", holdId).header("Idempotency-Key", key))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("CONFIRMED"))
                .andReturn().getResponse().getContentAsString();
        return objectMapper.readTree(json).get("bookingId").asText();
    }

    private static String holdBody(Long slotId, String userId, int quantity) {
        return "{\"slotId\":" + slotId + ",\"userId\":\"" + userId + "\",\"quantity\":" + quantity + "}";
    }
}
