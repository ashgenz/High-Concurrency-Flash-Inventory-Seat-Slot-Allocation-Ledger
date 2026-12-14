import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchPoolState } from '../services/api';

export default function HomePage() {
  const [coldplay, setColdplay] = useState(null);
  const [flight, setFlight] = useState(null);

  useEffect(() => {
    Promise.all([fetchPoolState('coldplay-vip'), fetchPoolState('flight-del-bom')]).then(
      ([cRes, fRes]) => {
        setColdplay(cRes.data);
        setFlight(fRes.data);
      }
    );
  }, []);

  return (
    <section>
      <div className="page-header">
        <h1>FlashLedger — High-Concurrency Flash-Inventory &amp; Seat Allocation</h1>
        <p>
          Single shared state across all pages with localStorage persistence so navigation and reloads do not
          wipe your active test state.
        </p>
      </div>

      <div className="grid-2" style={{ marginBottom: 18 }}>
        <div className="card">
          <h2>Live Shared Pools Snapshot</h2>
          <p style={{ marginTop: 0 }}>
            <strong>Coldplay VIP:</strong> Available <code>{coldplay?.available ?? '—'}</code> • Held{' '}
            <code>{coldplay?.held ?? '—'}</code> • Sold <code>{coldplay?.sold ?? '—'}</code> /{' '}
            <code>{coldplay?.totalCapacity ?? '—'}</code>
          </p>
          <p>
            <strong>Airplane FL-409:</strong> Available <code>{flight?.available ?? '—'}</code> • Held{' '}
            <code>{flight?.held ?? '—'}</code> • Sold <code>{flight?.sold ?? '—'}</code> /{' '}
            <code>{flight?.totalCapacity ?? '—'}</code>
          </p>
          <div className="row-actions">
            <Link className="btn btn-primary" to="/dashboard">
              Open Dashboard
            </Link>
            <Link className="btn" to="/coldplay">
              Coldplay Tickets
            </Link>
            <Link className="btn" to="/airplane">
              Airplane Tickets
            </Link>
          </div>
        </div>

        <div className="card">
          <h2>Core Consistency &amp; Billion-Scale Rules</h2>
          <ul>
            <li>
              <strong>Sharded Pools + Multi-Shard Fallback:</strong> Distributes holds across shards and falls
              back to sibling shards instead of stranding inventory.
            </li>
            <li>
              <strong>Idempotency Replay &amp; 409 Guard:</strong> Replays identical keys and rejects mutated
              payloads with HTTP <code>409</code>.
            </li>
            <li>
              <strong>Jittered Expiry &amp; Late Payment Guard:</strong> Prevents expiry stampedes and rejects
              late confirmations with <code>LATE_PAYMENT_CONFLICT</code>.
            </li>
            <li>
              <strong>Invariant:</strong> <code>total_capacity == available + held + sold</code> (each{' '}
              <code>&gt;= 0</code>).
            </li>
          </ul>
        </div>
      </div>
    </section>
  );
}
