package com.ledger.allocation.repository;

import com.ledger.allocation.domain.entity.ReservationHold;
import com.ledger.allocation.domain.enums.HoldStatus;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;

public interface ReservationHoldRepository extends JpaRepository<ReservationHold, Long> {

    long countByUserIdAndSlotIdAndStatusAndExpiresAtAfter(String userId, Long slotId, HoldStatus status, Instant now);

    List<ReservationHold> findByStatusAndExpiresAtLessThanEqual(HoldStatus status, Instant now);

    List<ReservationHold> findByStatus(HoldStatus status);

    List<ReservationHold> findByUserIdAndStatusOrderByIdDesc(String userId, HoldStatus status);

    /**
     * Lazy-expiry confirmation: succeeds only if the hold is still HELD and not yet expired,
     * checked atomically inside the UPDATE itself. Returns 1 if confirmed, 0 otherwise.
     */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("""
           update ReservationHold h
              set h.status = :confirmed, h.updatedAt = :now
            where h.id = :id and h.status = :held and h.expiresAt > :now
           """)
    int confirmIfActive(@Param("id") Long id,
                        @Param("held") HoldStatus held,
                        @Param("confirmed") HoldStatus confirmed,
                        @Param("now") Instant now);

    /** Expire only if still HELD and due. Guarantees a hold is released exactly once. */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("""
           update ReservationHold h
              set h.status = :expired, h.updatedAt = :now
            where h.id = :id and h.status = :held and h.expiresAt <= :now
           """)
    int expireIfDue(@Param("id") Long id,
                    @Param("held") HoldStatus held,
                    @Param("expired") HoldStatus expired,
                    @Param("now") Instant now);

    /** Ghost hold: moves expiresAt once, only while the hold is active. Returns rows changed. */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("""
           update ReservationHold h
              set h.expiresAt = :newExpiresAt, h.retried = true, h.updatedAt = :now
            where h.id = :id and h.status = :held and h.retried = false and h.expiresAt > :now
           """)
    int extendOnce(@Param("id") Long id,
                   @Param("held") HoldStatus held,
                   @Param("newExpiresAt") Instant newExpiresAt,
                   @Param("now") Instant now);

    /** Generic guarded transition (e.g. HELD -> RELEASED). Returns rows changed. */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("""
           update ReservationHold h
              set h.status = :to, h.updatedAt = :now
            where h.id = :id and h.status = :from
           """)
    int transition(@Param("id") Long id,
                   @Param("from") HoldStatus from,
                   @Param("to") HoldStatus to,
                   @Param("now") Instant now);
}
