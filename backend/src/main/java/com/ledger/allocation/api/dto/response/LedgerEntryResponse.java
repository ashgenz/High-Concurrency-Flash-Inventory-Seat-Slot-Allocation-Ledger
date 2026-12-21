package com.ledger.allocation.api.dto.response;

import java.time.Instant;

public record LedgerEntryResponse(
        Long id, Long holdId, Long slotId, String eventType, int quantity, String details, Instant createdAt) {
}
