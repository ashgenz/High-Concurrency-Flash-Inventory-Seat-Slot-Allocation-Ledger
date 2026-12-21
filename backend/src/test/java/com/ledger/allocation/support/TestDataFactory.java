package com.ledger.allocation.support;

import com.ledger.allocation.api.dto.request.CreateHoldRequest;
import com.ledger.allocation.api.dto.request.CreateSlotRequest;
import com.ledger.allocation.api.dto.response.HoldResponse;
import com.ledger.allocation.api.dto.response.SlotResponse;
import com.ledger.allocation.service.AllocationService;
import com.ledger.allocation.service.InventoryService;

import com.ledger.allocation.domain.exception.ApiException;

import java.util.List;
import java.util.UUID;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Function;

/** Creates fresh events and holds so every test works on its own data. */
public class TestDataFactory {

    private final InventoryService inventory;
    private final AllocationService allocation;

    public TestDataFactory(InventoryService inventory, AllocationService allocation) {
        this.inventory = inventory;
        this.allocation = allocation;
    }

    /** Quantity pool (e.g. 5 units in 2 shards), 120 s TTL, 1 active hold per user. */
    public SlotResponse quantitySlot(int capacity, int shards) {
        return inventory.createSlot(new CreateSlotRequest("Test pool " + UUID.randomUUID(), "TEST", "Test venue",
                null, capacity, 120, shards, 4, 1, 100, false, null));
    }

    /** Small seat map: rows A-B, 5 seats each, Rs 250. */
    public SlotResponse seatedSlot() {
        return inventory.createSlot(new CreateSlotRequest("Test hall " + UUID.randomUUID(), "TEST", "Test venue",
                null, 0, 120, null, 5, 1, 0, true,
                List.of(new CreateSlotRequest.SectionSpec("Gold", List.of("A", "B"), 5, 250))));
    }

    public HoldResponse hold(Long slotId, String userId, int quantity) {
        return allocation.createHold(new CreateHoldRequest(slotId, userId, quantity, null), userId);
    }

    public static String newUser() {
        return "user-" + UUID.randomUUID();
    }

    /**
     * Fires one hold per user at the same instant ("starting gun") and collects outcomes.
     * holdCall builds the request for user i.
     */
    public RaceResult race(int users, int threads, Function<String, HoldResponse> holdCall) throws InterruptedException {
        ExecutorService pool = Executors.newFixedThreadPool(threads);
        CountDownLatch startGun = new CountDownLatch(1);
        CountDownLatch finished = new CountDownLatch(users);
        AtomicInteger succeeded = new AtomicInteger();
        AtomicInteger errors = new AtomicInteger();
        ConcurrentLinkedQueue<String> rejectionCodes = new ConcurrentLinkedQueue<>();
        for (int i = 0; i < users; i++) {
            String userId = newUser();
            pool.execute(() -> {
                try {
                    startGun.await();
                    holdCall.apply(userId);
                    succeeded.incrementAndGet();
                } catch (ApiException e) {
                    rejectionCodes.add(e.getCode());
                } catch (Exception e) {
                    errors.incrementAndGet();
                } finally {
                    finished.countDown();
                }
            });
        }
        startGun.countDown();
        boolean done = finished.await(60, TimeUnit.SECONDS);
        pool.shutdownNow();
        if (!done) {
            throw new IllegalStateException("Race did not finish in time");
        }
        return new RaceResult(succeeded.get(), List.copyOf(rejectionCodes), errors.get());
    }

    public record RaceResult(int succeeded, List<String> rejectionCodes, int errors) {
    }
}
