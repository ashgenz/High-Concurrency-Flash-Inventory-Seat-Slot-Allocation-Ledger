package com.ledger.allocation.infrastructure.otp;

import com.ledger.allocation.domain.enums.OtpChannel;

public interface OtpSender {
    void send(OtpChannel channel, String destination, String code);
}