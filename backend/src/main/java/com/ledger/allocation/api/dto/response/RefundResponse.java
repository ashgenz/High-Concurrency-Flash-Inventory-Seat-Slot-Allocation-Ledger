package com.ledger.allocation.api.dto.response;

import java.time.Instant;
import java.util.List;

public record RefundResponse(
        Long refundId,
        String bookingId,
        String bookingStatus,
        long refundedAmount,
        long totalRefundedAmount,
        long bookingAmount,
        List<String> refundedSeatIds,
        List<String> remainingSeatIds,
        String status,
        Instant createdAt) {
}
