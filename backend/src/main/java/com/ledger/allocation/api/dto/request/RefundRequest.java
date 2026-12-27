package com.ledger.allocation.api.dto.request;

import java.util.List;

/**
 * Refund request for a confirmed booking.
 * For seated events (e.g. Coldplay), pass seatIds for partial refund or omit/empty for full refund.
 * For quantity-pool events, pass quantity for partial refund or omit for full refund.
 */
public record RefundRequest(
        List<String> seatIds,
        Integer quantity,
        String reason,
        String userId) {
}
