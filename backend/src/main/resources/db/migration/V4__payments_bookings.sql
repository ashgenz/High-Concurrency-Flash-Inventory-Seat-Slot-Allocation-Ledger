CREATE TABLE payments (
    id             BIGSERIAL PRIMARY KEY,
    hold_id        BIGINT       NOT NULL REFERENCES reservation_holds (id),
    user_id        VARCHAR(128) NOT NULL,
    amount         BIGINT       NOT NULL CHECK (amount >= 0),
    method         VARCHAR(20)  NOT NULL,
    last4          VARCHAR(4),
    gateway_ref    VARCHAR(64)  NOT NULL UNIQUE,
    status         VARCHAR(20)  NOT NULL,
    failure_reason VARCHAR(255),
    created_at     TIMESTAMPTZ  NOT NULL DEFAULT CURRENT_TIMESTAMP,
    completed_at   TIMESTAMPTZ
);

CREATE TABLE booking_confirmations (
    id          BIGSERIAL PRIMARY KEY,
    booking_ref VARCHAR(32)  NOT NULL UNIQUE,
    hold_id     BIGINT       NOT NULL UNIQUE REFERENCES reservation_holds (id),
    user_id     VARCHAR(128) NOT NULL,
    slot_id     BIGINT       NOT NULL REFERENCES inventory_slots (id),
    payment_id  BIGINT REFERENCES payments (id),
    amount      BIGINT       NOT NULL,
    status      VARCHAR(20)  NOT NULL,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE refunds (
    id         BIGSERIAL PRIMARY KEY,
    payment_id BIGINT       NOT NULL REFERENCES payments (id),
    amount     BIGINT       NOT NULL,
    reason     VARCHAR(64)  NOT NULL,
    status     VARCHAR(20)  NOT NULL,
    created_at TIMESTAMPTZ  NOT NULL DEFAULT CURRENT_TIMESTAMP
);
