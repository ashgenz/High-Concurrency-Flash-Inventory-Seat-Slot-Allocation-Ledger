package com.ledger.allocation.infrastructure.otp;

import com.ledger.allocation.domain.enums.OtpChannel;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

/** Demo delivery: writes the OTP to the server log (only in demo mode, never in production). */
@Component
@ConditionalOnProperty(name = "otp.provider", havingValue = "logging", matchIfMissing = true)
public class LoggingOtpSender implements OtpSender {

    private static final Logger log = LoggerFactory.getLogger(LoggingOtpSender.class);

    private final boolean demoMode;

    public LoggingOtpSender(@Value("${otp.demo-mode:true}") boolean demoMode) {
        this.demoMode = demoMode;
    }

    @Override
    public void send(OtpChannel channel, String destination, String code) {
        String hint = destination.length() > 4 ? "***" + destination.substring(destination.length() - 4) : "***";
        if (demoMode) {
            log.info("[DEMO OTP] {} to {}: {}", channel, hint, code);
        } else {
            log.info("OTP sent via {} to {}", channel, hint);
        }
    }
}