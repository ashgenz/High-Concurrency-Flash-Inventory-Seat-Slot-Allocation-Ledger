package com.ledger.allocation.service;

import com.ledger.allocation.api.dto.request.LoginRequest;
import com.ledger.allocation.api.dto.request.RegisterRequest;
import com.ledger.allocation.api.dto.request.ResetPasswordRequest;
import com.ledger.allocation.api.dto.response.AuthResponse;
import com.ledger.allocation.api.dto.response.OtpSendResponse;
import com.ledger.allocation.domain.entity.User;
import com.ledger.allocation.domain.enums.OtpChannel;
import com.ledger.allocation.domain.enums.Role;
import com.ledger.allocation.domain.exception.ApiException;
import com.ledger.allocation.domain.exception.ConflictException;
import com.ledger.allocation.domain.exception.NotFoundException;
import com.ledger.allocation.infrastructure.time.ClockProvider;
import com.ledger.allocation.repository.UserRepository;
import com.ledger.allocation.security.JwtService;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Registration, login, and OTP-backed password reset. Passwords are BCrypt-hashed; login returns a JWT. */
@Service
public class AuthService {

    private final UserRepository users;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final ClockProvider clock;
    private final OtpService otpService;

    public AuthService(UserRepository users,
                       PasswordEncoder passwordEncoder,
                       JwtService jwtService,
                       ClockProvider clock,
                       OtpService otpService) {
        this.users = users;
        this.passwordEncoder = passwordEncoder;
        this.jwtService = jwtService;
        this.clock = clock;
        this.otpService = otpService;
    }

    @Transactional
    public AuthResponse register(RegisterRequest request) {
        if (users.existsByEmailIgnoreCase(request.email())) {
            throw new ConflictException("EMAIL_TAKEN", "An account with this email already exists");
        }
        String normalizedPhone = request.phone().trim();
        otpService.assertVerifiedAndConsume(request.otpChallengeId(), normalizedPhone, "REGISTER");

        User user = new User();
        user.setName(request.name().trim());
        user.setEmail(request.email().trim().toLowerCase());
        user.setPhone(normalizedPhone);
        user.setPasswordHash(passwordEncoder.encode(request.password()));
        user.setRole(Role.USER);
        user.setCreatedAt(clock.now());
        return toResponse(users.save(user));
    }

    @Transactional(readOnly = true)
    public AuthResponse login(LoginRequest request) {
        User user = users.findByEmailIgnoreCase(request.email().trim())
                .filter(u -> passwordEncoder.matches(request.password(), u.getPasswordHash()))
                .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "INVALID_CREDENTIALS",
                        "Email or password is incorrect"));
        return toResponse(user);
    }

    @Transactional(readOnly = true)
    public AuthResponse me(String userId) {
        User user;
        try {
            user = users.findById(Long.parseLong(userId)).orElse(null);
        } catch (NumberFormatException e) {
            user = null;
        }
        if (user == null) {
            throw new NotFoundException("USER_NOT_FOUND", "User not found");
        }
        return new AuthResponse(null, String.valueOf(user.getId()), user.getName(), user.getEmail(), user.getRole().name());
    }

    public OtpSendResponse requestPasswordReset(String phone) {
        String normalizedPhone = phone.trim();
        users.findByPhone(normalizedPhone)
                .orElseThrow(() -> new NotFoundException("USER_NOT_FOUND", "No account found for this phone number."));
        return otpService.sendAuthOtp(OtpChannel.SMS, normalizedPhone, "PASSWORD_RESET");
    }

    @Transactional
    public void resetPassword(ResetPasswordRequest request) {
        String normalizedPhone = request.phone().trim();
        otpService.assertVerifiedAndConsume(request.otpChallengeId(), normalizedPhone, "PASSWORD_RESET");

        User user = users.findByPhone(normalizedPhone)
                .orElseThrow(() -> new NotFoundException("USER_NOT_FOUND", "No account found for this phone number."));
        user.setPasswordHash(passwordEncoder.encode(request.newPassword()));
        users.save(user);
    }

    private AuthResponse toResponse(User user) {
        return new AuthResponse(jwtService.generate(user), String.valueOf(user.getId()), user.getName(),
                user.getEmail(), user.getRole().name());
    }
}