package com.ledger.allocation.infrastructure.otp;

import com.ledger.allocation.domain.enums.OtpChannel;

/**
 * Delivers an OTP to the user. The demo implementation only logs it; a real SMS / email provider
 * (e.g. MSG91, Twilio, SES) can be added by implementing this interface.
 */
public interface OtpSender {
    void send(OtpChannel channel, String destination, String code);
}
