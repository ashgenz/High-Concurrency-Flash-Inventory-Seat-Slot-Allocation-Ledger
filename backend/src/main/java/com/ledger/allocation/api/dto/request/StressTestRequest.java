package com.ledger.allocation.api.dto.request;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;

/**
 * Fire N parallel holds. If slotId is null a fresh slot with "capacity" units is created,
 * e.g. 100 users racing for the last 5 units.
 */
public record StressTestRequest(
        Long slotId,
        @Min(1) @Max(1000) Integer users,
        @Min(1) @Max(1000) Integer capacity,
        @Min(1) @Max(16) Integer shards,
        @Min(1) @Max(128) Integer threads) {
}
