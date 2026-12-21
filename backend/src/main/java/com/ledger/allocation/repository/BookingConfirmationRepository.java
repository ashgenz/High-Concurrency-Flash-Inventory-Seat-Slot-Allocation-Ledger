package com.ledger.allocation.repository;

import com.ledger.allocation.domain.entity.BookingConfirmation;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.Optional;

public interface BookingConfirmationRepository extends JpaRepository<BookingConfirmation, Long> {
    Optional<BookingConfirmation> findByHoldId(Long holdId);

    Optional<BookingConfirmation> findByBookingRef(String bookingRef);
}
