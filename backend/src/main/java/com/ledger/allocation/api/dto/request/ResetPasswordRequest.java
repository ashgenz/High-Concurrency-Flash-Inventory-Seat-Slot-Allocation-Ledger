package com.ledger.allocation.api.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record ResetPasswordRequest(
        @NotBlank(message = "Phone number is required")
        @Size(max = 32)
        String phone,

        @NotNull(message = "OTP challenge ID is required")
        Long otpChallengeId,

        @NotBlank(message = "New password is required")
        @Size(min = 6, max = 72, message = "Password must be between 6 and 72 characters")
        String newPassword
) {}