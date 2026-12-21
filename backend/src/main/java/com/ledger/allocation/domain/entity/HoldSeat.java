package com.ledger.allocation.domain.entity;

import jakarta.persistence.*;

/** Link between a hold and the seats it covers. */
@Entity
@Table(name = "hold_seats")
public class HoldSeat {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @Column(nullable = false)
    private Long holdId;
    @Column(nullable = false)
    private Long seatId;

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public Long getHoldId() { return holdId; }
    public void setHoldId(Long holdId) { this.holdId = holdId; }

    public Long getSeatId() { return seatId; }
    public void setSeatId(Long seatId) { this.seatId = seatId; }
}
