package com.ledger.allocation.api.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;

/** Simulated asynchronous callback from the payment gateway. */
public record WebhookRequest(
        @NotNull Long holdId,
        @NotBlank String gatewayRef,
        @NotBlank @Pattern(regexp = "SUCCESS|FAILED") String status,
        long amount) {
}
