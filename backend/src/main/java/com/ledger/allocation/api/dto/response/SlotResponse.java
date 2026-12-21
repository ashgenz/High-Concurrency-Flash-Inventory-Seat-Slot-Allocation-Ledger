package com.ledger.allocation.api.dto.response;

import java.time.Instant;

public record SlotResponse(
        Long id,
        String title,
        String category,
        String venue,
        Instant startsAt,
        int totalCapacity,
        int availableCount,
        int reservedCount,
        int soldCount,
        int holdTtlSeconds,
        int maxUnitsPerUser,
        int maxActiveHoldsPerUser,
        int unitPrice,
        boolean seated,
        int shardCount) {
}
