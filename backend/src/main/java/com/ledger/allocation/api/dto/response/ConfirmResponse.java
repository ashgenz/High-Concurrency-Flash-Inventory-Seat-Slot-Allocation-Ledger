package com.ledger.allocation.api.dto.response;

/** PS-02 contract: { bookingId, status: "CONFIRMED" }. */
public record ConfirmResponse(String bookingId, String status, Long holdId, long amount) {
}
