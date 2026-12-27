package com.ledger.allocation.api.dto.request;

import jakarta.validation.constraints.NotBlank;

public record ForgotPasswordRequest(
        @NotBlank(message = "Phone number is required")
        String phone
) {}