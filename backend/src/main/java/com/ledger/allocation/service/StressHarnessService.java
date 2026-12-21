package com.ledger.allocation.service;

import com.ledger.allocation.api.dto.request.CreateHoldRequest;
import com.ledger.allocation.api.dto.request.CreateSlotRequest;
import com.ledger.allocation.api.dto.request.StressTestRequest;
import com.ledger.allocation.api.dto.response.BalanceResponse;
import com.ledger.allocation.api.dto.response.HoldResponse;
import com.ledger.allocation.api.dto.response.StressTestReportResponse;
import com.ledger.allocation.api.dto.response.StressTestReportResponse.TimelineEvent;
import com.ledger.allocation.domain.exception.ApiException;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Concurrency harness for the dashboard: N users fire holds at the same instant (CountDownLatch
 * "starting gun") at a small pool, then we report successes, conflicts, retries and the balance.
 */
@Service
public class StressHarnessService {

    private final InventoryService inventory;
    private final AllocationService allocation;
    private final ThreadPoolTaskExecutor executor;

    public StressHarnessService(InventoryService inventory, AllocationService allocation,
                                @Qualifier("stressExecutor") ThreadPoolTaskExecutor executor) {
        this.inventory = inventory;
        this.allocation = allocation;
        this.executor = executor;
    }

    public StressTestReportResponse run(StressTestRequest request) throws InterruptedException {
        int users = request.users() != null ? request.users() : 100;
        int capacity = request.capacity() != null ? request.capacity() : 5;
        int shardCount = request.shards() != null ? request.shards() : 2;

        Long slotId = request.slotId() != null ? request.slotId()
                : inventory.createSlot(new CreateSlotRequest("Stress test · last " + capacity + " units",
                "STRESS_TEST", "Load lab", null, capacity, 120, shardCount, 1, 1, 0, false, null)).id();

        String runId = UUID.randomUUID().toString().substring(0, 6);
        CountDownLatch startGun = new CountDownLatch(1);
        CountDownLatch finished = new CountDownLatch(users);
        ConcurrentLinkedQueue<TimelineEvent> timeline = new ConcurrentLinkedQueue<>();
        AtomicInteger succeeded = new AtomicInteger();
        AtomicInteger rejected = new AtomicInteger();
        AtomicInteger errors = new AtomicInteger();
        AtomicInteger retries = new AtomicInteger();
        long[] startNanos = new long[1];

        for (int i = 0; i < users; i++) {
            String userId = "stress-" + runId + "-" + i;
            executor.execute(() -> {
                try {
                    startGun.await();
                    HoldResponse hold = allocation.createHold(new CreateHoldRequest(slotId, userId, 1, null), userId);
                    succeeded.incrementAndGet();
                    retries.addAndGet(hold.attempts() - 1);
                    timeline.add(new TimelineEvent(elapsedMs(startNanos[0]), userId, "HELD", hold.attempts(),
                            "holdId=" + hold.holdId() + ", shard=" + hold.shardIndex()));
                } catch (ApiException e) {
                    rejected.incrementAndGet();
                    timeline.add(new TimelineEvent(elapsedMs(startNanos[0]), userId, "REJECTED", 0, e.getCode()));
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                } catch (Exception e) {
                    errors.incrementAndGet();
                    timeline.add(new TimelineEvent(elapsedMs(startNanos[0]), userId, "ERROR", 0, e.getClass().getSimpleName()));
                } finally {
                    finished.countDown();
                }
            });
        }

        startNanos[0] = System.nanoTime();
        startGun.countDown();
        finished.await(60, TimeUnit.SECONDS);
        long durationMs = elapsedMs(startNanos[0]);

        BalanceResponse balance = inventory.balance(slotId);
        boolean oversold = !balance.balanced() || balance.available() < 0
                || balance.held() + balance.sold() > balance.total();

        List<TimelineEvent> ordered = new ArrayList<>(timeline);
        ordered.sort(Comparator.comparingLong(TimelineEvent::atMs));
        if (ordered.size() > 300) {
            ordered = ordered.subList(0, 300);
        }
        return new StressTestReportResponse(slotId, users, succeeded.get(), rejected.get(), errors.get(),
                retries.get(), durationMs, oversold, balance, ordered);
    }

    private static long elapsedMs(long startNanos) {
        return startNanos == 0 ? 0 : (System.nanoTime() - startNanos) / 1_000_000;
    }
}
