package com.ledger.allocation.api.dto.response;

import java.util.List;

public record StressTestReportResponse(
        Long slotId,
        int requested,
        int succeeded,
        int rejected,
        int errors,
        int totalRetries,
        long durationMs,
        boolean oversold,
        BalanceResponse balance,
        List<TimelineEvent> timeline) {

    /** One request in the race: when it finished, who, outcome, attempts used. */
    public record TimelineEvent(long atMs, String userId, String outcome, int attempts, String detail) {
    }
}
