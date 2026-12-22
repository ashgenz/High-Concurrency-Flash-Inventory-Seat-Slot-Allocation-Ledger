package com.ledger.allocation.api.controller;

import com.ledger.allocation.api.dto.request.OtpResendRequest;
import com.ledger.allocation.api.dto.request.OtpSendRequest;
import com.ledger.allocation.api.dto.request.OtpVerifyRequest;
import com.ledger.allocation.api.dto.response.OtpSendResponse;
import com.ledger.allocation.api.dto.response.OtpVerifyResponse;
import com.ledger.allocation.security.CurrentUser;
import com.ledger.allocation.service.OtpService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

/**
 * OTP for the payment step:
 *   POST /api/v1/otp/send    { holdId, channel, destination } -> 201 { challengeId, expiresAt, ... }
 *   POST /api/v1/otp/verify  { challengeId, code }            -> 200 { verified, attemptsLeft }
 *   POST /api/v1/otp/resend  { challengeId }                  -> 200 new code (after cooldown)
 * Then pay with POST /api/v1/payments including otpChallengeId.
 */
@RestController
@RequestMapping("/api/v1/otp")
public class OtpController {

    private final OtpService otpService;
    private final CurrentUser currentUser;

    public OtpController(OtpService otpService, CurrentUser currentUser) {
        this.otpService = otpService;
        this.currentUser = currentUser;
    }

    @PostMapping("/send")
    @ResponseStatus(HttpStatus.CREATED)
    public OtpSendResponse send(@Valid @RequestBody OtpSendRequest request) {
        return otpService.send(request, currentUser.resolveOrNull(request.userId()));
    }

    @PostMapping("/verify")
    public OtpVerifyResponse verify(@Valid @RequestBody OtpVerifyRequest request) {
        return otpService.verify(request.challengeId(), request.code(), currentUser.resolveOrNull(request.userId()));
    }

    @PostMapping("/resend")
    public OtpSendResponse resend(@Valid @RequestBody OtpResendRequest request) {
        return otpService.resend(request.challengeId(), currentUser.resolveOrNull(request.userId()), request.destination());
    }
}
