package com.ledger.allocation.domain.exception;

import org.springframework.http.HttpStatus;

/** 409 - insufficient stock, seat taken, hold not active, key reused */
public class ConflictException extends ApiException {
    public ConflictException(String code, String message) {
        super(HttpStatus.CONFLICT, code, message);
    }
}
