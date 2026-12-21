package com.ledger.allocation.api.dto.response;

/** outcome: CONFIRMED, ALREADY_CONFIRMED, REFUND_INITIATED or PAYMENT_FAILED. */
public record WebhookResponse(Long holdId, String gatewayRef, String outcome, String bookingId) {
}
