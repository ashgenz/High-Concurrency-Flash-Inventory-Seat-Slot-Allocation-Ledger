-- Support user-initiated full and partial refunds on confirmed bookings
ALTER TABLE booking_confirmations
    ADD COLUMN refunded_amount BIGINT NOT NULL DEFAULT 0;

ALTER TABLE refunds
    ALTER COLUMN payment_id DROP NOT NULL;

ALTER TABLE refunds
    ADD COLUMN booking_id BIGINT REFERENCES booking_confirmations (id);

ALTER TABLE refunds
    ADD COLUMN seat_labels VARCHAR(500);
