package com.ledger.allocation.ledger;

import com.ledger.allocation.api.dto.response.HoldResponse;
import com.ledger.allocation.api.dto.response.SlotResponse;
import com.ledger.allocation.support.IntegrationTestBase;
import com.ledger.allocation.support.TestDataFactory;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.test.web.servlet.MockMvc;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Audit endpoints used by the dashboard. */
@AutoConfigureMockMvc
class LedgerApiTest extends IntegrationTestBase {

    @Autowired
    private MockMvc mvc;

    @Test
    @DisplayName("GET /ledger/balance shows the invariant; GET /ledger?holdId lists its events")
    void balanceAndEntries() throws Exception {
        SlotResponse slot = data.quantitySlot(8, 2);
        HoldResponse hold = data.hold(slot.id(), TestDataFactory.newUser(), 2);

        mvc.perform(get("/api/v1/ledger/balance").param("slotId", String.valueOf(slot.id())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(8))
                .andExpect(jsonPath("$.held").value(2))
                .andExpect(jsonPath("$.available").value(6))
                .andExpect(jsonPath("$.balanced").value(true));

        mvc.perform(get("/api/v1/ledger").param("holdId", String.valueOf(hold.holdId())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].eventType").value("HOLD_CREATED"))
                .andExpect(jsonPath("$[0].quantity").value(2));
    }

    @Test
    @DisplayName("GET /ledger without slotId or holdId -> 400")
    void missingParams() throws Exception {
        mvc.perform(get("/api/v1/ledger"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("SLOT_OR_HOLD_REQUIRED"));
    }
}
