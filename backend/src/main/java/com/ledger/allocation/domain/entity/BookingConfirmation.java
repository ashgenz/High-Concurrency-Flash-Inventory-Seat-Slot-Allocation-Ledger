package com.ledger.allocation.domain.entity;

import jakarta.persistence.*;
import java.time.Instant;

/** Created once a hold is confirmed. bookingRef is the bookingId shown to the user. */
@Entity
@Table(name = "booking_confirmations")
public class BookingConfirmation {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @Column(nullable = false, unique = true, length = 32)
    private String bookingRef;
    @Column(nullable = false, unique = true)
    private Long holdId;
    @Column(nullable = false, length = 128)
    private String userId;
    @Column(nullable = false)
    private Long slotId;
    private Long paymentId;
    @Column(nullable = false)
    private long amount;
    @Column(nullable = false)
    private long refundedAmount;
    @Column(nullable = false, length = 20)
    private String status;
    @Column(nullable = false)
    private Instant createdAt;

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public String getBookingRef() { return bookingRef; }
    public void setBookingRef(String bookingRef) { this.bookingRef = bookingRef; }

    public Long getHoldId() { return holdId; }
    public void setHoldId(Long holdId) { this.holdId = holdId; }

    public String getUserId() { return userId; }
    public void setUserId(String userId) { this.userId = userId; }

    public Long getSlotId() { return slotId; }
    public void setSlotId(Long slotId) { this.slotId = slotId; }

    public Long getPaymentId() { return paymentId; }
    public void setPaymentId(Long paymentId) { this.paymentId = paymentId; }

    public long getAmount() { return amount; }
    public void setAmount(long amount) { this.amount = amount; }

    public long getRefundedAmount() { return refundedAmount; }
    public void setRefundedAmount(long refundedAmount) { this.refundedAmount = refundedAmount; }

    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }

    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
}
