package com.ledger.allocation.domain.enums;

/** Every inventory movement written to the append-only ledger. */
public enum LedgerEventType {
    HOLD_CREATED,
    HOLD_EXTENDED,
    HOLD_EXPIRED,
    CONFIRMED,
    RELEASED,
    LATE_PAYMENT_CONFLICT,
    PAYMENT_FAILED,
    REFUND_REQUESTED,
    REFUNDED
}
