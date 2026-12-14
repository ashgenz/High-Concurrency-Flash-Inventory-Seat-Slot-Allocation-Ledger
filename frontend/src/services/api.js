// Single shared global PS-02 allocation store across all 4 pages:
// - Uses Spring Boot /api endpoints when reachable.
// - Falls back to a shared local store persisted in localStorage so state
//   survives page navigation AND browser refresh without resetting.

const STORAGE_KEY = 'flashledger_global_state_v3';

function makeIdempotencyKey(prefix = 'idem') {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function createInitialPools() {
  return {
    'coldplay-vip': {
      id: 'coldplay-vip',
      label: 'Coldplay World Tour — VIP Standing & Gold Tier',
      totalCapacity: 100,
      available: 100,
      held: 0,
      sold: 0,
      shards: [
        { shardId: 'shard-0', available: 25, held: 0, sold: 0, version: 1 },
        { shardId: 'shard-1', available: 25, held: 0, sold: 0, version: 1 },
        { shardId: 'shard-2', available: 25, held: 0, sold: 0, version: 1 },
        { shardId: 'shard-3', available: 25, held: 0, sold: 0, version: 1 },
      ],
      holds: {},
      ledger: [],
    },
    'flight-del-bom': {
      id: 'flight-del-bom',
      label: 'Flight FL-409 (DEL -> BOM) — Cabin Seat Pool',
      totalCapacity: 48,
      available: 48,
      held: 0,
      sold: 0,
      shards: [
        { shardId: 'shard-0', available: 16, held: 0, sold: 0, version: 1 },
        { shardId: 'shard-1', available: 16, held: 0, sold: 0, version: 1 },
        { shardId: 'shard-2', available: 16, held: 0, sold: 0, version: 1 },
      ],
      holds: {},
      ledger: [],
    },
  };
}

let globalState = {
  pools: createInitialPools(),
  idempotency: {},
};

function loadPersistedState() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.pools && parsed.pools['coldplay-vip'] && parsed.pools['flight-del-bom']) {
      globalState = {
        pools: parsed.pools,
        idempotency: parsed.idempotency || {},
      };
    }
  } catch {
    // Ignore storage read errors
  }
}

function savePersistedState() {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(globalState));
  } catch {
    // Ignore storage write errors
  }
}

loadPersistedState();

function hashPayload(obj) {
  return JSON.stringify(obj);
}

function recomputePoolTotals(pool) {
  let available = 0;
  let held = 0;
  let sold = 0;
  for (const s of pool.shards) {
    available += s.available;
    held += s.held;
    sold += s.sold;
  }
  pool.available = available;
  pool.held = held;
  pool.sold = sold;
}

function expireHoldInternal(pool, hold, latePaymentConflict = false) {
  if (hold.status !== 'HELD') return;
  for (const alloc of hold.allocatedShards) {
    const shard = pool.shards.find((s) => s.shardId === alloc.shardId);
    if (shard) {
      shard.held -= alloc.qty;
      shard.available += alloc.qty;
      shard.version += 1;
    }
  }
  hold.status = 'EXPIRED';
  recomputePoolTotals(pool);

  pool.ledger.unshift({
    id: `led-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    holdId: hold.holdId,
    poolId: pool.id,
    event: latePaymentConflict ? 'LATE_PAYMENT_CONFLICT' : 'EXPIRED',
    quantity: hold.quantity,
    seatIds: hold.seatIds,
    timestamp: new Date().toISOString(),
  });
}

function getPoolSnapshot(poolId) {
  const pool = globalState.pools[poolId];
  if (!pool) return null;
  // Lazy expiry check on read
  for (const h of Object.values(pool.holds)) {
    if (h.status === 'HELD' && Date.now() > h.expiresAt) {
      expireHoldInternal(pool, h, false);
    }
  }
  savePersistedState();
  return {
    id: pool.id,
    label: pool.label,
    totalCapacity: pool.totalCapacity,
    available: pool.available,
    held: pool.held,
    sold: pool.sold,
    invariantValid: pool.totalCapacity === pool.available + pool.held + pool.sold,
    shards: pool.shards.map((s) => ({ ...s })),
    holds: Object.values(pool.holds),
    ledger: [...pool.ledger],
  };
}

function simulateHold({ poolId, quantity, seatIds = [], idempotencyKey, ttlMs = 120000 }) {
  const key = idempotencyKey || makeIdempotencyKey('hold');
  const payloadSig = hashPayload({ poolId, quantity, seatIds });

  if (Object.prototype.hasOwnProperty.call(globalState.idempotency, key)) {
    const prev = globalState.idempotency[key];
    if (prev.payloadSig !== payloadSig) {
      return {
        ok: false,
        status: 409,
        error: 'IDEMPOTENCY_PAYLOAD_MISMATCH',
        message: 'Idempotency-Key reused with a different payload.',
      };
    }
    return {
      ok: true,
      status: 200,
      replayed: true,
      data: prev.response,
    };
  }

  const pool = globalState.pools[poolId];
  if (!pool) {
    return { ok: false, status: 404, error: 'POOL_NOT_FOUND', message: 'Unknown poolId' };
  }

  const qty = seatIds.length > 0 ? seatIds.length : Number(quantity || 1);
  if (qty <= 0 || pool.available < qty) {
    return {
      ok: false,
      status: 409,
      error: 'INSUFFICIENT_CAPACITY',
      message: `Requested ${qty}, available ${pool.available}.`,
    };
  }

  let remaining = qty;
  const allocatedShards = [];
  for (const shard of pool.shards) {
    if (remaining <= 0) break;
    if (shard.available > 0) {
      const take = Math.min(shard.available, remaining);
      shard.available -= take;
      shard.held += take;
      shard.version += 1;
      remaining -= take;
      allocatedShards.push({ shardId: shard.shardId, qty: take });
    }
  }

  recomputePoolTotals(pool);

  const holdId = `hold-${Math.random().toString(36).slice(2, 9)}`;
  const jitterMs = Math.floor(Math.random() * 1500);
  const expiresAt = Date.now() + ttlMs + jitterMs;

  const holdRecord = {
    holdId,
    poolId,
    quantity: qty,
    seatIds,
    allocatedShards,
    status: 'HELD',
    expiresAt,
    createdAt: Date.now(),
  };

  pool.holds[holdId] = holdRecord;
  pool.ledger.unshift({
    id: `led-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    holdId,
    poolId,
    event: 'HELD',
    quantity: qty,
    seatIds,
    timestamp: new Date().toISOString(),
  });

  const responsePayload = { hold: holdRecord, poolSnapshot: getPoolSnapshot(poolId) };
  globalState.idempotency[key] = { payloadSig, response: responsePayload };
  savePersistedState();

  return { ok: true, status: 201, replayed: false, data: responsePayload };
}

function simulateConfirm({ poolId, holdId }) {
  const pool = globalState.pools[poolId];
  const hold = pool?.holds?.[holdId];
  if (!pool || !hold) {
    return { ok: false, status: 404, error: 'HOLD_NOT_FOUND', message: 'Hold not found' };
  }

  if (Date.now() > hold.expiresAt && hold.status === 'HELD') {
    expireHoldInternal(pool, hold, true);
    savePersistedState();
    return {
      ok: false,
      status: 409,
      error: 'LATE_PAYMENT_CONFLICT',
      message: 'Hold had already expired before confirmation arrived.',
    };
  }

  if (hold.status !== 'HELD') {
    return {
      ok: false,
      status: 409,
      error: 'INVALID_HOLD_STATE',
      message: `Cannot confirm hold in state ${hold.status}.`,
    };
  }

  for (const alloc of hold.allocatedShards) {
    const shard = pool.shards.find((s) => s.shardId === alloc.shardId);
    if (shard) {
      shard.held -= alloc.qty;
      shard.sold += alloc.qty;
      shard.version += 1;
    }
  }

  hold.status = 'CONFIRMED';
  recomputePoolTotals(pool);

  pool.ledger.unshift({
    id: `led-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    holdId,
    poolId,
    event: 'CONFIRMED',
    quantity: hold.quantity,
    seatIds: hold.seatIds,
    timestamp: new Date().toISOString(),
  });

  savePersistedState();

  return {
    ok: true,
    status: 200,
    data: { hold, poolSnapshot: getPoolSnapshot(poolId) },
  };
}

function simulateExpireHold({ poolId, holdId }) {
  const pool = globalState.pools[poolId];
  const hold = pool?.holds?.[holdId];
  if (!pool || !hold) {
    return { ok: false, status: 404, error: 'HOLD_NOT_FOUND', message: 'Hold not found' };
  }
  expireHoldInternal(pool, hold, false);
  savePersistedState();
  return {
    ok: true,
    status: 200,
    data: { hold, poolSnapshot: getPoolSnapshot(poolId) },
  };
}

export function resetLocalDemoState() {
  globalState = {
    pools: createInitialPools(),
    idempotency: {},
  };
  savePersistedState();
}

export async function fetchPoolState(poolId) {
  try {
    const res = await fetch(`/api/pools/${encodeURIComponent(poolId)}`);
    if (res.ok) {
      const data = await res.json();
      return { source: 'spring-boot-api', data };
    }
  } catch {
    // Fallback to shared persisted local store
  }
  return { source: 'free-local-sim (persisted)', data: getPoolSnapshot(poolId) };
}

export async function createHold(payload) {
  const headers = {
    'Content-Type': 'application/json',
    'Idempotency-Key': payload.idempotencyKey || makeIdempotencyKey('hold'),
  };
  try {
    const res = await fetch('/api/holds', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
    if (res.status !== 404 && res.status !== 502 && res.status !== 503) {
      const body = await res.json().catch(() => ({}));
      return res.ok
        ? { ok: true, status: res.status, source: 'spring-boot-api', data: body }
        : { ok: false, status: res.status, source: 'spring-boot-api', ...body };
    }
  } catch {
    // Fallback
  }
  const sim = simulateHold(payload);
  return { ...sim, source: 'free-local-sim (persisted)' };
}

export async function confirmHold(payload) {
  try {
    const res = await fetch('/api/holds/confirm', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.status !== 404 && res.status !== 502 && res.status !== 503) {
      const body = await res.json().catch(() => ({}));
      return res.ok
        ? { ok: true, status: res.status, source: 'spring-boot-api', data: body }
        : { ok: false, status: res.status, source: 'spring-boot-api', ...body };
    }
  } catch {
    // Fallback
  }
  const sim = simulateConfirm(payload);
  return { ...sim, source: 'free-local-sim (persisted)' };
}

export async function expireHold(payload) {
  try {
    const res = await fetch('/api/holds/expire', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.status !== 404 && res.status !== 502 && res.status !== 503) {
      const body = await res.json().catch(() => ({}));
      return res.ok
        ? { ok: true, status: res.status, source: 'spring-boot-api', data: body }
        : { ok: false, status: res.status, source: 'spring-boot-api', ...body };
    }
  } catch {
    // Fallback
  }
  const sim = simulateExpireHold(payload);
  return { ...sim, source: 'free-local-sim (persisted)' };
}

export { makeIdempotencyKey };
