package com.ledger.allocation.api.dto.request;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;

import java.util.List;

/**
 * PS-02 contract: { slotId, userId, quantity }. seatIds is used for seat-map events.
 * userId is ignored when the caller is logged in (taken from the JWT instead).
 */
public record CreateHoldRequest(
        @NotNull Long slotId,
        String userId,
        @Min(1) @Max(20) int quantity,
        List<String> seatIds) {
}
