package com.ledger.allocation.domain.entity;

import jakarta.persistence.*;

/** One bucket of a quantity pool. @Version makes concurrent updates fail fast instead of overselling. */
@Entity
@Table(name = "inventory_shards")
public class InventoryShard {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @Column(nullable = false)
    private Long slotId;
    @Column(nullable = false)
    private int shardIndex;
    @Column(nullable = false)
    private int availableCount;
    @Column(nullable = false)
    private int heldCount;
    @Column(nullable = false)
    private int soldCount;
    @Version
    private Long version;

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public Long getSlotId() { return slotId; }
    public void setSlotId(Long slotId) { this.slotId = slotId; }

    public int getShardIndex() { return shardIndex; }
    public void setShardIndex(int shardIndex) { this.shardIndex = shardIndex; }

    public int getAvailableCount() { return availableCount; }
    public void setAvailableCount(int availableCount) { this.availableCount = availableCount; }

    public int getHeldCount() { return heldCount; }
    public void setHeldCount(int heldCount) { this.heldCount = heldCount; }

    public int getSoldCount() { return soldCount; }
    public void setSoldCount(int soldCount) { this.soldCount = soldCount; }

    public Long getVersion() { return version; }
    public void setVersion(Long version) { this.version = version; }
}
