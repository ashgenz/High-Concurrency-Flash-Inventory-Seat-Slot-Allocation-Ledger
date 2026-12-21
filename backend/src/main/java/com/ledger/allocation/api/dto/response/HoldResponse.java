package com.ledger.allocation.api.dto.response;

import java.time.Instant;
import java.util.List;

/** PS-02 contract: { holdId, status: "HELD", expiresAt } plus useful extras. */
public record HoldResponse(
        Long holdId,
        Long slotId,
        String userId,
        String status,
        Instant expiresAt,
        int quantity,
        Integer shardIndex,
        List<String> seatIds,
        int attempts) {
}
