CREATE TABLE reservation_holds (
    id          BIGSERIAL PRIMARY KEY,
    slot_id     BIGINT       NOT NULL REFERENCES inventory_slots (id),
    user_id     VARCHAR(128) NOT NULL,
    shard_index INT,
    quantity    INT          NOT NULL CHECK (quantity > 0),
    status      VARCHAR(20)  NOT NULL,
    expires_at  TIMESTAMPTZ  NOT NULL,
    retried     BOOLEAN      NOT NULL DEFAULT FALSE,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at  TIMESTAMPTZ  NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE hold_seats (
    id      BIGSERIAL PRIMARY KEY,
    hold_id BIGINT NOT NULL REFERENCES reservation_holds (id) ON DELETE CASCADE,
    seat_id BIGINT NOT NULL REFERENCES seats (id),
    CONSTRAINT uq_hold_seat UNIQUE (hold_id, seat_id)
);
