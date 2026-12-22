package com.ledger.allocation.api.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;

public record OtpVerifyRequest(
        @NotNull Long challengeId,
        @NotBlank @Pattern(regexp = "\\d{4,8}") String code,
        String userId) {
}
