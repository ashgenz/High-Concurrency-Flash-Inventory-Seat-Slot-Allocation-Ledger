package com.ledger.allocation.repository;

import com.ledger.allocation.domain.entity.InventorySlot;
import org.springframework.data.jpa.repository.JpaRepository;

public interface InventorySlotRepository extends JpaRepository<InventorySlot, Long> {
}
