-- Expiry sweeper: find HELD holds whose time is up
CREATE INDEX idx_holds_status_expires ON reservation_holds (status, expires_at);
-- Per-user quota check
CREATE INDEX idx_holds_user_slot_status ON reservation_holds (user_id, slot_id, status);
-- Seat map + ledger lookups
CREATE INDEX idx_seats_slot ON seats (slot_id);
CREATE INDEX idx_seats_hold ON seats (hold_id);
CREATE INDEX idx_ledger_slot ON ledger_entries (slot_id, created_at);
CREATE INDEX idx_payments_hold ON payments (hold_id);
