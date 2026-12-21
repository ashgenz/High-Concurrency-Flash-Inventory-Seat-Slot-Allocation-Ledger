package com.ledger.allocation.repository;

import com.ledger.allocation.domain.entity.Seat;
import com.ledger.allocation.domain.enums.SeatStatus;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;

public interface SeatRepository extends JpaRepository<Seat, Long> {

    List<Seat> findBySlotIdOrderByIdAsc(Long slotId);

    List<Seat> findBySlotIdAndSeatLabelIn(Long slotId, Collection<String> seatLabels);

    List<Seat> findByHoldId(Long holdId);

    long countBySlotIdAndStatus(Long slotId, SeatStatus status);

    long countBySlotId(Long slotId);
}
