package com.ledger.allocation.infrastructure.queue;

import com.ledger.allocation.infrastructure.time.ClockProvider;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.util.concurrent.DelayQueue;
import java.util.concurrent.TimeUnit;

/**
 * In-memory min-heap of holds ordered by expiresAt. A worker thread takes items the moment they
 * are due, giving sub-second release without scanning the table.
 */
@Component
public class HoldExpiryDelayQueue {

    private final DelayQueue<HoldExpiryTask> queue = new DelayQueue<>();
    private final ClockProvider clock;

    public HoldExpiryDelayQueue(ClockProvider clock) {
        this.clock = clock;
    }

    public void schedule(Long holdId, Instant expiresAt) {
        queue.put(new HoldExpiryTask(holdId, expiresAt, clock));
    }

    public void cancel(Long holdId) {
        queue.removeIf(t -> t.getHoldId().equals(holdId));
    }

    /** Waits up to the given time for the next due hold; returns null on timeout. */
    public HoldExpiryTask poll(long timeout, TimeUnit unit) throws InterruptedException {
        return queue.poll(timeout, unit);
    }

    public int size() {
        return queue.size();
    }
}
