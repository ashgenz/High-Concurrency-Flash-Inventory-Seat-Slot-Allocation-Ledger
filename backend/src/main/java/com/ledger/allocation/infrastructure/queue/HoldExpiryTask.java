package com.ledger.allocation.infrastructure.queue;

import com.ledger.allocation.infrastructure.time.ClockProvider;

import java.time.Duration;
import java.time.Instant;
import java.util.concurrent.Delayed;
import java.util.concurrent.TimeUnit;

/** Queue item: becomes available from the DelayQueue exactly when the hold expires. */
public final class HoldExpiryTask implements Delayed {

    private final Long holdId;
    private final Instant expiresAt;
    private final ClockProvider clock;

    public HoldExpiryTask(Long holdId, Instant expiresAt, ClockProvider clock) {
        this.holdId = holdId;
        this.expiresAt = expiresAt;
        this.clock = clock;
    }

    public Long getHoldId() { return holdId; }
    public Instant getExpiresAt() { return expiresAt; }

    @Override
    public long getDelay(TimeUnit unit) {
        long ms = Duration.between(clock.now(), expiresAt).toMillis();
        return unit.convert(ms, TimeUnit.MILLISECONDS);
    }

    @Override
    public int compareTo(Delayed other) {
        if (other instanceof HoldExpiryTask t) {
            return expiresAt.compareTo(t.expiresAt);
        }
        return Long.compare(getDelay(TimeUnit.MILLISECONDS), other.getDelay(TimeUnit.MILLISECONDS));
    }
}
