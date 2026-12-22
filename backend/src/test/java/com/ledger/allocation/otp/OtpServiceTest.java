package com.ledger.allocation.otp;

import com.ledger.allocation.api.dto.request.OtpSendRequest;
import com.ledger.allocation.api.dto.request.PaymentRequest;
import com.ledger.allocation.api.dto.response.HoldResponse;
import com.ledger.allocation.api.dto.response.OtpSendResponse;
import com.ledger.allocation.api.dto.response.OtpVerifyResponse;
import com.ledger.allocation.api.dto.response.PaymentResponse;
import com.ledger.allocation.domain.entity.OtpChallenge;
import com.ledger.allocation.domain.enums.OtpStatus;
import com.ledger.allocation.domain.exception.ApiException;
import com.ledger.allocation.repository.OtpChallengeRepository;
import com.ledger.allocation.service.OtpService;
import com.ledger.allocation.service.PaymentService;
import com.ledger.allocation.support.IntegrationTestBase;
import com.ledger.allocation.support.TestDataFactory;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.time.Duration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class OtpServiceTest extends IntegrationTestBase {

    private static final String PHONE = "+919876543210";

    @Autowired
    private OtpService otp;

    @Autowired
    private OtpChallengeRepository challenges;

    @Autowired
    private PaymentService payments;

    @Test
    @DisplayName("Send + verify: 6-digit code, masked phone, VERIFIED")
    void sendAndVerify() {
        String user = TestDataFactory.newUser();
        HoldResponse hold = newHold(user);

        OtpSendResponse sent = send(hold, user);

        assertThat(sent.devCode()).matches("\\d{6}");
        assertThat(sent.maskedDestination()).isEqualTo("******3210");
        assertThat(sent.status()).isEqualTo("PENDING");
        assertThat(sent.attemptsLeft()).isEqualTo(5);

        OtpVerifyResponse verified = otp.verify(sent.challengeId(), sent.devCode(), user);
        assertThat(verified.verified()).isTrue();
        assertThat(verified.status()).isEqualTo("VERIFIED");
    }

    @Test
    @DisplayName("Only a salted hash of the code is stored")
    void codeStoredHashed() {
        String user = TestDataFactory.newUser();
        OtpSendResponse sent = send(newHold(user), user);

        OtpChallenge stored = challenges.findById(sent.challengeId()).orElseThrow();
        assertThat(stored.getCodeHash()).hasSize(64).doesNotContain(sent.devCode());
        assertThat(stored.getSalt()).hasSize(32);
    }

    @Test
    @DisplayName("5 wrong attempts lock the OTP; the right code no longer works")
    void locksAfterMaxAttempts() {
        String user = TestDataFactory.newUser();
        OtpSendResponse sent = send(newHold(user), user);
        String wrong = wrongCode(sent.devCode());

        for (int i = 0; i < 4; i++) {
            assertCode(() -> otp.verify(sent.challengeId(), wrong, user), "OTP_INVALID");
        }
        assertCode(() -> otp.verify(sent.challengeId(), wrong, user), "OTP_LOCKED");
        assertCode(() -> otp.verify(sent.challengeId(), sent.devCode(), user), "OTP_LOCKED");
    }

    @Test
    @DisplayName("Code expires after 3 minutes")
    void expires() {
        String user = TestDataFactory.newUser();
        OtpSendResponse sent = send(newHold(user), user);

        clock.advance(Duration.ofSeconds(181));

        assertCode(() -> otp.verify(sent.challengeId(), sent.devCode(), user), "OTP_EXPIRED");
        assertThat(challenges.findById(sent.challengeId()).orElseThrow().getStatus()).isEqualTo(OtpStatus.EXPIRED);
    }

    @Test
    @DisplayName("Resend: 30 s cooldown, new code replaces the old one, max 3 resends")
    void resendRules() {
        String user = TestDataFactory.newUser();
        OtpSendResponse sent = send(newHold(user), user);

        assertCode(() -> otp.resend(sent.challengeId(), user, PHONE), "OTP_RESEND_COOLDOWN");

        clock.advance(Duration.ofSeconds(31));
        OtpSendResponse resent = otp.resend(sent.challengeId(), user, PHONE);
        assertThat(resent.resendsLeft()).isEqualTo(2);
        if (!resent.devCode().equals(sent.devCode())) {
            assertCode(() -> otp.verify(sent.challengeId(), sent.devCode(), user), "OTP_INVALID");
        }

        clock.advance(Duration.ofSeconds(31));
        otp.resend(sent.challengeId(), user, PHONE);
        clock.advance(Duration.ofSeconds(31));
        OtpSendResponse last = otp.resend(sent.challengeId(), user, PHONE);
        assertThat(last.resendsLeft()).isZero();

        clock.advance(Duration.ofSeconds(31));
        assertCode(() -> otp.resend(sent.challengeId(), user, PHONE), "OTP_RESEND_LIMIT");
        assertThat(otp.verify(sent.challengeId(), last.devCode(), user).verified()).isTrue();
    }

    @Test
    @DisplayName("Max 5 OTPs per user per 10 minutes")
    void sendRateLimit() {
        String user = TestDataFactory.newUser();
        HoldResponse hold = newHold(user);
        for (int i = 0; i < 5; i++) {
            send(hold, user);
        }
        assertCode(() -> send(hold, user), "OTP_RATE_LIMITED");
    }

    @Test
    @DisplayName("Requesting a new OTP cancels the previous one")
    void onlyNewestValid() {
        String user = TestDataFactory.newUser();
        HoldResponse hold = newHold(user);
        OtpSendResponse first = send(hold, user);
        OtpSendResponse second = send(hold, user);

        assertCode(() -> otp.verify(first.challengeId(), first.devCode(), user), "OTP_EXPIRED");
        assertThat(otp.verify(second.challengeId(), second.devCode(), user).verified()).isTrue();
    }

    @Test
    @DisplayName("Another user cannot use someone else's OTP")
    void ownerOnly() {
        String user = TestDataFactory.newUser();
        OtpSendResponse sent = send(newHold(user), user);

        assertCode(() -> otp.verify(sent.challengeId(), sent.devCode(), TestDataFactory.newUser()), "OTP_NOT_FOUND");
    }

    @Test
    @DisplayName("Payment with OTP: confirms the booking and consumes the OTP")
    void paymentConsumesOtp() {
        String user = TestDataFactory.newUser();
        HoldResponse hold = newHold(user);
        OtpSendResponse sent = send(hold, user);

        PaymentResponse paid = payments.pay(new PaymentRequest(hold.holdId(), "UPI", "demo@upi", null,
                sent.devCode(), user, sent.challengeId()), user);

        assertThat(paid.status()).isEqualTo("SUCCESS");
        assertThat(paid.bookingId()).startsWith("BK-");
        assertThat(challenges.findById(sent.challengeId()).orElseThrow().getStatus()).isEqualTo(OtpStatus.CONSUMED);
    }

    @Test
    @DisplayName("An OTP works once: retrying a failed payment needs a new OTP")
    void otpSingleUse() {
        String user = TestDataFactory.newUser();
        HoldResponse hold = newHold(user);
        OtpSendResponse sent = send(hold, user);

        PaymentResponse failed = payments.pay(new PaymentRequest(hold.holdId(), "UPI", "fail@upi", null,
                sent.devCode(), user, sent.challengeId()), user);
        assertThat(failed.status()).isEqualTo("FAILED");

        assertCode(() -> payments.pay(new PaymentRequest(hold.holdId(), "UPI", "demo@upi", null,
                sent.devCode(), user, sent.challengeId()), user), "OTP_ALREADY_USED");
    }

    @Test
    @DisplayName("Wrong OTP at payment: rejected, nothing booked")
    void paymentWrongOtp() {
        String user = TestDataFactory.newUser();
        HoldResponse hold = newHold(user);
        OtpSendResponse sent = send(hold, user);

        assertCode(() -> payments.pay(new PaymentRequest(hold.holdId(), "UPI", "demo@upi", null,
                wrongCode(sent.devCode()), user, sent.challengeId()), user), "OTP_INVALID");
        assertThat(challenges.findById(sent.challengeId()).orElseThrow().getStatus()).isEqualTo(OtpStatus.PENDING);
    }

    // ------------------------------------------------------------------ helpers

    private HoldResponse newHold(String user) {
        return data.hold(data.quantitySlot(5, 1).id(), user, 1);
    }

    private OtpSendResponse send(HoldResponse hold, String user) {
        return otp.send(new OtpSendRequest(hold.holdId(), "SMS", PHONE, user), user);
    }

    private static String wrongCode(String right) {
        return "000000".equals(right) ? "111111" : "000000";
    }

    private static void assertCode(org.assertj.core.api.ThrowableAssert.ThrowingCallable call, String code) {
        assertThatThrownBy(call)
                .isInstanceOf(ApiException.class)
                .satisfies(e -> assertThat(((ApiException) e).getCode()).isEqualTo(code));
    }
}
