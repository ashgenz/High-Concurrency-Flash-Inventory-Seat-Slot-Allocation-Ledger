package com.ledger.allocation.domain.entity;

import jakarta.persistence.*;
import java.time.Instant;

/** An event / item batch: capacity, hold TTL and per-user quota rules. */
@Entity
@Table(name = "inventory_slots")
public class InventorySlot {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @Column(nullable = false, length = 200)
    private String title;
    @Column(nullable = false, length = 50)
    private String category;
    @Column(length = 200)
    private String venue;
    private Instant startsAt;
    @Column(nullable = false)
    private int totalCapacity;
    @Column(nullable = false)
    private int holdTtlSeconds;
    @Column(nullable = false)
    private int maxUnitsPerUser;
    @Column(nullable = false)
    private int maxActiveHoldsPerUser;
    @Column(nullable = false)
    private int unitPrice;
    @Column(nullable = false)
    private boolean seated;
    @Column(nullable = false)
    private int shardCount;
    @Column(nullable = false)
    private Instant createdAt;

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public String getTitle() { return title; }
    public void setTitle(String title) { this.title = title; }

    public String getCategory() { return category; }
    public void setCategory(String category) { this.category = category; }

    public String getVenue() { return venue; }
    public void setVenue(String venue) { this.venue = venue; }

    public Instant getStartsAt() { return startsAt; }
    public void setStartsAt(Instant startsAt) { this.startsAt = startsAt; }

    public int getTotalCapacity() { return totalCapacity; }
    public void setTotalCapacity(int totalCapacity) { this.totalCapacity = totalCapacity; }

    public int getHoldTtlSeconds() { return holdTtlSeconds; }
    public void setHoldTtlSeconds(int holdTtlSeconds) { this.holdTtlSeconds = holdTtlSeconds; }

    public int getMaxUnitsPerUser() { return maxUnitsPerUser; }
    public void setMaxUnitsPerUser(int maxUnitsPerUser) { this.maxUnitsPerUser = maxUnitsPerUser; }

    public int getMaxActiveHoldsPerUser() { return maxActiveHoldsPerUser; }
    public void setMaxActiveHoldsPerUser(int maxActiveHoldsPerUser) { this.maxActiveHoldsPerUser = maxActiveHoldsPerUser; }

    public int getUnitPrice() { return unitPrice; }
    public void setUnitPrice(int unitPrice) { this.unitPrice = unitPrice; }

    public boolean isSeated() { return seated; }
    public void setSeated(boolean seated) { this.seated = seated; }

    public int getShardCount() { return shardCount; }
    public void setShardCount(int shardCount) { this.shardCount = shardCount; }

    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
}
