-- Append-only audit ledger, partitioned by month (DEFAULT partition catches any other month)
CREATE TABLE ledger_entries (
    id         BIGSERIAL,
    hold_id    BIGINT,
    slot_id    BIGINT      NOT NULL,
    event_type VARCHAR(40) NOT NULL,
    quantity   INT         NOT NULL,
    details    VARCHAR(500),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id, created_at)
) PARTITION BY RANGE (created_at);

CREATE TABLE ledger_entries_2026_12 PARTITION OF ledger_entries
    FOR VALUES FROM ('2026-12-01 00:00:00+00') TO ('2027-01-01 00:00:00+00');
CREATE TABLE ledger_entries_2027_01 PARTITION OF ledger_entries
    FOR VALUES FROM ('2027-01-01 00:00:00+00') TO ('2027-02-01 00:00:00+00');
CREATE TABLE ledger_entries_default PARTITION OF ledger_entries DEFAULT;

CREATE TABLE idempotency_records (
    idem_key         VARCHAR(160) PRIMARY KEY,
    endpoint         VARCHAR(120) NOT NULL,
    request_hash     VARCHAR(64)  NOT NULL,
    response_payload TEXT,
    http_status      INT,
    completed        BOOLEAN      NOT NULL DEFAULT FALSE,
    created_at       TIMESTAMPTZ  NOT NULL DEFAULT CURRENT_TIMESTAMP
);
