package com.ledger.allocation.service;

import com.ledger.allocation.api.dto.request.OtpSendRequest;
import com.ledger.allocation.api.dto.response.OtpSendResponse;
import com.ledger.allocation.api.dto.response.OtpVerifyResponse;
import com.ledger.allocation.domain.entity.OtpChallenge;
import com.ledger.allocation.domain.entity.ReservationHold;
import com.ledger.allocation.domain.enums.HoldStatus;
import com.ledger.allocation.domain.enums.OtpChannel;
import com.ledger.allocation.domain.enums.OtpStatus;
import com.ledger.allocation.domain.exception.BadRequestException;
import com.ledger.allocation.domain.exception.ConflictException;
import com.ledger.allocation.domain.exception.GoneException;
import com.ledger.allocation.domain.exception.NotFoundException;
import com.ledger.allocation.domain.exception.QuotaExceededException;
import com.ledger.allocation.infrastructure.otp.OtpSender;
import com.ledger.allocation.infrastructure.time.ClockProvider;
import com.ledger.allocation.repository.OtpChallengeRepository;
import com.ledger.allocation.repository.ReservationHoldRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.HexFormat;

/**
 * OTP for payment, registration, and password reset.
 * <ul>
 *   <li>Code: 6 random digits from SecureRandom, valid for otp.ttl-seconds (default 180 s).</li>
 *   <li>Stored as SHA-256(salt : code : server secret); compared in constant time.</li>
 *   <li>Limits: 5 wrong attempts then LOCKED, 30 s resend cooldown, 3 resends, 5 OTPs per user per 10 min.</li>
 *   <li>Single use: a payment or auth flow consumes a VERIFIED OTP exactly once.</li>
 * </ul>
 */
@Service
public class OtpService {

    private static final SecureRandom RANDOM = new SecureRandom();

    private final OtpChallengeRepository challenges;
    private final ReservationHoldRepository holds;
    private final OtpSender sender;
    private final ClockProvider clock;
    private final int length;
    private final int ttlSeconds;
    private final int maxAttempts;
    private final int resendCooldownSeconds;
    private final int maxResends;
    private final int maxSendsPerWindow;
    private final int windowMinutes;
    private final boolean demoMode;
    private final String secret;

    public OtpService(OtpChallengeRepository challenges, ReservationHoldRepository holds, OtpSender sender,
                      ClockProvider clock,
                      @Value("${otp.length:6}") int length,
                      @Value("${otp.ttl-seconds:180}") int ttlSeconds,
                      @Value("${otp.max-attempts:5}") int maxAttempts,
                      @Value("${otp.resend-cooldown-seconds:30}") int resendCooldownSeconds,
                      @Value("${otp.max-resends:3}") int maxResends,
                      @Value("${otp.max-sends-per-window:5}") int maxSendsPerWindow,
                      @Value("${otp.window-minutes:10}") int windowMinutes,
                      @Value("${otp.demo-mode:true}") boolean demoMode,
                      @Value("${otp.secret:change-this-otp-secret}") String secret) {
        this.challenges = challenges;
        this.holds = holds;
        this.sender = sender;
        this.clock = clock;
        this.length = length;
        this.ttlSeconds = ttlSeconds;
        this.maxAttempts = maxAttempts;
        this.resendCooldownSeconds = resendCooldownSeconds;
        this.maxResends = maxResends;
        this.maxSendsPerWindow = maxSendsPerWindow;
        this.windowMinutes = windowMinutes;
        this.demoMode = demoMode;
        this.secret = secret;
    }

    // ------------------------------------------------------------------ send / resend

    public OtpSendResponse send(OtpSendRequest request, String userId) {
        ReservationHold hold = holds.findById(request.holdId())
                .orElseThrow(() -> new NotFoundException("HOLD_NOT_FOUND", "No hold with id " + request.holdId()));
        String owner = userId != null ? userId : hold.getUserId();
        if (!owner.equals(hold.getUserId())) {
            throw new NotFoundException("HOLD_NOT_FOUND", "No hold with id " + request.holdId());
        }
        Instant now = clock.now();
        if (hold.getStatus() != HoldStatus.HELD || !hold.getExpiresAt().isAfter(now)) {
            throw new ConflictException("HOLD_NOT_ACTIVE", "OTP can only be sent for an active hold");
        }

        OtpChannel channel = OtpChannel.valueOf(request.channel());
        String destination = request.destination().trim();
        validateDestination(channel, destination);

        long recent = challenges.countByUserIdAndCreatedAtAfter(owner, now.minus(Duration.ofMinutes(windowMinutes)));
        if (recent >= maxSendsPerWindow) {
            throw new QuotaExceededException("OTP_RATE_LIMITED",
                    "Too many OTP requests. Try again in a few minutes.");
        }

        // Only the newest OTP for a hold is valid.
        for (OtpChallenge old : challenges.findByHoldIdAndStatus(hold.getId(), OtpStatus.PENDING)) {
            old.setStatus(OtpStatus.EXPIRED);
            challenges.save(old);
        }

        String code = newCode();
        OtpChallenge c = new OtpChallenge();
        c.setUserId(owner);
        c.setHoldId(hold.getId());
        c.setChannel(channel);
        c.setMaskedDestination(mask(channel, destination));
        applyCode(c, code, now);
        c.setStatus(OtpStatus.PENDING);
        c.setAttempts(0);
        c.setMaxAttempts(maxAttempts);
        c.setResendCount(0);
        c.setCreatedAt(now);
        c = challenges.save(c);

        sender.send(channel, destination, code);
        return toSendResponse(c, code);
    }

    /** Auth flows (REGISTER / PASSWORD_RESET): sends an OTP without requiring a hold. */
    public OtpSendResponse sendAuthOtp(OtpChannel channel, String destination, String purpose) {
        String normalized = destination.trim();
        validateDestination(channel, normalized);

        String bucketKey = purpose + ":" + normalized;
        Instant now = clock.now();
        long recent = challenges.countByUserIdAndCreatedAtAfter(bucketKey, now.minus(Duration.ofMinutes(windowMinutes)));
        if (recent >= maxSendsPerWindow) {
            throw new QuotaExceededException("OTP_RATE_LIMITED",
                    "Too many OTP requests. Try again in a few minutes.");
        }

        String code = newCode();
        OtpChallenge c = new OtpChallenge();
        c.setUserId(bucketKey);
        c.setHoldId(null);
        c.setChannel(channel);
        c.setMaskedDestination(mask(channel, normalized));
        applyCode(c, code, now);
        c.setStatus(OtpStatus.PENDING);
        c.setAttempts(0);
        c.setMaxAttempts(maxAttempts);
        c.setResendCount(0);
        c.setCreatedAt(now);
        c = challenges.save(c);

        sender.send(channel, normalized, code);
        return toSendResponse(c, code);
    }

    /** New code for the same challenge, after the cooldown, at most otp.max-resends times. */
    public OtpSendResponse resend(Long challengeId, String userId, String destination) {
        OtpChallenge c = load(challengeId, userId);
        Instant now = clock.now();
        if (c.getStatus() != OtpStatus.PENDING) {
            throw new ConflictException("OTP_NOT_PENDING", "This OTP is already " + c.getStatus());
        }
        if (c.getResendCount() >= maxResends) {
            throw new QuotaExceededException("OTP_RESEND_LIMIT", "You have used all resends for this OTP");
        }
        Instant availableAt = c.getLastSentAt().plusSeconds(resendCooldownSeconds);
        if (now.isBefore(availableAt)) {
            throw new QuotaExceededException("OTP_RESEND_COOLDOWN",
                    "Please wait " + Duration.between(now, availableAt).toSeconds() + " s before resending");
        }
        String code = newCode();
        applyCode(c, code, now);
        c.setAttempts(0);
        c.setResendCount(c.getResendCount() + 1);
        c = challenges.save(c);

        sender.send(c.getChannel(), destination != null ? destination : c.getMaskedDestination(), code);
        return toSendResponse(c, code);
    }

    // ------------------------------------------------------------------ verify / consume

    public OtpVerifyResponse verify(Long challengeId, String code, String userId) {
        OtpChallenge c = load(challengeId, userId);
        Instant now = clock.now();
        switch (c.getStatus()) {
            case VERIFIED -> {
                return toVerifyResponse(c); // verifying again is harmless
            }
            case CONSUMED -> throw new ConflictException("OTP_ALREADY_USED", "This OTP was already used");
            case LOCKED -> throw new QuotaExceededException("OTP_LOCKED", "Too many wrong attempts. Request a new OTP.");
            case EXPIRED -> throw new GoneException("OTP_EXPIRED", "This OTP has expired. Request a new one.");
            default -> {
                // PENDING: check below
            }
        }
        if (!c.getExpiresAt().isAfter(now)) {
            c.setStatus(OtpStatus.EXPIRED);
            challenges.save(c);
            throw new GoneException("OTP_EXPIRED", "This OTP has expired. Request a new one.");
        }
        if (matches(c, code)) {
            c.setStatus(OtpStatus.VERIFIED);
            c.setVerifiedAt(now);
            return toVerifyResponse(challenges.save(c));
        }
        c.setAttempts(c.getAttempts() + 1);
        if (c.getAttempts() >= c.getMaxAttempts()) {
            c.setStatus(OtpStatus.LOCKED);
            challenges.save(c);
            throw new QuotaExceededException("OTP_LOCKED", "Too many wrong attempts. Request a new OTP.");
        }
        challenges.save(c);
        int left = c.getMaxAttempts() - c.getAttempts();
        throw new BadRequestException("OTP_INVALID", "Wrong OTP. " + left + " attempt(s) left.");
    }

    /**
     * Used by the payment step: the OTP must be verified for this hold and not used before.
     * If a code is passed and the OTP is still pending, it is verified first.
     */
    public void verifyAndConsume(Long challengeId, String code, Long holdId, String userId) {
        OtpChallenge c = load(challengeId, userId);
        if (!c.getHoldId().equals(holdId)) {
            throw new BadRequestException("OTP_HOLD_MISMATCH", "This OTP was issued for a different booking");
        }
        if (c.getStatus() == OtpStatus.PENDING) {
            if (code == null || code.isBlank()) {
                throw new BadRequestException("OTP_REQUIRED", "Enter the OTP sent to you");
            }
            verify(challengeId, code, userId);
        }
        int rows = challenges.consumeIfVerified(challengeId, holdId, OtpStatus.VERIFIED, OtpStatus.CONSUMED, clock.now());
        if (rows == 0) {
            OtpChallenge fresh = challenges.findById(challengeId).orElseThrow();
            if (fresh.getStatus() == OtpStatus.CONSUMED) {
                throw new ConflictException("OTP_ALREADY_USED", "This OTP was already used");
            }
            throw new ConflictException("OTP_NOT_VERIFIED", "OTP is " + fresh.getStatus());
        }
    }

    /** Used by register and reset-password: ensures the challenge is VERIFIED for this purpose & destination, then consumes it. */
    @Transactional
    public void assertVerifiedAndConsume(Long challengeId, String destination, String purpose) {
        String normalized = destination.trim();
        OtpChallenge c = challenges.findById(challengeId)
                .orElseThrow(() -> new NotFoundException("OTP_NOT_FOUND", "No OTP with id " + challengeId));

        String expectedBucket = purpose + ":" + normalized;
        if (!expectedBucket.equals(c.getUserId())) {
            throw new BadRequestException("OTP_PURPOSE_MISMATCH", "This OTP is not valid for " + purpose);
        }
        if (c.getStatus() == OtpStatus.CONSUMED) {
            throw new ConflictException("OTP_ALREADY_USED", "This OTP was already used");
        }
        if (c.getStatus() != OtpStatus.VERIFIED) {
            throw new ConflictException("OTP_NOT_VERIFIED", "OTP must be verified first");
        }
        if (!c.getExpiresAt().isAfter(clock.now())) {
            c.setStatus(OtpStatus.EXPIRED);
            challenges.save(c);
            throw new GoneException("OTP_EXPIRED", "This OTP has expired. Request a new one.");
        }
        c.setStatus(OtpStatus.CONSUMED);
        challenges.save(c);
    }

    // ------------------------------------------------------------------ helpers

    private OtpChallenge load(Long challengeId, String userId) {
        OtpChallenge c = challenges.findById(challengeId)
                .orElseThrow(() -> new NotFoundException("OTP_NOT_FOUND", "No OTP with id " + challengeId));
        if (userId != null && !userId.equals(c.getUserId())) {
            throw new NotFoundException("OTP_NOT_FOUND", "No OTP with id " + challengeId);
        }
        return c;
    }

    private void applyCode(OtpChallenge c, String code, Instant now) {
        byte[] saltBytes = new byte[16];
        RANDOM.nextBytes(saltBytes);
        String salt = HexFormat.of().formatHex(saltBytes);
        c.setSalt(salt);
        c.setCodeHash(hash(salt, code));
        c.setExpiresAt(now.plusSeconds(ttlSeconds));
        c.setLastSentAt(now);
    }

    private boolean matches(OtpChallenge c, String code) {
        byte[] expected = c.getCodeHash().getBytes(StandardCharsets.UTF_8);
        byte[] actual = hash(c.getSalt(), code == null ? "" : code.trim()).getBytes(StandardCharsets.UTF_8);
        return MessageDigest.isEqual(expected, actual); // constant-time comparison
    }

    private String hash(String salt, String code) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256")
                    .digest((salt + ":" + code + ":" + secret).getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    private String newCode() {
        int bound = (int) Math.pow(10, length);
        return String.format("%0" + length + "d", RANDOM.nextInt(bound));
    }

    private static void validateDestination(OtpChannel channel, String destination) {
        boolean ok = channel == OtpChannel.SMS
                ? destination.matches("\\+?\\d{10,15}")
                : destination.matches("[^@\\s]+@[^@\\s]+\\.[^@\\s]+");
        if (!ok) {
            throw new BadRequestException("INVALID_DESTINATION",
                    channel == OtpChannel.SMS ? "Enter a valid phone number" : "Enter a valid email address");
        }
    }

    static String mask(OtpChannel channel, String destination) {
        if (channel == OtpChannel.EMAIL) {
            int at = destination.indexOf('@');
            return destination.charAt(0) + "***" + destination.substring(at);
        }
        String digits = destination.replace("+", "");
        return "******" + digits.substring(digits.length() - 4);
    }

    private OtpSendResponse toSendResponse(OtpChallenge c, String code) {
        return new OtpSendResponse(c.getId(), c.getStatus().name(), c.getChannel().name(), c.getMaskedDestination(),
                c.getExpiresAt(), c.getLastSentAt().plusSeconds(resendCooldownSeconds),
                c.getMaxAttempts() - c.getAttempts(), Math.max(0, maxResends - c.getResendCount()),
                demoMode ? code : null);
    }

    private static OtpVerifyResponse toVerifyResponse(OtpChallenge c) {
        return new OtpVerifyResponse(c.getId(), c.getStatus() == OtpStatus.VERIFIED, c.getStatus().name(),
                Math.max(0, c.getMaxAttempts() - c.getAttempts()), c.getExpiresAt());
    }
}