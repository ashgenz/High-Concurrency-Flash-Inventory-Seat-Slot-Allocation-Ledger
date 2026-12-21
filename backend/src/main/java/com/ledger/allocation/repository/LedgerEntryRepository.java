package com.ledger.allocation.repository;

import com.ledger.allocation.domain.entity.LedgerEntry;
import org.springframework.data.jpa.repository.JpaRepository;
import com.ledger.allocation.domain.enums.LedgerEventType;
import java.util.List;

public interface LedgerEntryRepository extends JpaRepository<LedgerEntry, Long> {
    List<LedgerEntry> findTop100BySlotIdOrderByIdDesc(Long slotId);

    List<LedgerEntry> findByHoldIdOrderByIdAsc(Long holdId);

    long countByHoldIdAndEventType(Long holdId, LedgerEventType eventType);
}
