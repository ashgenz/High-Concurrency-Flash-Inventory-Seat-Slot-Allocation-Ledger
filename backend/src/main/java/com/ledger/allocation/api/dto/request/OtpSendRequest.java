package com.ledger.allocation.api.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;

/** Ask for an OTP for a hold. channel = SMS (phone number) or EMAIL (email address). */
public record OtpSendRequest(
        @NotNull Long holdId,
        @NotBlank @Pattern(regexp = "SMS|EMAIL") String channel,
        @NotBlank String destination,
        String userId) {
}
