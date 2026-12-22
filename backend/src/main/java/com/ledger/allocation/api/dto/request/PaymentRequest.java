package com.ledger.allocation.api.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;

/**
 * Demo gateway payment. Card 4000000000000002 is declined; UPI IDs starting with "fail" fail.
 * OTP: send otpChallengeId (from POST /api/v1/otp/send) + otp. Without a challenge the legacy
 * demo OTP 123456 is accepted, unless otp.require-challenge=true.
 */
public record PaymentRequest(
        @NotNull Long holdId,
        @NotBlank @Pattern(regexp = "UPI|CARD") String method,
        String upiId,
        String cardNumber,
        String otp,
        String userId,
        Long otpChallengeId) {
}
