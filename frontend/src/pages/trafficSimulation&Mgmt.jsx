import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { api, newIdempotencyKey } from '../services/api';

const INITIAL_POOLS = {
  coldplay: {
    id: 'coldplay',
    slotId: Number(import.meta.env.VITE_COLDPLAY_SLOT_ID || 1),
    label: 'Coldplay VIP Drop',
    route: '/drops/coldplay-vip',
    total: 100,
    available: 79,
    held: 0,
    sold: 21,
    paymentStuck: 0,
    shards: [
      { shardId: 'shard-0', range: '0-24', available: 20, held: 0, sold: 5, version: 49 },
      { shardId: 'shard-1', range: '25-49', available: 21, held: 0, sold: 4, version: 43 },
      { shardId: 'shard-2', range: '50-74', available: 19, held: 0, sold: 6, version: 47 },
      { shardId: 'shard-3', range: '75-99', available: 19, held: 0, sold: 6, version: 51 },
    ],
  },
  cinema: {
    id: 'cinema',
    slotId: Number(import.meta.env.VITE_CINEMA_SLOT_ID || 2),
    label: 'Cinema IMAX Slot',
    route: '/slots/cinema-imax',
    total: 120,
    available: 92,
    held: 8,
    sold: 18,
    paymentStuck: 2,
    shards: [
      { shardId: 'shard-0', range: '0-29', available: 24, held: 2, sold: 4, version: 22 },
      { shardId: 'shard-1', range: '30-59', available: 23, held: 2, sold: 5, version: 19 },
      { shardId: 'shard-2', range: '60-89', available: 22, held: 2, sold: 5, version: 24 },
      { shardId: 'shard-3', range: '90-119', available: 23, held: 2, sold: 4, version: 21 },
    ],
  },
};

const INITIAL_COMPONENTS = [
  { id: 'frontend', name: 'Frontend / Edge', layer: 'client', rps: 140, latencyMs: 28, queueDepth: 4, errorRate: 0.1, saturation: 22, bottleneckThreshold: 75 },
  { id: 'gateway', name: 'API Gateway / Rate Limit', layer: 'edge', rps: 138, latencyMs: 14, queueDepth: 6, errorRate: 0.2, saturation: 26, bottleneckThreshold: 75 },
  { id: 'redis', name: 'Redis Burst & Idempotency', layer: 'cache', rps: 420, latencyMs: 3, queueDepth: 2, errorRate: 0.0, saturation: 24, bottleneckThreshold: 80 },
  { id: 'hold-svc', name: 'Hold Allocation Service', layer: 'backend', rps: 95, latencyMs: 64, queueDepth: 11, errorRate: 0.4, saturation: 34, bottleneckThreshold: 75 },
  { id: 'ledger-svc', name: 'Ledger & Shard Service', layer: 'backend', rps: 92, latencyMs: 78, queueDepth: 14, errorRate: 0.3, saturation: 38, bottleneckThreshold: 75 },
  { id: 'sweeper', name: 'TTL Expiry Sweeper', layer: 'worker', rps: 24, latencyMs: 42, queueDepth: 3, errorRate: 0.0, saturation: 19, bottleneckThreshold: 80 },
  { id: 'payment-gw', name: 'Payment Gateway', layer: 'external', rps: 48, latencyMs: 310, queueDepth: 5, errorRate: 1.1, saturation: 41, bottleneckThreshold: 70 },
  { id: 'postgres', name: 'PostgreSQL Sharded Primary', layer: 'db', rps: 110, latencyMs: 52, queueDepth: 8, errorRate: 0.2, saturation: 35, bottleneckThreshold: 75 },
];

const DEFAULT_LOGS = [
  { id: 'def-warn-1', level: 'WARN', source: 'cinema-imax', message: '2 seats stuck in payment callback window' },
  { id: 'def-warn-2', level: 'WARN', source: 'payment-gw', message: 'Latency baseline above 300ms target' },
  { id: 'def-err-1', level: 'ERROR', source: 'ledger-svc', message: 'Simulated lock contention threshold sample (non-blocking)' },
];

const STATUS_STYLES = {
  GOOD: {
    badge: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
    dot: 'bg-emerald-400',
    box: 'border-emerald-500/35 bg-emerald-950/20',
  },
  WARNING: {
    badge: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
    dot: 'bg-amber-400',
    box: 'border-amber-500/40 bg-amber-950/20',
  },
  BAD: {
    badge: 'bg-rose-500/15 text-rose-300 border-rose-500/40',
    dot: 'bg-rose-400',
    box: 'border-rose-500/45 bg-rose-950/25',
  },
};

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function formatLatency(ms) {
  return ms >= 1000 ? `${(ms / 1000).toFixed(2)}s` : `${Math.round(ms)}ms`;
}

function computePoolInvariantValid(pool) {
  const sum = pool.available + pool.held + pool.sold + pool.paymentStuck;
  return sum === pool.total && pool.available >= 0 && pool.held >= 0 && pool.sold >= 0 && pool.paymentStuck >= 0;
}

export default function TrafficSimulationMgmt() {
  const [pools, setPools] = useState(INITIAL_POOLS);
  const [components, setComponents] = useState(INITIAL_COMPONENTS);

  const [targetPage, setTargetPage] = useState('coldplay');
  const [totalUsers, setTotalUsers] = useState(600);
  const [concurrentUsers, setConcurrentUsers] = useState(120);
  const [rampSeconds, setRampSeconds] = useState(12);
  const [holdQty, setHoldQty] = useState(1);
  const [retryRatePct, setRetryRatePct] = useState(25);
  const [paymentDelayMs, setPaymentDelayMs] = useState(450);
  const [botSpikePct, setBotSpikePct] = useState(15);
  const [redisBypass, setRedisBypass] = useState(false);
  const [simMode, setSimMode] = useState('flash-burst');
  const [ledgerBalance, setLedgerBalance] = useState(null);

  const [isRunning, setIsRunning] = useState(false);
  const [simProgress, setSimProgress] = useState({ sent: 0, target: 0, ok201: 0, replay200: 0, conflict409: 0, stuckPay: 0 });
  const [telemetry, setTelemetry] = useState([]);

  const timerRef = useRef(null);
  const stateRef = useRef({ pools, components, remainingUsers: 0, targetUsers: 0 });
  stateRef.current.pools = pools;
  stateRef.current.components = components;

  const pushLog = useCallback((type, target, message) => {
    const ts = new Date().toLocaleTimeString([], { hour12: true, hour: '2-digit', minute: '2-digit', second: '2-digit' });
    setTelemetry((prev) => [{ id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, ts, type, target, message }, ...prev].slice(0, 80));
  }, []);

  const syncFromBackend = useCallback(async (activeKey = targetPage) => {
    for (const [key, cfg] of Object.entries(INITIAL_POOLS)) {
      try {
        const [slot, shards] = await Promise.all([
          api.getSlot(cfg.slotId),
          api.getShards(cfg.slotId).catch(() => []),
        ]);
        if (!slot) continue;
        setPools((prev) => {
          const cur = prev[key];
          const mappedShards = Array.isArray(shards) && shards.length
            ? shards.map((s, idx) => ({
                shardId: `shard-${s.shardIndex ?? idx}`,
                range: cur.shards[idx]?.range || 'slot',
                available: s.available ?? 0,
                held: s.reserved ?? 0,
                sold: s.sold ?? 0,
                version: s.version ?? 0,
              }))
            : cur.shards;
          const total = slot.totalCapacity ?? cur.total;
          const available = slot.availableCount ?? cur.available;
          const held = slot.reservedCount ?? cur.held;
          const sold = slot.soldCount ?? cur.sold;
          const paymentStuck = Math.max(0, total - (available + held + sold));
          return {
            ...prev,
            [key]: { ...cur, label: slot.title || cur.label, total, available, held, sold, paymentStuck, shards: mappedShards },
          };
        });
      } catch {
        // Keep local baseline when slot IDs are not seeded yet
      }
    }

    const activeSlotId = INITIAL_POOLS[activeKey]?.slotId;
    if (activeSlotId) {
      api.getLedgerBalance(activeSlotId).then(setLedgerBalance).catch(() => {});
    }
  }, [targetPage]);

  useEffect(() => {
    syncFromBackend(targetPage);
    const poll = setInterval(() => syncFromBackend(targetPage), 6000);
    return () => clearInterval(poll);
  }, [syncFromBackend, targetPage]);

  const health = useMemo(() => {
    const warnings = [...DEFAULT_LOGS.filter((l) => l.level === 'WARN')];
    const problems = [...DEFAULT_LOGS.filter((l) => l.level === 'ERROR')];

    const allPools = Object.values(pools);
    const totalSeats = allPools.reduce((acc, p) => acc + p.total, 0);
    const totalHeld = allPools.reduce((acc, p) => acc + p.held, 0);
    const totalStuck = allPools.reduce((acc, p) => acc + p.paymentStuck, 0);
    const holdLoadCount = totalHeld + totalStuck;

    const holdRatio = totalSeats ? holdLoadCount / totalSeats : 0;
    const stuckRatio = totalSeats ? totalStuck / totalSeats : 0;

    const hottestComp = [...components].sort((a, b) => b.saturation - a.saturation)[0];
    const maxLatencyComp = [...components].sort((a, b) => b.latencyMs - a.latencyMs)[0];
    const highErrComps = components.filter((c) => c.errorRate >= 3.5);
    const badSatComps = components.filter((c) => c.saturation >= 90);
    const warnSatComps = components.filter((c) => c.saturation >= c.bottleneckThreshold && c.saturation < 90);

    const invariantBroken = allPools.some((p) => !computePoolInvariantValid(p));
    const zeroAvailPools = allPools.filter((p) => p.available === 0);

    if (invariantBroken) problems.push({ id: 'inv', level: 'ERROR', source: 'ledger', message: 'Inventory conservation invariant violated' });
    if (badSatComps.length > 0) problems.push({ id: 'sat', level: 'ERROR', source: 'cluster', message: `Bottleneck hit: ${badSatComps.map((c) => c.name).join(', ')} (>=90% sat)` });
    if (highErrComps.length > 0) problems.push({ id: 'err', level: 'ERROR', source: 'errors', message: `Elevated errors: ${highErrComps.map((c) => `${c.name} ${c.errorRate.toFixed(1)}%`).join(', ')}` });
    if (stuckRatio >= 0.18) problems.push({ id: 'stuck', level: 'ERROR', source: 'payments', message: `Critical payment-stuck count (${totalStuck} seats)` });
    if (zeroAvailPools.length === allPools.length) problems.push({ id: 'soldout', level: 'ERROR', source: 'pools', message: 'All ticket pools exhausted (0 available)' });

    if (warnSatComps.length > 0) warnings.push({ id: 'wsat', level: 'WARN', source: 'cluster', message: `Near bottleneck: ${warnSatComps.map((c) => c.name).join(', ')}` });
    if (holdRatio >= 0.15) warnings.push({ id: 'hold', level: 'WARN', source: 'holds', message: `High hold congestion (${holdLoadCount} held/stuck)` });
    if (stuckRatio >= 0.06 && stuckRatio < 0.18) warnings.push({ id: 'wstuck', level: 'WARN', source: 'payments', message: `Payment stuck buildup (${totalStuck} seats)` });
    if (maxLatencyComp.latencyMs >= 900) warnings.push({ id: 'lat', level: 'WARN', source: 'latency', message: `Latency spike on ${maxLatencyComp.name} (${formatLatency(maxLatencyComp.latencyMs)})` });
    if (zeroAvailPools.length > 0 && zeroAvailPools.length < allPools.length) warnings.push({ id: 'part', level: 'WARN', source: 'pools', message: `${zeroAvailPools.map((p) => p.label).join(', ')} sold out` });

    const severity = problems.length > 0 ? 'BAD' : warnings.length > 0 ? 'WARNING' : 'GOOD';

    return { severity, warnings, problems, holdLoadCount, totalStuck, hottestComp, maxLatencyComp };
  }, [pools, components]);

  useEffect(() => {
    const idleTimer = setInterval(() => {
      if (isRunning) return;
      setComponents((prev) =>
        prev.map((c) => {
          const base = INITIAL_COMPONENTS.find((x) => x.id === c.id);
          return {
            ...c,
            rps: Math.round(c.rps + (base.rps - c.rps) * 0.25),
            latencyMs: Math.round(c.latencyMs + (base.latencyMs - c.latencyMs) * 0.25),
            queueDepth: Math.max(0, Math.round(c.queueDepth * 0.7)),
            errorRate: Number(Math.max(base.errorRate, c.errorRate * 0.75).toFixed(2)),
            saturation: Math.round(c.saturation + (base.saturation - c.saturation) * 0.22),
          };
        })
      );
    }, 1500);
    return () => clearInterval(idleTimer);
  }, [isRunning]);

  const stopSimulation = useCallback((reason = 'Stopped') => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setIsRunning(false);
    pushLog('INFO', targetPage, `Simulation ${reason}`);
    syncFromBackend(targetPage);
  }, [pushLog, targetPage, syncFromBackend]);

  const startSimulation = useCallback(async () => {
    if (timerRef.current) clearInterval(timerRef.current);

    const activePool = stateRef.current.pools[targetPage] || INITIAL_POOLS[targetPage];
    const waveCount = Math.max(1, Math.round(rampSeconds * 2));
    const usersPerTick = Math.max(1, Math.ceil(totalUsers / waveCount));

    stateRef.current.remainingUsers = totalUsers;
    stateRef.current.targetUsers = totalUsers;

    setIsRunning(true);
    setSimProgress({ sent: 0, target: totalUsers, ok201: 0, replay200: 0, conflict409: 0, stuckPay: 0 });
    pushLog(
      'START',
      targetPage,
      `Bombarding ${activePool.label} (slotId=${activePool.slotId}) with ${totalUsers} users (${concurrentUsers} concurrency, mode=${simMode}, redisBypass=${redisBypass})`
    );

    try {
      const report = await api.runStressBurst({
        slotId: activePool.slotId,
        users: Math.min(totalUsers, 200),
        concurrency: Math.min(concurrentUsers, 64),
        quantity: holdQty,
        duplicateRatePct: retryRatePct,
        idempotencyPrefix: newIdempotencyKey('stress'),
      });
      if (report) {
        setSimProgress((p) => ({
          ...p,
          ok201: report.created ?? p.ok201,
          replay200: report.idempotentReplays ?? p.replay200,
          conflict409: report.conflicts ?? p.conflict409,
        }));
        pushLog(
          'API',
          targetPage,
          `Stress burst: created=${report.created ?? 0}, replays=${report.idempotentReplays ?? 0}, conflicts=${report.conflicts ?? 0}`
        );
      }
    } catch (err) {
      pushLog('WARN', targetPage, `Stress API fallback to local telemetry: ${err.message}`);
    }

    timerRef.current = setInterval(() => {
      const rem = stateRef.current.remainingUsers;
      if (rem <= 0) {
        stopSimulation('completed');
        return;
      }

      const batchUsers = Math.min(rem, usersPerTick + Math.round(concurrentUsers * 0.15));
      stateRef.current.remainingUsers = rem - batchUsers;

      const loadFactor = clamp((concurrentUsers / 140) * (1 + botSpikePct / 100) * (redisBypass ? 1.55 : 1), 0.35, 3.2);
      const modeLatencyMult = simMode === 'payment-stall' ? 1.85 : simMode === 'retry-storm' ? 1.35 : 1.0;

      let tick201 = 0;
      let tick200 = 0;
      let tick409 = 0;
      let tickStuck = 0;

      setPools((prev) => {
        const current = prev[targetPage];
        const nextShards = current.shards.map((s) => ({ ...s }));
        let avail = current.available;
        let held = current.held;
        let sold = current.sold;
        let stuck = current.paymentStuck;

        const attempts = Math.min(batchUsers, 36);
        for (let i = 0; i < attempts; i++) {
          const isRetry = Math.random() * 100 < retryRatePct;
          if (isRetry) {
            if (Math.random() < 0.72) tick200 += 1;
            else tick409 += 1;
            continue;
          }

          const shardIdx = i % nextShards.length;
          const shard = nextShards[shardIdx];
          const take = Math.min(holdQty, shard.available);

          if (take > 0) {
            shard.available -= take;
            shard.held += take;
            shard.version += 1;
            avail -= take;
            held += take;
            tick201 += 1;

            const stallProb = simMode === 'payment-stall' ? 0.32 : clamp(paymentDelayMs / 4000, 0.04, 0.25);
            const roll = Math.random();
            if (roll < stallProb) {
              shard.held -= take;
              held -= take;
              shard.version += 1;
              stuck += take;
              tickStuck += 1;
            } else if (roll < stallProb + 0.55) {
              shard.held -= take;
              shard.sold += take;
              shard.version += 1;
              held -= take;
              sold += take;
            }
          } else {
            tick409 += 1;
          }
        }

        if (held > 0 && Math.random() < 0.45) {
          const release = Math.min(held, Math.max(1, Math.floor(held * 0.25)));
          held -= release;
          avail += release;
          nextShards[0].held = Math.max(0, nextShards[0].held - release);
          nextShards[0].available += release;
          nextShards[0].version += 1;
        }

        return {
          ...prev,
          [targetPage]: { ...current, available: avail, held, sold, paymentStuck: stuck, shards: nextShards },
        };
      });

      setComponents((prev) =>
        prev.map((c) => {
          const jitter = 0.85 + Math.random() * 0.35;
          let compMult = loadFactor;
          if (c.id === 'redis') compMult = redisBypass ? 0.15 : loadFactor * 1.3;
          if (c.id === 'postgres') compMult = redisBypass ? loadFactor * 1.65 : loadFactor * 1.05;
          if (c.id === 'payment-gw') compMult = loadFactor * (simMode === 'payment-stall' ? 2.1 : 1.15);

          const nextSat = Math.round(clamp(20 + compMult * 34 * jitter, 8, 99));
          const nextRps = Math.round(c.rps * 0.4 + (batchUsers * 2 * compMult * jitter) * 0.6);
          const nextLatency = Math.round(
            clamp(
              (c.id === 'payment-gw' ? paymentDelayMs * 0.75 : c.latencyMs) *
                (0.65 + (nextSat / 100) * 1.35 * modeLatencyMult) *
                jitter,
              2,
              4800
            )
          );
          const nextQueue = Math.round(clamp((nextSat / 100) * 48 * jitter, 0, 120));
          const nextErr = Number(
            clamp(
              (nextSat > 85 ? (nextSat - 82) * 0.45 : 0.1) + (c.id === 'payment-gw' && simMode === 'payment-stall' ? 3.2 : 0),
              0,
              24.5
            ).toFixed(2)
          );

          return { ...c, rps: nextRps, latencyMs: nextLatency, queueDepth: nextQueue, errorRate: nextErr, saturation: nextSat };
        })
      );

      setSimProgress((p) => ({
        sent: Math.min(stateRef.current.targetUsers, p.sent + batchUsers),
        target: stateRef.current.targetUsers,
        ok201: p.ok201 + tick201,
        replay200: p.replay200 + tick200,
        conflict409: p.conflict409 + tick409,
        stuckPay: p.stuckPay + tickStuck,
      }));

      pushLog(
        tick409 > tick201 ? 'WARN' : 'BURST',
        targetPage,
        `batch=${batchUsers} users | 201=${tick201}, 200_replay=${tick200}, 409=${tick409}, pay_stuck=${tickStuck}`
      );
    }, 500);
  }, [botSpikePct, concurrentUsers, holdQty, paymentDelayMs, pushLog, rampSeconds, redisBypass, retryRatePct, simMode, stopSimulation, targetPage, totalUsers]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  const releaseStuckPayments = async (poolKey) => {
    const pool = pools[poolKey];
    if (!pool) return;
    try {
      const holds = await api.activeHolds(false);
      const matching = (Array.isArray(holds) ? holds : []).filter(
        (h) => Number(h.slotId) === Number(pool.slotId) && h.status === 'HELD'
      );
      await Promise.all(matching.map((h) => api.releaseHold(h.holdId).catch(() => null)));
      await syncFromBackend(poolKey);
    } catch {
      // Fallback to local state release
    }

    setPools((prev) => {
      const p = prev[poolKey];
      if (!p || p.paymentStuck === 0) return prev;
      const recovered = p.paymentStuck;
      const nextShards = p.shards.map((s) => ({ ...s }));
      nextShards[0].available += recovered;
      nextShards[0].version += 1;
      return {
        ...prev,
        [poolKey]: { ...p, available: p.available + recovered, paymentStuck: 0, shards: nextShards },
      };
    });
    pushLog('RECOVER', poolKey, 'Released stuck payments / holds');
  };

  const resetAll = async () => {
    if (timerRef.current) clearInterval(timerRef.current);
    setIsRunning(false);
    setPools(INITIAL_POOLS);
    setComponents(INITIAL_COMPONENTS);
    setSimProgress({ sent: 0, target: 0, ok201: 0, replay200: 0, conflict409: 0, stuckPay: 0 });
    await syncFromBackend(targetPage);
    pushLog('RESET', 'system', 'Synced pools with backend and reset telemetry baselines');
  };

  const statusStyle = STATUS_STYLES[health.severity];

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-3 sm:p-5 md:p-6 space-y-5 overflow-x-hidden">
      <section className="space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-lg sm:text-2xl font-bold tracking-tight">
            Traffic Simulation &amp; Bottleneck Management
          </h1>
          {ledgerBalance && (
            <span className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1 text-xs font-mono text-cyan-300">
              Ledger: {ledgerBalance.balanced ? 'BALANCED' : 'CHECK'} • Net ₹{ledgerBalance.netAmount ?? 0}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className={`rounded-2xl border p-4 space-y-3 ${statusStyle.box}`}>
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className={`inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold border ${statusStyle.badge}`}>
                <span className={`h-2.5 w-2.5 rounded-full ${statusStyle.dot} ${isRunning ? 'animate-ping' : ''}`} />
                SYSTEM STATUS: {health.severity}
              </span>
              <span className="text-[11px] font-mono text-slate-400">
                {health.problems.length} err • {health.warnings.length} warn
              </span>
            </div>

            <div className="max-h-44 overflow-y-auto space-y-1.5 pr-1 font-mono text-xs">
              {health.problems.map((item) => (
                <div key={item.id} className="rounded-lg border border-rose-500/45 bg-rose-950/55 px-2.5 py-1.5 text-rose-200 flex items-start gap-2">
                  <span className="shrink-0 font-bold text-rose-300">[ERR]</span>
                  <span className="text-rose-300/80 shrink-0">{item.source}:</span>
                  <span className="break-words">{item.message}</span>
                </div>
              ))}
              {health.warnings.map((item) => (
                <div key={item.id} className="rounded-lg border border-amber-500/45 bg-amber-950/50 px-2.5 py-1.5 text-amber-200 flex items-start gap-2">
                  <span className="shrink-0 font-bold text-amber-300">[WARN]</span>
                  <span className="text-amber-300/80 shrink-0">{item.source}:</span>
                  <span className="break-words">{item.message}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 grid grid-cols-3 gap-2.5 sm:gap-3 text-center content-center">
            <div className="rounded-xl bg-slate-950/80 border border-slate-800 px-2 sm:px-3 py-3">
              <div className="text-[10px] sm:text-[11px] text-slate-400">Hold Load</div>
              <div className="text-xl sm:text-2xl font-bold text-amber-300">{health.holdLoadCount}</div>
            </div>
            <div className="rounded-xl bg-slate-950/80 border border-slate-800 px-2 sm:px-3 py-3">
              <div className="text-[10px] sm:text-[11px] text-slate-400">Payment Stuck</div>
              <div className="text-xl sm:text-2xl font-bold text-rose-300">{health.totalStuck}</div>
            </div>
            <div className="rounded-xl bg-slate-950/80 border border-slate-800 px-2 sm:px-3 py-3">
              <div className="text-[10px] sm:text-[11px] text-slate-400">Peak Latency</div>
              <div className="text-xl sm:text-2xl font-bold text-cyan-300">{formatLatency(health.maxLatencyComp.latencyMs)}</div>
            </div>
          </div>
        </div>
      </section>

      <section className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {Object.values(pools).map((pool) => {
          const valid = computePoolInvariantValid(pool);
          const holdShare = Math.round(((pool.held + pool.paymentStuck) / pool.total) * 100);
          return (
            <div key={pool.id} className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 sm:p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-base sm:text-lg font-semibold">{pool.label}</h2>
                    <span className="text-xs font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-300 break-all">
                      {pool.route}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Slot #{pool.slotId} • Invariant: {valid ? 'VALID' : 'INVALID'} • Hold+Stuck Share: {holdShare}%
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => releaseStuckPayments(pool.id)}
                  disabled={pool.paymentStuck === 0}
                  className="text-xs px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 cursor-pointer shrink-0"
                >
                  Release Stuck ({pool.paymentStuck})
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div className="rounded-xl bg-slate-950/70 border border-emerald-500/20 p-2.5 sm:p-3">
                  <div className="text-[11px] text-emerald-300/80">Available</div>
                  <div className="text-xl sm:text-2xl font-bold text-emerald-300">{pool.available}</div>
                </div>
                <div className="rounded-xl bg-slate-950/70 border border-amber-500/20 p-2.5 sm:p-3">
                  <div className="text-[11px] text-amber-300/80">In Hold</div>
                  <div className="text-xl sm:text-2xl font-bold text-amber-300">{pool.held}</div>
                </div>
                <div className="rounded-xl bg-slate-950/70 border border-rose-500/20 p-2.5 sm:p-3">
                  <div className="text-[11px] text-rose-300/80">Payment Stuck</div>
                  <div className="text-xl sm:text-2xl font-bold text-rose-300">{pool.paymentStuck}</div>
                </div>
                <div className="rounded-xl bg-slate-950/70 border border-sky-500/20 p-2.5 sm:p-3">
                  <div className="text-[11px] text-sky-300/80">Sold / Paid</div>
                  <div className="text-xl sm:text-2xl font-bold text-sky-300">{pool.sold}</div>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {pool.shards.map((shard) => (
                  <div key={shard.shardId} className="rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 text-xs font-mono">
                    <div className="flex justify-between text-slate-300">
                      <span>{shard.shardId}</span>
                      <span className="text-slate-500">v{shard.version}</span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1">
                      A:{shard.available} H:{shard.held} S:{shard.sold}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </section>

      <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h2 className="text-base sm:text-lg font-semibold">Component Bottlenecks, Traffic &amp; Latency</h2>
            <p className="text-xs text-slate-400">
              Frontend, gateway, Redis, microservices, payment gateway, and sharded database telemetry
            </p>
          </div>
          <div className="text-xs text-slate-400 font-mono">
            Hottest: <span className="text-amber-300">{health.hottestComp.name} ({health.hottestComp.saturation}%)</span>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5 md:hidden">
          {components.map((c) => {
            const isBad = c.saturation >= 90 || c.errorRate >= 3.5;
            const isWarn = !isBad && (c.saturation >= c.bottleneckThreshold || c.latencyMs >= 900);
            return (
              <div key={c.id} className="rounded-xl bg-slate-950/80 border border-slate-800 p-3 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-100">{c.name}</span>
                  <span className="font-mono text-slate-400">{c.layer}</span>
                </div>
                <div className="grid grid-cols-4 gap-1.5 font-mono text-[11px]">
                  <div><span className="text-slate-500 block">RPS</span>{c.rps}</div>
                  <div><span className="text-slate-500 block">Lat</span>{formatLatency(c.latencyMs)}</div>
                  <div><span className="text-slate-500 block">Q</span>{c.queueDepth}</div>
                  <div><span className="text-slate-500 block">Err</span>{c.errorRate.toFixed(1)}%</div>
                </div>
                <div className="flex items-center gap-2">
                  <div className="flex-1 h-2 rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full ${isBad ? 'bg-rose-500' : isWarn ? 'bg-amber-400' : 'bg-emerald-400'}`}
                      style={{ width: `${c.saturation}%` }}
                    />
                  </div>
                  <span className="font-mono w-9 text-right">{c.saturation}%</span>
                </div>
              </div>
            );
          })}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-sm border-collapse">
            <thead>
              <tr className="border-b border-slate-800 text-xs uppercase text-slate-400">
                <th className="py-2.5 pr-3">Component</th>
                <th className="py-2.5 px-3">Layer</th>
                <th className="py-2.5 px-3">Traffic (RPS)</th>
                <th className="py-2.5 px-3">Latency</th>
                <th className="py-2.5 px-3">Queue</th>
                <th className="py-2.5 px-3">Error %</th>
                <th className="py-2.5 pl-3">Saturation / Bottleneck</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {components.map((c) => {
                const isBad = c.saturation >= 90 || c.errorRate >= 3.5;
                const isWarn = !isBad && (c.saturation >= c.bottleneckThreshold || c.latencyMs >= 900);
                return (
                  <tr key={c.id} className="hover:bg-slate-800/30">
                    <td className="py-3 pr-3 font-medium text-slate-100">{c.name}</td>
                    <td className="py-3 px-3 text-xs font-mono text-slate-400">{c.layer}</td>
                    <td className="py-3 px-3 font-mono text-cyan-300">{c.rps} req/s</td>
                    <td className={`py-3 px-3 font-mono ${c.latencyMs >= 900 ? 'text-rose-300 font-semibold' : 'text-slate-200'}`}>
                      {formatLatency(c.latencyMs)}
                    </td>
                    <td className="py-3 px-3 font-mono text-slate-300">{c.queueDepth}</td>
                    <td className={`py-3 px-3 font-mono ${c.errorRate >= 3.5 ? 'text-rose-300' : 'text-slate-300'}`}>
                      {c.errorRate.toFixed(1)}%
                    </td>
                    <td className="py-3 pl-3 min-w-[180px]">
                      <div className="flex items-center gap-2">
                        <div className="flex-1 h-2.5 rounded-full bg-slate-800 overflow-hidden">
                          <div
                            className={`h-full transition-all duration-300 ${
                              isBad ? 'bg-rose-500' : isWarn ? 'bg-amber-400' : 'bg-emerald-400'
                            }`}
                            style={{ width: `${c.saturation}%` }}
                          />
                        </div>
                        <span className="text-xs font-mono w-10 text-right">{c.saturation}%</span>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <div className="xl:col-span-2 rounded-2xl border border-slate-800 bg-slate-900/70 p-4 sm:p-5 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base sm:text-lg font-semibold">Traffic Bombardment Simulator</h2>
              <p className="text-xs text-slate-400">
                Calls <code>POST /api/v1/stress/burst</code> and overlays live telemetry
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {!isRunning ? (
                <button
                  type="button"
                  onClick={startSimulation}
                  className="px-4 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white text-sm font-semibold cursor-pointer"
                >
                  Launch Bombardment
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => stopSimulation('aborted by operator')}
                  className="px-4 py-2 rounded-xl bg-rose-500 hover:bg-rose-400 text-white text-sm font-semibold cursor-pointer"
                >
                  Stop Attack
                </button>
              )}
              <button
                type="button"
                onClick={resetAll}
                className="px-3 py-2 rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 text-sm cursor-pointer"
              >
                Reset
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-xs uppercase tracking-wider text-slate-400 font-semibold">
              1. Target Booking Page to Bombard
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setTargetPage('coldplay')}
                className={`p-3.5 rounded-xl border text-left transition cursor-pointer ${
                  targetPage === 'coldplay'
                    ? 'border-indigo-400 bg-indigo-500/15'
                    : 'border-slate-800 bg-slate-950/60 hover:border-slate-700'
                }`}
              >
                <div className="font-semibold text-sm">Coldplay VIP Ticket Page</div>
                <div className="text-xs text-slate-400 font-mono mt-0.5">/drops/coldplay-vip • {pools.coldplay.available} avail</div>
              </button>
              <button
                type="button"
                onClick={() => setTargetPage('cinema')}
                className={`p-3.5 rounded-xl border text-left transition cursor-pointer ${
                  targetPage === 'cinema'
                    ? 'border-indigo-400 bg-indigo-500/15'
                    : 'border-slate-800 bg-slate-950/60 hover:border-slate-700'
                }`}
              >
                <div className="font-semibold text-sm">Cinema IMAX Ticket Page</div>
                <div className="text-xs text-slate-400 font-mono mt-0.5">/slots/cinema-imax • {pools.cinema.available} avail</div>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <label className="space-y-1 text-xs">
              <div className="flex justify-between text-slate-300">
                <span>Total Users</span>
                <span className="font-mono text-indigo-300">{totalUsers}</span>
              </div>
              <input type="range" min={50} max={5000} step={50} value={totalUsers} onChange={(e) => setTotalUsers(Number(e.target.value))} className="w-full accent-indigo-400" />
            </label>

            <label className="space-y-1 text-xs">
              <div className="flex justify-between text-slate-300">
                <span>Concurrent Users</span>
                <span className="font-mono text-indigo-300">{concurrentUsers}</span>
              </div>
              <input type="range" min={10} max={1000} step={10} value={concurrentUsers} onChange={(e) => setConcurrentUsers(Number(e.target.value))} className="w-full accent-indigo-400" />
            </label>

            <label className="space-y-1 text-xs">
              <div className="flex justify-between text-slate-300">
                <span>Ramp Window (sec)</span>
                <span className="font-mono text-indigo-300">{rampSeconds}s</span>
              </div>
              <input type="range" min={2} max={60} step={1} value={rampSeconds} onChange={(e) => setRampSeconds(Number(e.target.value))} className="w-full accent-indigo-400" />
            </label>

            <label className="space-y-1 text-xs">
              <div className="flex justify-between text-slate-300">
                <span>Retry / Double-Tap %</span>
                <span className="font-mono text-amber-300">{retryRatePct}%</span>
              </div>
              <input type="range" min={0} max={80} step={5} value={retryRatePct} onChange={(e) => setRetryRatePct(Number(e.target.value))} className="w-full accent-amber-400" />
            </label>

            <label className="space-y-1 text-xs">
              <div className="flex justify-between text-slate-300">
                <span>Payment Gateway Latency</span>
                <span className="font-mono text-rose-300">{paymentDelayMs}ms</span>
              </div>
              <input type="range" min={100} max={3000} step={50} value={paymentDelayMs} onChange={(e) => setPaymentDelayMs(Number(e.target.value))} className="w-full accent-rose-400" />
            </label>

            <label className="space-y-1 text-xs">
              <div className="flex justify-between text-slate-300">
                <span>Scalper / Bot Spike %</span>
                <span className="font-mono text-cyan-300">{botSpikePct}%</span>
              </div>
              <input type="range" min={0} max={100} step={5} value={botSpikePct} onChange={(e) => setBotSpikePct(Number(e.target.value))} className="w-full accent-cyan-400" />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800 text-xs">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-slate-400">Profile:</span>
              {['flash-burst', 'retry-storm', 'payment-stall'].map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setSimMode(mode)}
                  className={`px-2.5 py-1 rounded-lg font-mono cursor-pointer ${
                    simMode === mode ? 'bg-slate-100 text-slate-950 font-semibold' : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  {mode}
                </button>
              ))}
              <label className="inline-flex items-center gap-1.5 text-slate-300">
                <span>Seats/Hold:</span>
                <select
                  value={holdQty}
                  onChange={(e) => setHoldQty(Number(e.target.value))}
                  className="bg-slate-800 border border-slate-700 rounded px-2 py-1 font-mono"
                >
                  <option value={1}>1</option>
                  <option value={2}>2</option>
                  <option value={4}>4</option>
                </select>
              </label>
            </div>

            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={redisBypass}
                onChange={(e) => setRedisBypass(e.target.checked)}
                className="accent-rose-400"
              />
              <span>Bypass Redis burst cache</span>
            </label>
          </div>

          <div className="rounded-xl bg-slate-950 border border-slate-800 p-3.5 space-y-2">
            <div className="flex flex-col sm:flex-row sm:justify-between gap-1 text-xs font-mono text-slate-300">
              <span>Progress: {simProgress.sent} / {simProgress.target || totalUsers} users</span>
              <span className="break-all">
                201={simProgress.ok201} • 200={simProgress.replay200} • 409={simProgress.conflict409} • stuck={simProgress.stuckPay}
              </span>
            </div>
            <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-indigo-400 transition-all duration-300"
                style={{ width: `${simProgress.target ? Math.min(100, (simProgress.sent / simProgress.target) * 100) : 0}%` }}
              />
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 sm:p-5 flex flex-col">
          <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-300 mb-3">
            Live Bombardment Telemetry
          </h3>
          <div className="flex-1 max-h-[380px] overflow-y-auto space-y-2 font-mono text-xs pr-1">
            {telemetry.length === 0 ? (
              <div className="text-slate-500 py-8 text-center">No simulation events yet.</div>
            ) : (
              telemetry.map((ev) => (
                <div key={ev.id} className="rounded-lg bg-slate-950 border border-slate-800/80 p-2.5">
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>{ev.ts}</span>
                    <span className="text-indigo-300">[{ev.target}] {ev.type}</span>
                  </div>
                  <div className="text-slate-200 mt-1 break-words">{ev.message}</div>
                </div>
              ))
            )}
          </div>
        </div>
      </section>
    </div>
  );
}