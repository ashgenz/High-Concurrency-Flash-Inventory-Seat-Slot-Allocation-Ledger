package com.ledger.allocation.domain.policy;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.util.concurrent.ThreadLocalRandom;

/**
 * expiresAt = now + ttl + random(0..jitter). Spreads expiries out so a batch of holds does not
 * expire in the same millisecond (thundering herd).
 */
@Component
public class JitterPolicy {

    private final long jitterMaxMs;

    public JitterPolicy(@Value("${allocation.jitter-max-ms:5000}") long jitterMaxMs) {
        this.jitterMaxMs = jitterMaxMs;
    }

    public Instant expiresAt(Instant now, int ttlSeconds) {
        long jitter = jitterMaxMs > 0 ? ThreadLocalRandom.current().nextLong(jitterMaxMs + 1) : 0;
        return now.plusSeconds(ttlSeconds).plusMillis(jitter);
    }
}
