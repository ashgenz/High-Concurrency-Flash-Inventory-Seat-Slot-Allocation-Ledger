-- One-time passwords for the payment step. Only a salted SHA-256 hash of the code is stored.
CREATE TABLE otp_challenges (
    id                 BIGSERIAL PRIMARY KEY,
    user_id            VARCHAR(128) NOT NULL,
    hold_id            BIGINT       NOT NULL REFERENCES reservation_holds (id),
    channel            VARCHAR(10)  NOT NULL,
    masked_destination VARCHAR(120) NOT NULL,
    code_hash          VARCHAR(64)  NOT NULL,
    salt               VARCHAR(32)  NOT NULL,
    status             VARCHAR(20)  NOT NULL,
    attempts           INT          NOT NULL DEFAULT 0,
    max_attempts       INT          NOT NULL,
    resend_count       INT          NOT NULL DEFAULT 0,
    expires_at         TIMESTAMPTZ  NOT NULL,
    last_sent_at       TIMESTAMPTZ  NOT NULL,
    verified_at        TIMESTAMPTZ,
    consumed_at        TIMESTAMPTZ,
    created_at         TIMESTAMPTZ  NOT NULL DEFAULT CURRENT_TIMESTAMP,
    version            BIGINT       NOT NULL DEFAULT 0
);

CREATE INDEX idx_otp_user_created ON otp_challenges (user_id, created_at);
CREATE INDEX idx_otp_hold_status ON otp_challenges (hold_id, status);
