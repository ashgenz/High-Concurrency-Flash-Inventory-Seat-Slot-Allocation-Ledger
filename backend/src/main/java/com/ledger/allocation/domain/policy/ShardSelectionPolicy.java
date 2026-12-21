package com.ledger.allocation.domain.policy;

import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.List;

/**
 * Picks the order in which shards are tried. Users start on hash(userId) % K, so parallel buyers
 * spread across buckets instead of all fighting over one row; each retry rotates the start.
 */
@Component
public class ShardSelectionPolicy {

    public List<Integer> order(String userId, int shardCount, int attempt) {
        int start = Math.floorMod(userId.hashCode() + attempt, shardCount);
        List<Integer> order = new ArrayList<>(shardCount);
        for (int i = 0; i < shardCount; i++) {
            order.add((start + i) % shardCount);
        }
        return order;
    }
}
