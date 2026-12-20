import React, { useEffect, useState } from 'react';
import {
  createHold,
  confirmHold,
  expireHold,
  fetchPoolState,
  makeIdempotencyKey,
  resetLocalDemoState,
} from '../services/api';

export default function DashboardPage() {
  const [poolId, setPoolId] = useState('coldplay-vip');
  const [snapshot, setSnapshot] = useState(null);
  const [source, setSource] = useState('free-local-sim (persisted)');
  const [burstCount, setBurstCount] = useState(35);
  const [burstQty, setBurstQty] = useState(2);
  const [idempotencyKey, setIdempotencyKey] = useState(() => makeIdempotencyKey('stress'));
  const [logs, setLogs] = useState([]);
  const [busy, setBusy] = useState(false);

  const appendLog = (entry) => {
    setLogs((prev) => [`[${new Date().toLocaleTimeString()}] ${entry}`, ...prev.slice(0, 99)]);
  };

  const refresh = async (targetPool = poolId) => {
    const res = await fetchPoolState(targetPool);
    setSnapshot(res.data);
    setSource(res.source);
  };

  useEffect(() => {
    refresh(poolId);
  }, [poolId]);

  const runStressBurst = async () => {
    setBusy(true);
    let accepted = 0;
    let rejected409 = 0;
    const tasks = Array.from({ length: Number(burstCount) }, (_, idx) =>
      createHold({
        poolId,
        quantity: Number(burstQty),
        idempotencyKey: `${idempotencyKey}-req-${idx}`,
      })
    );
    const results = await Promise.all(tasks);
    for (const r of results) {
      if (r.ok) accepted += 1;
      else if (r.status === 409) rejected409 += 1;
    }
    await refresh(poolId);
    appendLog(
      `Burst (${burstCount} x ${burstQty}): ${accepted} accepted, ${rejected409} rejected (409) [${results[0]?.source || source}]`
    );
    setBusy(false);
  };

  const testIdempotentReplay = async () => {
    setBusy(true);
    const r1 = await createHold({ poolId, quantity: 1, idempotencyKey });
    const r2 = await createHold({ poolId, quantity: 1, idempotencyKey });
    const rConflict = await createHold({ poolId, quantity: 3, idempotencyKey });
    await refresh(poolId);
    appendLog(
      `Idempotency key=${idempotencyKey}: first=${r1.status}, replay=${r2.status} (replayed=${Boolean(r2.data?.replayed)}), payload-change=${rConflict.status}`
    );
    setBusy(false);
  };

  const handleConfirmFirstHeld = async () => {
    const heldItem = snapshot?.holds?.find((h) => h.status === 'HELD');
    if (!heldItem) {
      appendLog('No HELD reservation to confirm.');
      return;
    }
    const res = await confirmHold({ poolId, holdId: heldItem.holdId });
    await refresh(poolId);
    appendLog(`Confirm ${heldItem.holdId}: HTTP ${res.status} (${res.ok ? 'CONFIRMED' : res.error})`);
  };

  const handleExpireFirstHeld = async () => {
    const heldItem = snapshot?.holds?.find((h) => h.status === 'HELD');
    if (!heldItem) {
      appendLog('No HELD reservation to expire.');
      return;
    }
    const res = await expireHold({ poolId, holdId: heldItem.holdId });
    await refresh(poolId);
    appendLog(`Expire ${heldItem.holdId}: HTTP ${res.status} (EXPIRED)`);
  };

  const handleResetPools = async () => {
    resetLocalDemoState();
    await refresh(poolId);
    appendLog('Reset local persisted demo pools to initial state.');
  };

  return (
    <section>
      <div className="page-header">
        <h1>Dashboard — Live Traffic Monitoring &amp; Stress Testing</h1>
        <p>
          Shared across all pages • Mode: <strong>{source}</strong>
        </p>
      </div>

      <div className="grid-4" style={{ marginBottom: 18 }}>
        <div className="card">
          <div className="stat-label">Total Capacity</div>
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
          <h2>Concurrency &amp; Idempotency Controls</h2>
          <div className="field-group">
            <label htmlFor="dash-pool">Pool</label>
            <select id="dash-pool" value={poolId} onChange={(e) => setPoolId(e.target.value)}>
              <option value="coldplay-vip">Coldplay VIP (coldplay-vip)</option>
              <option value="flight-del-bom">Airplane FL-409 (flight-del-bom)</option>
            </select>
          </div>
          <div className="grid-2">
            <div className="field-group">
              <label htmlFor="burst-count">Concurrent Requests</label>
              <input
                id="burst-count"
                type="number"
                min={1}
                max={250}
                value={burstCount}
                onChange={(e) => setBurstCount(e.target.value)}
              />
            </div>
            <div className="field-group">
              <label htmlFor="burst-qty">Qty per Hold</label>
              <input
                id="burst-qty"
                type="number"
                min={1}
                max={10}
                value={burstQty}
                onChange={(e) => setBurstQty(e.target.value)}
              />
            </div>
          </div>
          <div className="field-group">
            <label htmlFor="idem-key">Idempotency-Key</label>
            <input
              id="idem-key"
              type="text"
              value={idempotencyKey}
              onChange={(e) => setIdempotencyKey(e.target.value)}
            />
          </div>
          <div className="row-actions">
            <button className="btn btn-primary" disabled={busy} onClick={runStressBurst}>
              Run Concurrent Hold Burst
            </button>
            <button className="btn" disabled={busy} onClick={testIdempotentReplay}>
              Test Replay &amp; 409 Mismatch
            </button>
            <button className="btn btn-success" disabled={busy} onClick={handleConfirmFirstHeld}>
              Confirm Oldest Hold
            </button>
            <button className="btn btn-warn" disabled={busy} onClick={handleExpireFirstHeld}>
              Expire Oldest Hold
            </button>
            <button className="btn" onClick={() => setIdempotencyKey(makeIdempotencyKey('stress'))}>
              New Key
            </button>
            <button className="btn" onClick={handleResetPools}>
              Reset Local Pools
            </button>
          </div>
        </div>

        <div className="card">
          <h2>Shard State &amp; Telemetry Log</h2>
          <p style={{ marginTop: 0 }}>
            Invariant:{' '}
            {snapshot?.invariantValid ? (
              <span className="pill pill-ok">VALID: total == available + held + sold</span>
            ) : (
              <span className="pill pill-err">CHECK PENDING</span>
            )}
          </p>
          <div className="log-box" style={{ marginBottom: 12 }}>
            {JSON.stringify(snapshot?.shards || [], null, 2)}
          </div>
          <div className="log-box">
            {logs.length ? logs.join('\n') : 'No telemetry events yet.'}
          </div>
        </div>
      </div>
    </section>
  );
}
