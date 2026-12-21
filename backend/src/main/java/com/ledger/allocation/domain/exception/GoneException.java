package com.ledger.allocation.domain.exception;

import org.springframework.http.HttpStatus;

/** 410 - hold already expired (late confirmation / late payment) */
public class GoneException extends ApiException {
    public GoneException(String code, String message) {
        super(HttpStatus.GONE, code, message);
    }
}
