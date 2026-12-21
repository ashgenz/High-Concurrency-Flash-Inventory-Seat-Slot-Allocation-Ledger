package com.ledger.allocation.api.dto.response;

public record PaymentResponse(
        Long paymentId,
        String gatewayRef,
        String status,
        String bookingId,
        String failureReason,
        long amount) {
}
