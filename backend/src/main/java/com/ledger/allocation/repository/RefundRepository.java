package com.ledger.allocation.repository;

import com.ledger.allocation.domain.entity.Refund;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;

public interface RefundRepository extends JpaRepository<Refund, Long> {
    List<Refund> findByPaymentId(Long paymentId);

    List<Refund> findByBookingIdOrderByIdAsc(Long bookingId);
}
