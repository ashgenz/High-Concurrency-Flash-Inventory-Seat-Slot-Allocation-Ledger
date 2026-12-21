package com.ledger.allocation.domain.entity;

import com.ledger.allocation.domain.enums.LedgerEventType;
import jakarta.persistence.*;
import java.time.Instant;

/** Append-only audit log of every inventory movement. */
@Entity
@Table(name = "ledger_entries")
public class LedgerEntry {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    private Long holdId;
    @Column(nullable = false)
    private Long slotId;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 40)
    private LedgerEventType eventType;
    @Column(nullable = false)
    private int quantity;
    @Column(length = 500)
    private String details;
    @Column(nullable = false)
    private Instant createdAt;

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public Long getHoldId() { return holdId; }
    public void setHoldId(Long holdId) { this.holdId = holdId; }

    public Long getSlotId() { return slotId; }
    public void setSlotId(Long slotId) { this.slotId = slotId; }

    public LedgerEventType getEventType() { return eventType; }
    public void setEventType(LedgerEventType eventType) { this.eventType = eventType; }

    public int getQuantity() { return quantity; }
    public void setQuantity(int quantity) { this.quantity = quantity; }

    public String getDetails() { return details; }
    public void setDetails(String details) { this.details = details; }

    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
}
