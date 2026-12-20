import React, { useEffect, useState } from 'react';
import { confirmHold, createHold, expireHold, fetchPoolState, makeIdempotencyKey } from '../services/api';

const POOL_ID = 'flight-del-bom';
const SEAT_MAP = Array.from({ length: 24 }, (_, idx) => {
  const row = Math.floor(idx / 4) + 1;
  const col = ['A', 'B', 'C', 'D'][idx % 4];
  return `${row}${col}`;
});

export default function AirplanePage() {
  const [snapshot, setSnapshot] = useState(null);
  const [selectedSeats, setSelectedSeats] = useState(['1A', '1B']);
  const [activeHold, setActiveHold] = useState(null);
  const [statusMsg, setStatusMsg] = useState('');

  const loadPool = async () => {
    const res = await fetchPoolState(POOL_ID);
    setSnapshot(res.data);
    const latestHeld = (res.data?.holds || []).find((h) => h.status === 'HELD');
    if (latestHeld) setActiveHold(latestHeld);
  };

  useEffect(() => {
    loadPool();
  }, []);

  const heldOrSoldSeats = new Set();
  for (const h of snapshot?.holds || []) {
    if (h.status === 'HELD' || h.status === 'CONFIRMED') {
      for (const s of h.seatIds || []) heldOrSoldSeats.add(s);
    }
  }

  const toggleSeat = (seat) => {
    if (heldOrSoldSeats.has(seat)) return;
    setSelectedSeats((prev) =>
      prev.includes(seat) ? prev.filter((item) => item !== seat) : [...prev, seat]
    );
  };

  const handleHoldSeats = async () => {
    if (selectedSeats.length === 0) {
      setStatusMsg('Select at least one seat.');
      return;
    }
    const res = await createHold({
      poolId: POOL_ID,
      quantity: selectedSeats.length,
      seatIds: selectedSeats,
      idempotencyKey: makeIdempotencyKey('flight'),
    });
    if (res.ok) {
      setActiveHold(res.data.hold);
      setSnapshot(res.data.poolSnapshot);
      setSelectedSeats([]);
      setStatusMsg(`Held seats [${res.data.hold.seatIds.join(', ')}] under ${res.data.hold.holdId}.`);
    } else {
      setStatusMsg(`Seat hold rejected (${res.status}): ${res.message}`);
    }
  };

  const handleConfirmBooking = async () => {
    if (!activeHold) return;
    const res = await confirmHold({ poolId: POOL_ID, holdId: activeHold.holdId });
    if (res.ok) {
      setActiveHold(res.data.hold);
      setSnapshot(res.data.poolSnapshot);
      setStatusMsg(`Confirmed flight booking ${activeHold.holdId}.`);
    } else {
      setStatusMsg(`Confirm failed (${res.status} - ${res.error}): ${res.message}`);
    }
  };

  const handleReleaseHold = async () => {
    if (!activeHold) return;
    const res = await expireHold({ poolId: POOL_ID, holdId: activeHold.holdId });
    if (res.ok) {
      setActiveHold(res.data.hold);
      setSnapshot(res.data.poolSnapshot);
      setStatusMsg(`Released hold ${activeHold.holdId}.`);
    }
  };

  return (
    <section>
      <div className="page-header">
        <h1>Airplane Tickets — Cabin Seat Allocation</h1>
        <p>Select seats on FL-409 (DEL -&gt; BOM), place atomic holds, confirm tickets, or release holds.</p>
      </div>

      <div className="grid-4" style={{ marginBottom: 18 }}>
        <div className="card">
          <div className="stat-label">Cabin Total</div>
          <div className="stat-value">{snapshot?.totalCapacity ?? '—'}</div>
        </div>
        <div className="card">
          <div className="stat-label">Available</div>
          <div className="stat-value" style={{ color: 'var(--accent-2)' }}>
            {snapshot?.available ?? '—'}
          </div>
        </div>
        <div className="card">
          <div className="stat-label">Held</div>
          <div className="stat-value" style={{ color: 'var(--warn)' }}>
            {snapshot?.held ?? '—'}
          </div>
        </div>
        <div className="card">
          <div className="stat-label">Sold</div>
          <div className="stat-value" style={{ color: 'var(--accent)' }}>
            {snapshot?.sold ?? '—'}
          </div>
        </div>
      </div>

      <div className="grid-2">
        <div className="card">
          <h2>Seat Map (Selected: {selectedSeats.join(', ') || 'None'})</h2>
          <div className="seat-grid">
            {SEAT_MAP.map((seat) => {
              const taken = heldOrSoldSeats.has(seat);
              const isSelected = selectedSeats.includes(seat);
              return (
                <button
                  key={seat}
                  type="button"
                  disabled={taken}
                  onClick={() => toggleSeat(seat)}
                  className={`seat-btn ${taken ? 'sold' : isSelected ? 'selected' : ''}`}
                >
                  {seat}
                </button>
              );
            })}
          </div>
          <div className="row-actions">
            <button className="btn btn-primary" onClick={handleHoldSeats}>
              Hold Selected Seats
            </button>
            <button
              className="btn btn-success"
              disabled={!activeHold || activeHold.status !== 'HELD'}
              onClick={handleConfirmBooking}
            >
              Confirm Ticket
            </button>
            <button
              className="btn btn-warn"
              disabled={!activeHold || activeHold.status !== 'HELD'}
              onClick={handleReleaseHold}
            >
              Expire Hold
            </button>
          </div>
          {statusMsg && <div className="log-box" style={{ marginTop: 14 }}>{statusMsg}</div>}
        </div>

        <div className="card">
          <h2>Flight Hold &amp; Ledger State</h2>
          <div className="log-box" style={{ marginBottom: 12 }}>
            {activeHold ? JSON.stringify(activeHold, null, 2) : 'No flight hold selected.'}
          </div>
          <div className="log-box">
            {JSON.stringify((snapshot?.ledger || []).slice(0, 8), null, 2)}
          </div>
        </div>
      </div>
    </section>
  );
}
