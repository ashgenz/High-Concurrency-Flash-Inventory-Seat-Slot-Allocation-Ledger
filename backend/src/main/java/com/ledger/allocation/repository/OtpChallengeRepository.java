package com.ledger.allocation.repository;

import com.ledger.allocation.domain.entity.OtpChallenge;
import com.ledger.allocation.domain.enums.OtpStatus;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;

public interface OtpChallengeRepository extends JpaRepository<OtpChallenge, Long> {

    /** How many OTPs this user requested since the given time (send rate limit). */
    long countByUserIdAndCreatedAtAfter(String userId, Instant since);

    List<OtpChallenge> findByHoldIdAndStatus(Long holdId, OtpStatus status);

    /** Single use: VERIFIED -> CONSUMED only once, even if two payments race. Returns rows changed. */
    @Transactional
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("""
           update OtpChallenge o
              set o.status = :consumed, o.consumedAt = :now
            where o.id = :id and o.status = :verified and o.holdId = :holdId
           """)
    int consumeIfVerified(@Param("id") Long id,
                          @Param("holdId") Long holdId,
                          @Param("verified") OtpStatus verified,
                          @Param("consumed") OtpStatus consumed,
                          @Param("now") Instant now);
}
