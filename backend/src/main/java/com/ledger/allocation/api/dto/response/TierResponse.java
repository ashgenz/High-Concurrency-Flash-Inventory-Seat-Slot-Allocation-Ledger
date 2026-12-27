package com.ledger.allocation.api.dto.response;

/** Per-tier (section) summary for seated multi-tier events such as Coldplay. */
public record TierResponse(
        String name,
        int price,
        int totalCount,
        int availableCount,
        int heldCount,
        int soldCount) {
}
