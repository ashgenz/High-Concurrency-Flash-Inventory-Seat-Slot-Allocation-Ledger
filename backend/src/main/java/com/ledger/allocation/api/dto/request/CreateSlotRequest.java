package com.ledger.allocation.api.dto.request;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;

import java.time.Instant;
import java.util.List;

/**
 * Create an event / item batch.
 * Quantity pool: seated=false, set totalCapacity + shardCount.
 * Seat map:      seated=true, describe sections (capacity = number of seats).
 */
public record CreateSlotRequest(
        @NotBlank String title,
        @NotBlank String category,
        String venue,
        Instant startsAt,
        @Min(0) int totalCapacity,
        @Min(1) @Max(3600) Integer holdTtlSeconds,
        @Min(1) @Max(64) Integer shardCount,
        @Min(1) @Max(20) Integer maxUnitsPerUser,
        @Min(1) @Max(10) Integer maxActiveHoldsPerUser,
        @Min(0) int unitPrice,
        boolean seated,
        @Valid List<SectionSpec> sections) {

    /** One seat section, e.g. Gold, rows D-F, 10 seats per row, Rs 350. */
    public record SectionSpec(
            @NotBlank String name,
            @NotEmpty List<String> rows,
            @Min(1) @Max(100) int seatsPerRow,
            @Min(0) int price) {
    }
}
