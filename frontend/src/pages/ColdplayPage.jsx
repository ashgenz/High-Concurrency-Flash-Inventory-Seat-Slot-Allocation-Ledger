import React, { useEffect, useState } from 'react';
import { confirmHold, createHold, expireHold, fetchPoolState, makeIdempotencyKey } from '../services/api';

const POOL_ID = 'coldplay-vip';

export default function ColdplayPage() {
  const [snapshot, setSnapshot] = useState(null);
  const [quantity, setQuantity] = useState(2);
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

  const handlePlaceHold = async () => {
    const res = await createHold({
      poolId: POOL_ID,
      quantity: Number(quantity),
      idempotencyKey: makeIdempotencyKey('coldplay'),
    });
    if (res.ok) {
      setActiveHold(res.data.hold);
      setSnapshot(res.data.poolSnapshot);
      setStatusMsg(`Hold ${res.data.hold.holdId} placed for ${quantity} ticket(s).`);
    } else {
      setStatusMsg(`Hold rejected (${res.status}): ${res.message}`);
    }
  };

  const handleConfirmPayment = async () => {
    if (!activeHold) return;
    const res = await confirmHold({ poolId: POOL_ID, holdId: activeHold.holdId });
    if (res.ok) {
      setActiveHold(res.data.hold);
      setSnapshot(res.data.poolSnapshot);
      setStatusMsg(`Hold ${activeHold.holdId} confirmed.`);
    } else {
      setStatusMsg(`Confirm failed (${res.status} - ${res.error}): ${res.message}`);
    }
  };

  const handleSimulateExpiry = async () => {
    if (!activeHold) return;
    const res = await expireHold({ poolId: POOL_ID, holdId: activeHold.holdId });
    if (res.ok) {
      setActiveHold(res.data.hold);
      setSnapshot(res.data.poolSnapshot);
      setStatusMsg(`Hold ${activeHold.holdId} expired; stock returned to pool.`);
    }
  };

  return (
    <section>
      <div className="page-header">
        <h1>Coldplay Tickets — High-Demand Event Drop</h1>
        <p>Test temporary ticket holds, payment confirmation, expiry release, and append-only ledgering.</p>
      </div>

      <div className="grid-4" style={{ marginBottom: 18 }}>
        <div className="card">
          <div className="stat-label">Total VIP Pool</div>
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
          <h2>Reserve Concert Tickets</h2>
          <div className="field-group">
            <label htmlFor="coldplay-qty">Quantity (1–6)</label>
            <input
              id="coldplay-qty"
              type="number"
              min={1}
              max={6}
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
            />
          </div>
          <div className="row-actions">
            <button className="btn btn-primary" onClick={handlePlaceHold}>
              Place Temporary Hold
            </button>
            <button
              className="btn btn-success"
              disabled={!activeHold || activeHold.status !== 'HELD'}
              onClick={handleConfirmPayment}
            >
              Confirm Payment
            </button>
            <button
              className="btn btn-warn"
              disabled={!activeHold || activeHold.status !== 'HELD'}
              onClick={handleSimulateExpiry}
            >
              Force Expire Hold
            </button>
          </div>
          {statusMsg && <div className="log-box" style={{ marginTop: 14 }}>{statusMsg}</div>}
        </div>

        <div className="card">
          <h2>Active Hold &amp; Append-Only Ledger</h2>
          <div className="log-box" style={{ marginBottom: 12 }}>
            {activeHold ? JSON.stringify(activeHold, null, 2) : 'No active hold selected.'}
          </div>
          <div className="log-box">
            {JSON.stringify((snapshot?.ledger || []).slice(0, 8), null, 2)}
          </div>
        </div>
      </div>
    </section>
  );
}
