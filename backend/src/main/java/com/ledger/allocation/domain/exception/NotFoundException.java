package com.ledger.allocation.domain.exception;

import org.springframework.http.HttpStatus;

/** 404 - unknown slot, hold, booking */
public class NotFoundException extends ApiException {
    public NotFoundException(String code, String message) {
        super(HttpStatus.NOT_FOUND, code, message);
    }
}
