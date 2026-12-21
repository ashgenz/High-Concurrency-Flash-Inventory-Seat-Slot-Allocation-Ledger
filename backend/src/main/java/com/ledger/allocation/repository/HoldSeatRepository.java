package com.ledger.allocation.repository;

import com.ledger.allocation.domain.entity.HoldSeat;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;

public interface HoldSeatRepository extends JpaRepository<HoldSeat, Long> {
    List<HoldSeat> findByHoldId(Long holdId);
}
