package com.ledger.allocation.api.dto.response;

/** Invariant check: total == available + held + sold. */
public record BalanceResponse(Long slotId, int total, int available, int held, int sold, boolean balanced) {
}
