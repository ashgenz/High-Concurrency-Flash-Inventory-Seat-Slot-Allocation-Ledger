package com.ledger.allocation.payment;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.ledger.allocation.api.dto.response.HoldResponse;
import com.ledger.allocation.repository.PaymentRepository;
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

/** A payment retried with the same Idempotency-Key is never charged twice. */
@AutoConfigureMockMvc
class PaymentIdempotencyTest extends IntegrationTestBase {

    @Autowired
    private MockMvc mvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private PaymentRepository payments;

    @Test
    @DisplayName("Same key twice: same paymentId and bookingId, only one payment row")
    void noDoubleCharge() throws Exception {
        HoldResponse hold = data.hold(data.quantitySlot(5, 1).id(), TestDataFactory.newUser(), 1);
        String key = UUID.randomUUID().toString();
        String body = "{\"holdId\":" + hold.holdId() + ",\"method\":\"UPI\",\"upiId\":\"demo@upi\",\"otp\":\"123456\"}";

        JsonNode first = pay(key, body);
        JsonNode second = pay(key, body);

        assertThat(first.get("status").asText()).isEqualTo("SUCCESS");
        assertThat(second.get("paymentId").asLong()).isEqualTo(first.get("paymentId").asLong());
        assertThat(second.get("bookingId").asText()).isEqualTo(first.get("bookingId").asText());
        assertThat(payments.findAll().stream().filter(p -> p.getHoldId().equals(hold.holdId())).count()).isEqualTo(1);
    }

    @Test
    @DisplayName("Card: test decline card fails, a normal card succeeds")
    void cards() throws Exception {
        HoldResponse declinedHold = data.hold(data.quantitySlot(5, 1).id(), TestDataFactory.newUser(), 1);
        JsonNode declined = pay(UUID.randomUUID().toString(), "{\"holdId\":" + declinedHold.holdId()
                + ",\"method\":\"CARD\",\"cardNumber\":\"4000 0000 0000 0002\",\"otp\":\"123456\"}");
        assertThat(declined.get("status").asText()).isEqualTo("FAILED");
        assertThat(declined.get("failureReason").asText()).contains("declined");

        HoldResponse okHold = data.hold(data.quantitySlot(5, 1).id(), TestDataFactory.newUser(), 1);
        JsonNode ok = pay(UUID.randomUUID().toString(), "{\"holdId\":" + okHold.holdId()
                + ",\"method\":\"CARD\",\"cardNumber\":\"4111111111111111\",\"otp\":\"123456\"}");
        assertThat(ok.get("status").asText()).isEqualTo("SUCCESS");
    }

    @Test
    @DisplayName("Malformed UPI ID -> 400 INVALID_UPI, nothing recorded")
    void invalidUpi() throws Exception {
        HoldResponse hold = data.hold(data.quantitySlot(5, 1).id(), TestDataFactory.newUser(), 1);

        mvc.perform(post("/api/v1/payments").header("Idempotency-Key", UUID.randomUUID().toString())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"holdId\":" + hold.holdId() + ",\"method\":\"UPI\",\"upiId\":\"not-a-upi\",\"otp\":\"123456\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_UPI"));
        assertThat(payments.findAll().stream().filter(p -> p.getHoldId().equals(hold.holdId())).count()).isZero();
    }

    private JsonNode pay(String key, String body) throws Exception {
        String json = mvc.perform(post("/api/v1/payments").header("Idempotency-Key", key)
                        .contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        return objectMapper.readTree(json);
    }
}
