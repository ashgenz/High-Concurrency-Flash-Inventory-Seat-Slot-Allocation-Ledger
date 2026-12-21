package com.ledger.allocation.domain.entity;

import com.ledger.allocation.domain.enums.HoldStatus;
import jakarta.persistence.*;
import java.time.Instant;

/** A temporary reservation: HELD until confirmed, released or expired. */
@Entity
@Table(name = "reservation_holds")
public class ReservationHold {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @Column(nullable = false)
    private Long slotId;
    @Column(nullable = false, length = 128)
    private String userId;
    private Integer shardIndex;
    @Column(nullable = false)
    private int quantity;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private HoldStatus status;
    @Column(nullable = false)
    private Instant expiresAt;
    @Column(nullable = false)
    private boolean retried;
    @Column(nullable = false)
    private Instant createdAt;
    @Column(nullable = false)
    private Instant updatedAt;

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public Long getSlotId() { return slotId; }
    public void setSlotId(Long slotId) { this.slotId = slotId; }

    public String getUserId() { return userId; }
    public void setUserId(String userId) { this.userId = userId; }

    public Integer getShardIndex() { return shardIndex; }
    public void setShardIndex(Integer shardIndex) { this.shardIndex = shardIndex; }

    public int getQuantity() { return quantity; }
    public void setQuantity(int quantity) { this.quantity = quantity; }

    public HoldStatus getStatus() { return status; }
    public void setStatus(HoldStatus status) { this.status = status; }

    public Instant getExpiresAt() { return expiresAt; }
    public void setExpiresAt(Instant expiresAt) { this.expiresAt = expiresAt; }

    public boolean isRetried() { return retried; }
    public void setRetried(boolean retried) { this.retried = retried; }

    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }

    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }
}
