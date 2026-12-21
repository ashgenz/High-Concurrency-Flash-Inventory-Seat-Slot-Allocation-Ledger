package com.ledger.allocation.api.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;

/**
 * Demo gateway payment. Test values: OTP 123456 passes; card 4000000000000002 is declined;
 * any UPI ID starting with "fail" fails.
 */
public record PaymentRequest(
        @NotNull Long holdId,
        @NotBlank @Pattern(regexp = "UPI|CARD") String method,
        String upiId,
        String cardNumber,
        @NotBlank String otp,
        String userId) {
}
