package com.ledger.allocation.infrastructure.time;

import java.time.Instant;

/** Source of "now". Injected everywhere so tests can move time forward instantly. */
@FunctionalInterface
public interface ClockProvider {
    Instant now();
}
