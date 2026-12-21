package com.ledger.allocation.support;

import com.ledger.allocation.infrastructure.time.ClockProvider;

import java.time.Duration;
import java.time.Instant;
import java.util.concurrent.atomic.AtomicReference;

/** A clock tests can move forward instantly ("2 minutes later") instead of sleeping. */
public class MutableTestClock implements ClockProvider {

    private final AtomicReference<Instant> now = new AtomicReference<>(Instant.now());

    @Override
    public Instant now() {
        return now.get();
    }

    public void advance(Duration duration) {
        now.updateAndGet(t -> t.plus(duration));
    }

    public void reset() {
        now.set(Instant.now());
    }
}
