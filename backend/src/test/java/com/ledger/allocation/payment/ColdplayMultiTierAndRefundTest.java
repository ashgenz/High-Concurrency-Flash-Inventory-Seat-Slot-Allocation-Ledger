package com.ledger.allocation.payment;

import com.ledger.allocation.api.dto.request.CreateSlotRequest;
import com.ledger.allocation.api.dto.response.BalanceResponse;
import com.ledger.allocation.api.dto.response.SlotResponse;
import com.ledger.allocation.api.dto.response.TierResponse;
import com.ledger.allocation.service.InventoryService;
import com.ledger.allocation.support.IntegrationTestBase;
import com.ledger.allocation.support.TestDataFactory;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@AutoConfigureMockMvc
class ColdplayMultiTierAndRefundTest extends IntegrationTestBase {

    @Autowired
    private MockMvc mvc;

    @Autowired
    private ObjectMapper json;

    @Autowired
    private InventoryService inventory;

    private SlotResponse createColdplayConcert() {
        return inventory.createSlot(new CreateSlotRequest(
                "Coldplay · Music of the Spheres", "CONCERT", "DY Patil Stadium",
                null, 0, 150, null, 5, 1, 0, true, List.of(
                new CreateSlotRequest.SectionSpec("VIP Pit", List.of("VIP-A", "VIP-B"), 2, 12000),
                new CreateSlotRequest.SectionSpec("Gold Stand", List.of("GLD-A"), 3, 8000),
                new CreateSlotRequest.SectionSpec("Silver Stand", List.of("SLV-A"), 3, 4500),
                new CreateSlotRequest.SectionSpec("Bronze Stand", List.of("GEN-A"), 4, 2500))));
    }

    @Test
    @DisplayName("Multi-tier hold auto-assigns seats across tiers, charges combined price, and updates tier counts")
    void multiTierHoldPayAndTierCounts() throws Exception {
        SlotResponse concert = createColdplayConcert();
        String user = TestDataFactory.newUser();

        // Check tiers endpoint
        mvc.perform(get("/api/v1/slots/{id}/tiers", concert.id()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(4)))
                .andExpect(jsonPath("$[0].name").value("VIP Pit"))
                .andExpect(jsonPath("$[0].price").value(12000))
                .andExpect(jsonPath("$[0].availableCount").value(4));

        // Hold 2 VIP Pit + 1 Gold Stand + 2 Bronze Stand (= 5 tickets, maxUnitsPerUser)
        String holdBody = """
                {
                  "slotId": %d,
                  "userId": "%s",
                  "tierQuantities": {
                    "VIP Pit": 2,
                    "Gold Stand": 1,
                    "Bronze Stand": 2
                  }
                }
                """.formatted(concert.id(), user);

        MvcResult holdRes = mvc.perform(post("/api/v1/allocations/holds")
                        .header("Idempotency-Key", key())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(holdBody))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.quantity").value(5))
                .andExpect(jsonPath("$.seatIds", hasSize(5)))
                .andReturn();

        long holdId = json.readTree(holdRes.getResponse().getContentAsString()).get("holdId").asLong();

        // Pay for the multi-tier hold: 2*12000 + 1*8000 + 2*2500 = 37000
        String payBody = """
                {
                  "holdId": %d,
                  "userId": "%s",
                  "method": "UPI",
                  "upiId": "fan@upi",
                  "otp": "123456"
                }
                """.formatted(holdId, user);

        mvc.perform(post("/api/v1/payments")
                        .header("Idempotency-Key", key())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(payBody))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("SUCCESS"))
                .andExpect(jsonPath("$.amount").value(37000));

        List<TierResponse> tiers = inventory.tiers(concert.id());
        assertThat(tiers).extracting(TierResponse::soldCount).containsExactly(2, 1, 0, 2);
        assertThat(tiers).extracting(TierResponse::availableCount).containsExactly(2, 2, 3, 2);

        BalanceResponse balance = inventory.balance(concert.id());
        assertThat(balance.balanced()).isTrue();
        assertThat(balance.sold()).isEqualTo(5);
    }

    @Test
    @DisplayName("Multi-tier hold rejects exceeding maxUnitsPerUser across combined tiers")
    void multiTierRespectsCombinedMaxUnits() throws Exception {
        SlotResponse concert = createColdplayConcert();
        String user = TestDataFactory.newUser();

        String holdBody = """
                {
                  "slotId": %d,
                  "userId": "%s",
                  "tierQuantities": {
                    "VIP Pit": 3,
                    "Gold Stand": 3
                  }
                }
                """.formatted(concert.id(), user);

        mvc.perform(post("/api/v1/allocations/holds")
                        .header("Idempotency-Key", key())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(holdBody))
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.code").value("UNIT_LIMIT_EXCEEDED"));
    }

    @Test
    @DisplayName("Partial and full refunds restore seats to AVAILABLE, prevent double-refund, and keep ledger balanced")
    void partialAndFullRefundFlow() throws Exception {
        SlotResponse concert = createColdplayConcert();
        String user = TestDataFactory.newUser();

        String holdBody = """
                {
                  "slotId": %d,
                  "userId": "%s",
                  "tierQuantities": {
                    "VIP Pit": 1,
                    "Gold Stand": 2
                  }
                }
                """.formatted(concert.id(), user);

        MvcResult holdRes = mvc.perform(post("/api/v1/allocations/holds")
                        .header("Idempotency-Key", key())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(holdBody))
                .andExpect(status().isCreated())
                .andReturn();

        JsonNode holdNode = json.readTree(holdRes.getResponse().getContentAsString());
        long holdId = holdNode.get("holdId").asLong();
        String vipSeat = holdNode.get("seatIds").get(0).asText();
        String goldSeat1 = holdNode.get("seatIds").get(1).asText();
        String goldSeat2 = holdNode.get("seatIds").get(2).asText();

        String payBody = """
                {
                  "holdId": %d,
                  "userId": "%s",
                  "method": "CARD",
                  "cardNumber": "4111111111111111",
                  "otp": "123456"
                }
                """.formatted(holdId, user);

        MvcResult payRes = mvc.perform(post("/api/v1/payments")
                        .header("Idempotency-Key", key())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(payBody))
                .andExpect(status().isOk())
                .andReturn();

        String bookingId = json.readTree(payRes.getResponse().getContentAsString()).get("bookingId").asText();

        // 1. Partial refund: refund 1 Gold Stand seat (8000)
        String partialRefundBody = """
                {
                  "seatIds": ["%s"],
                  "userId": "%s",
                  "reason": "CHANGE_OF_PLANS"
                }
                """.formatted(goldSeat1, user);

        mvc.perform(post("/api/v1/bookings/{id}/refund", bookingId)
                        .header("Idempotency-Key", key())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(partialRefundBody))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.bookingStatus").value("PARTIALLY_REFUNDED"))
                .andExpect(jsonPath("$.refundedAmount").value(8000))
                .andExpect(jsonPath("$.totalRefundedAmount").value(8000))
                .andExpect(jsonPath("$.refundedSeatIds[0]").value(goldSeat1))
                .andExpect(jsonPath("$.remainingSeatIds", hasSize(2)));

        // 2. Double-refund of the same seat is rejected with 409
        mvc.perform(post("/api/v1/bookings/{id}/refund", bookingId)
                        .header("Idempotency-Key", key())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(partialRefundBody))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("SEAT_NOT_REFUNDABLE"));

        // 3. Another buyer can immediately book the refunded seat
        String otherUser = TestDataFactory.newUser();
        String rebookBody = """
                {
                  "slotId": %d,
                  "userId": "%s",
                  "quantity": 1,
                  "seatIds": ["%s"]
                }
                """.formatted(concert.id(), otherUser, goldSeat1);
        mvc.perform(post("/api/v1/allocations/holds")
                        .header("Idempotency-Key", key())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(rebookBody))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.seatIds[0]").value(goldSeat1));

        // 4. Full refund of remaining seats (VIP Pit 12000 + Gold Stand 8000 = 20000)
        mvc.perform(post("/api/v1/bookings/{id}/refund", bookingId)
                        .header("Idempotency-Key", key())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"userId\":\"" + user + "\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.bookingStatus").value("REFUNDED"))
                .andExpect(jsonPath("$.refundedAmount").value(20000))
                .andExpect(jsonPath("$.totalRefundedAmount").value(28000))
                .andExpect(jsonPath("$.remainingSeatIds", hasSize(0)));

        // 5. Refund history & ledger balance check
        mvc.perform(get("/api/v1/bookings/{id}/refunds", bookingId).param("userId", user))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(2)));

        BalanceResponse balance = inventory.balance(concert.id());
        assertThat(balance.balanced()).isTrue();
        assertThat(balance.sold()).isZero();
        assertThat(balance.held()).isEqualTo(1); // the rebooked goldSeat1

        assertThat(vipSeat).isNotBlank();
        assertThat(goldSeat2).isNotBlank();
    }

    private static String key() {
        return "test-" + UUID.randomUUID();
    }
}
