package com.ledger.allocation.api.dto.request;

import jakarta.validation.constraints.NotNull;

/** destination is optional: pass the phone / email again so a real provider can deliver the new code. */
public record OtpResendRequest(@NotNull Long challengeId, String destination, String userId) {
}
