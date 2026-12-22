package com.ledger.allocation.domain.enums;

/** PENDING -> VERIFIED -> CONSUMED (used once by a payment). EXPIRED / LOCKED are final. */
public enum OtpStatus {
    PENDING, VERIFIED, CONSUMED, EXPIRED, LOCKED
}
