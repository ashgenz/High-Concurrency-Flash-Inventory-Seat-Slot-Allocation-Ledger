package com.ledger.allocation.api.controller;

import com.ledger.allocation.api.dto.request.StressTestRequest;
import com.ledger.allocation.api.dto.response.StressTestReportResponse;
import com.ledger.allocation.service.StressHarnessService;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.*;

/** Dashboard button: e.g. 100 parallel users for the last 5 units. */
@RestController
@RequestMapping("/api/v1/stress")
public class StressTestController {

    private final StressHarnessService harness;

    public StressTestController(StressHarnessService harness) {
        this.harness = harness;
    }

    @PostMapping("/burst")
    public StressTestReportResponse burst(@Valid @RequestBody(required = false) StressTestRequest request)
            throws InterruptedException {
        return harness.run(request != null ? request : new StressTestRequest(null, null, null, null, null));
    }
}
