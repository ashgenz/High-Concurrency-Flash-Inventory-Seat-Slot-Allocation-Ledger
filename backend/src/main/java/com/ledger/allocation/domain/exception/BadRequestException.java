package com.ledger.allocation.domain.exception;

import org.springframework.http.HttpStatus;

/** 400 - invalid input */
public class BadRequestException extends ApiException {
    public BadRequestException(String code, String message) {
        super(HttpStatus.BAD_REQUEST, code, message);
    }
}
