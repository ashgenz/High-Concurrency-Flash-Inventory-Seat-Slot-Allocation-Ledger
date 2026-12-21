package com.ledger.allocation.repository;

import com.ledger.allocation.domain.entity.InventoryShard;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

/**
 * Shard rows carry @Version: saving a stale shard throws an optimistic-locking exception,
 * which AllocationService catches and retries on another shard.
 */
public interface InventoryShardRepository extends JpaRepository<InventoryShard, Long> {

    List<InventoryShard> findBySlotIdOrderByShardIndexAsc(Long slotId);

    Optional<InventoryShard> findBySlotIdAndShardIndex(Long slotId, int shardIndex);
}
