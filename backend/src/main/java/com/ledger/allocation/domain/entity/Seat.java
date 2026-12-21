package com.ledger.allocation.domain.entity;

import com.ledger.allocation.domain.enums.SeatStatus;
import jakarta.persistence.*;

/** One seat of a seat map (cinema, concert, flight). @Version protects against double booking. */
@Entity
@Table(name = "seats")
public class Seat {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @Column(nullable = false)
    private Long slotId;
    @Column(nullable = false, length = 20)
    private String seatLabel;
    @Column(nullable = false, length = 50)
    private String section;
    @Column(nullable = false, length = 10)
    private String rowLabel;
    @Column(nullable = false)
    private int seatNumber;
    @Column(nullable = false)
    private int price;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private SeatStatus status;
    private Long holdId;
    @Version
    private Long version;

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public Long getSlotId() { return slotId; }
    public void setSlotId(Long slotId) { this.slotId = slotId; }

    public String getSeatLabel() { return seatLabel; }
    public void setSeatLabel(String seatLabel) { this.seatLabel = seatLabel; }

    public String getSection() { return section; }
    public void setSection(String section) { this.section = section; }

    public String getRowLabel() { return rowLabel; }
    public void setRowLabel(String rowLabel) { this.rowLabel = rowLabel; }

    public int getSeatNumber() { return seatNumber; }
    public void setSeatNumber(int seatNumber) { this.seatNumber = seatNumber; }

    public int getPrice() { return price; }
    public void setPrice(int price) { this.price = price; }

    public SeatStatus getStatus() { return status; }
    public void setStatus(SeatStatus status) { this.status = status; }

    public Long getHoldId() { return holdId; }
    public void setHoldId(Long holdId) { this.holdId = holdId; }

    public Long getVersion() { return version; }
    public void setVersion(Long version) { this.version = version; }
}
