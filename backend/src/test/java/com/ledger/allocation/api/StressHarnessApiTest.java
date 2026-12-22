package com.ledger.allocation.api;

import com.ledger.allocation.support.IntegrationTestBase;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** The dashboard's stress button: 50 parallel users, 5 units, zero overselling. */
@AutoConfigureMockMvc
class StressHarnessApiTest extends IntegrationTestBase {

    @Autowired
    private MockMvc mvc;

    @Test
    @DisplayName("POST /stress/burst: exactly 5 succeed, 45 rejected, not oversold, balanced")
    void burst() throws Exception {
        mvc.perform(post("/api/v1/stress/burst").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"users\":50,\"capacity\":5,\"shards\":2}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.requested").value(50))
                .andExpect(jsonPath("$.succeeded").value(5))
                .andExpect(jsonPath("$.rejected").value(45))
                .andExpect(jsonPath("$.errors").value(0))
                .andExpect(jsonPath("$.oversold").value(false))
                .andExpect(jsonPath("$.balance.balanced").value(true))
                .andExpect(jsonPath("$.balance.available").value(0));
    }
}
