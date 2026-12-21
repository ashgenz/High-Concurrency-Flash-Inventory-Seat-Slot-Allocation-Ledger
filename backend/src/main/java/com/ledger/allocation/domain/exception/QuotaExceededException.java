package com.ledger.allocation.domain.exception;

import org.springframework.http.HttpStatus;

/** 429 - per-user hold quota or rate limit exceeded */
public class QuotaExceededException extends ApiException {
    public QuotaExceededException(String code, String message) {
        super(HttpStatus.TOO_MANY_REQUESTS, code, message);
    }
}
