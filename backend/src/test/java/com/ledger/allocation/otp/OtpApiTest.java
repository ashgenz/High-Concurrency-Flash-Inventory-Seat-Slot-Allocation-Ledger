package com.ledger.allocation.otp;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.ledger.allocation.api.dto.response.HoldResponse;
import com.ledger.allocation.support.IntegrationTestBase;
import com.ledger.allocation.support.TestDataFactory;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

import java.util.UUID;

import static org.hamcrest.Matchers.notNullValue;
import static org.hamcrest.Matchers.startsWith;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** REST contract for /api/v1/otp/* and paying with an OTP challenge. */
@AutoConfigureMockMvc
class OtpApiTest extends IntegrationTestBase {

    @Autowired
    private MockMvc mvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Test
    @DisplayName("send (201) -> verify wrong (400) -> verify right (200) -> pay with OTP (200 SUCCESS)")
    void fullFlow() throws Exception {
        String user = TestDataFactory.newUser();
        HoldResponse hold = data.hold(data.quantitySlot(5, 1).id(), user, 1);

        String sendJson = mvc.perform(post("/api/v1/otp/send").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"holdId\":" + hold.holdId() + ",\"channel\":\"EMAIL\","
                                + "\"destination\":\"aliza@example.com\",\"userId\":\"" + user + "\"}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.challengeId").value(notNullValue()))
                .andExpect(jsonPath("$.maskedDestination").value("a***@example.com"))
                .andExpect(jsonPath("$.expiresAt").value(notNullValue()))
                .andReturn().getResponse().getContentAsString();
        JsonNode sent = objectMapper.readTree(sendJson);
        long challengeId = sent.get("challengeId").asLong();
        String code = sent.get("devCode").asText();
        String wrong = "000000".equals(code) ? "111111" : "000000";

        mvc.perform(post("/api/v1/otp/verify").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"challengeId\":" + challengeId + ",\"code\":\"" + wrong + "\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("OTP_INVALID"));

        mvc.perform(post("/api/v1/otp/verify").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"challengeId\":" + challengeId + ",\"code\":\"" + code + "\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.verified").value(true));

        mvc.perform(post("/api/v1/payments").header("Idempotency-Key", UUID.randomUUID().toString())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"holdId\":" + hold.holdId() + ",\"method\":\"UPI\",\"upiId\":\"demo@upi\","
                                + "\"otpChallengeId\":" + challengeId + ",\"userId\":\"" + user + "\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("SUCCESS"))
                .andExpect(jsonPath("$.bookingId").value(startsWith("BK-")));
    }

    @Test
    @DisplayName("Invalid phone number -> 400 INVALID_DESTINATION")
    void invalidDestination() throws Exception {
        String user = TestDataFactory.newUser();
        HoldResponse hold = data.hold(data.quantitySlot(5, 1).id(), user, 1);

        mvc.perform(post("/api/v1/otp/send").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"holdId\":" + hold.holdId() + ",\"channel\":\"SMS\",\"destination\":\"12ab\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_DESTINATION"));
    }
}
