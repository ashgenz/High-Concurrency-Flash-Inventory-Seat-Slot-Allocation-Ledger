package com.ledger.allocation.api.controller;

import com.ledger.allocation.api.dto.request.ForgotPasswordRequest;
import com.ledger.allocation.api.dto.request.LoginRequest;
import com.ledger.allocation.api.dto.request.RegisterRequest;
import com.ledger.allocation.api.dto.request.ResetPasswordRequest;
import com.ledger.allocation.api.dto.response.AuthResponse;
import com.ledger.allocation.api.dto.response.OtpSendResponse;
import com.ledger.allocation.domain.exception.ApiException;
import com.ledger.allocation.security.CurrentUser;
import com.ledger.allocation.service.AuthService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api/v1/auth")
public class AuthController {

    private final AuthService authService;
    private final CurrentUser currentUser;

    public AuthController(AuthService authService, CurrentUser currentUser) {
        this.authService = authService;
        this.currentUser = currentUser;
    }

    @PostMapping("/register")
    @ResponseStatus(HttpStatus.CREATED)
    public AuthResponse register(@Valid @RequestBody RegisterRequest request) {
        return authService.register(request);
    }

    @PostMapping("/login")
    public AuthResponse login(@Valid @RequestBody LoginRequest request) {
        return authService.login(request);
    }

    @GetMapping("/me")
    public AuthResponse me() {
        String userId = currentUser.fromToken()
                .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "AUTH_REQUIRED", "Login required"));
        return authService.me(userId);
    }

    @PostMapping("/forgot-password")
    public ResponseEntity<OtpSendResponse> forgotPassword(@Valid @RequestBody ForgotPasswordRequest request) {
        return ResponseEntity.ok(authService.requestPasswordReset(request.phone()));
    }

    @PostMapping("/reset-password")
    public ResponseEntity<Map<String, String>> resetPassword(
            @Valid @RequestBody ResetPasswordRequest request) {

        authService.resetPassword(request);

        return ResponseEntity.ok(
                Map.of("message", "Password updated successfully.")
        );
    }
}