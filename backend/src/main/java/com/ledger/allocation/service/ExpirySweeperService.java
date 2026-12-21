package com.ledger.allocation.service;

import com.ledger.allocation.domain.entity.ReservationHold;
import com.ledger.allocation.domain.enums.HoldStatus;
import com.ledger.allocation.domain.enums.LedgerEventType;
import com.ledger.allocation.infrastructure.queue.HoldExpiryDelayQueue;
import com.ledger.allocation.infrastructure.queue.HoldExpiryTask;
import com.ledger.allocation.infrastructure.time.ClockProvider;
import com.ledger.allocation.repository.ReservationHoldRepository;
import jakarta.annotation.PreDestroy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Instant;
import java.util.List;
import java.util.concurrent.ThreadLocalRandom;
import java.util.concurrent.TimeUnit;

/**
 * Hybrid expiry engine (PS-02):
 * 1. DelayQueue worker releases each hold the moment it is due (sub-second, no table scan).
 * 2. @Scheduled sweep is the safety net after restarts / missed items.
 * 3. Confirmation also checks expiresAt atomically (lazy expiry), see AllocationService.
 */
@Service
public class ExpirySweeperService {

    private static final Logger log = LoggerFactory.getLogger(ExpirySweeperService.class);

    private final ReservationHoldRepository holds;
    private final InventoryService inventory;
    private final LedgerService ledger;
    private final HoldExpiryDelayQueue queue;
    private final ClockProvider clock;
    private final TransactionTemplate tx;
    private final int maxRetries;
    private volatile boolean running;
    private Thread worker;

    public ExpirySweeperService(ReservationHoldRepository holds, InventoryService inventory, LedgerService ledger,
                                HoldExpiryDelayQueue queue, ClockProvider clock, PlatformTransactionManager txManager,
                                @Value("${allocation.max-retries:8}") int maxRetries) {
        this.holds = holds;
        this.inventory = inventory;
        this.ledger = ledger;
        this.queue = queue;
        this.clock = clock;
        this.tx = new TransactionTemplate(txManager);
        this.maxRetries = maxRetries;
    }

    /** On startup: re-queue every active hold (queue is in memory), then start the worker. */
    @EventListener(ApplicationReadyEvent.class)
    public void start() {
        List<ReservationHold> active = holds.findByStatus(HoldStatus.HELD);
        active.forEach(h -> queue.schedule(h.getId(), h.getExpiresAt()));
        running = true;
        worker = new Thread(this::runWorker, "hold-expiry-worker");
        worker.setDaemon(true);
        worker.start();
        log.info("Expiry worker started, {} active hold(s) re-queued", active.size());
    }

    @PreDestroy
    public void stop() {
        running = false;
        if (worker != null) {
            worker.interrupt();
        }
    }

    private void runWorker() {
        while (running) {
            try {
                HoldExpiryTask task = queue.poll(1, TimeUnit.SECONDS);
                if (task != null) {
                    expireHold(task.getHoldId());
                }
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                return;
            } catch (Exception e) {
                log.warn("Expiry worker error: {}", e.getMessage());
            }
        }
    }

    /** Backup sweep: expires every HELD hold whose time is up. Returns how many were expired. */
    @Scheduled(fixedDelayString = "${allocation.sweep-interval-ms:10000}",
               initialDelayString = "${allocation.sweep-interval-ms:10000}")
    public int sweep() {
        int expired = 0;
        for (ReservationHold h : holds.findByStatusAndExpiresAtLessThanEqual(HoldStatus.HELD, clock.now())) {
            if (expireHold(h.getId())) {
                expired++;
            }
        }
        if (expired > 0) {
            log.info("Sweep expired {} hold(s)", expired);
        }
        return expired;
    }

    /**
     * Expires one hold if it is still HELD and due, returning its units to AVAILABLE.
     * The guarded UPDATE makes this safe to call many times: units are released exactly once.
     */
    public boolean expireHold(Long holdId) {
        for (int attempt = 1; attempt <= maxRetries; attempt++) {
            try {
                Boolean done = tx.execute(status -> {
                    Instant now = clock.now();
                    int rows = holds.expireIfDue(holdId, HoldStatus.HELD, HoldStatus.EXPIRED, now);
                    if (rows == 0) {
                        return false;
                    }
                    ReservationHold hold = holds.findById(holdId).orElseThrow();
                    inventory.restoreHeld(hold);
                    ledger.record(LedgerEventType.HOLD_EXPIRED, hold.getId(), hold.getSlotId(), hold.getQuantity(),
                            "expiresAt=" + hold.getExpiresAt());
                    return true;
                });
                if (Boolean.TRUE.equals(done)) {
                    queue.cancel(holdId);
                }
                return Boolean.TRUE.equals(done);
            } catch (RuntimeException e) {
                if (!InventoryService.isRetryable(e) || attempt == maxRetries) {
                    throw e;
                }
                sleepQuietly(ThreadLocalRandom.current().nextInt(1, 5 * attempt + 2));
            }
        }
        return false;
    }

    private static void sleepQuietly(long ms) {
        try {
            Thread.sleep(ms);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }
}
