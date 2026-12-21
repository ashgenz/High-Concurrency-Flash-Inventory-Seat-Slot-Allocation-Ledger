-- Events / item batches and their inventory (sharded counters or seat map)
CREATE TABLE inventory_slots (
    id                        BIGSERIAL PRIMARY KEY,
    title                     VARCHAR(200) NOT NULL,
    category                  VARCHAR(50)  NOT NULL,
    venue                     VARCHAR(200),
    starts_at                 TIMESTAMPTZ,
    total_capacity            INT          NOT NULL CHECK (total_capacity >= 0),
    hold_ttl_seconds          INT          NOT NULL CHECK (hold_ttl_seconds > 0),
    max_units_per_user        INT          NOT NULL CHECK (max_units_per_user > 0),
    max_active_holds_per_user INT          NOT NULL CHECK (max_active_holds_per_user > 0),
    unit_price                INT          NOT NULL DEFAULT 0 CHECK (unit_price >= 0),
    seated                    BOOLEAN      NOT NULL DEFAULT FALSE,
    shard_count               INT          NOT NULL DEFAULT 1 CHECK (shard_count > 0),
    created_at                TIMESTAMPTZ  NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE inventory_shards (
    id              BIGSERIAL PRIMARY KEY,
    slot_id         BIGINT NOT NULL REFERENCES inventory_slots (id) ON DELETE CASCADE,
    shard_index     INT    NOT NULL,
    available_count INT    NOT NULL CHECK (available_count >= 0),
    held_count      INT    NOT NULL CHECK (held_count >= 0),
    sold_count      INT    NOT NULL CHECK (sold_count >= 0),
    version         BIGINT NOT NULL DEFAULT 0,
    CONSTRAINT uq_shard UNIQUE (slot_id, shard_index)
);

CREATE TABLE seats (
    id          BIGSERIAL PRIMARY KEY,
    slot_id     BIGINT      NOT NULL REFERENCES inventory_slots (id) ON DELETE CASCADE,
    seat_label  VARCHAR(20) NOT NULL,
    section     VARCHAR(50) NOT NULL,
    row_label   VARCHAR(10) NOT NULL,
    seat_number INT         NOT NULL,
    price       INT         NOT NULL CHECK (price >= 0),
    status      VARCHAR(20) NOT NULL,
    hold_id     BIGINT,
    version     BIGINT      NOT NULL DEFAULT 0,
    CONSTRAINT uq_seat UNIQUE (slot_id, seat_label)
);
