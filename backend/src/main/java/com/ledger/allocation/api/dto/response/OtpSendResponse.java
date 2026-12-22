package com.ledger.allocation.api.dto.response;

import java.time.Instant;

/** devCode is only filled in demo mode (otp.demo-mode=true) so the UI can show the code. */
public record OtpSendResponse(
        Long challengeId,
        String status,
        String channel,
        String maskedDestination,
        Instant expiresAt,
        Instant resendAvailableAt,
        int attemptsLeft,
        int resendsLeft,
        String devCode) {
}
