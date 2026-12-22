package com.ledger.allocation.api.dto.response;

import java.time.Instant;

public record OtpVerifyResponse(Long challengeId, boolean verified, String status, int attemptsLeft, Instant expiresAt) {
}
