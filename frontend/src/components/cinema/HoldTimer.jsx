// Circular hold countdown: 2-minute hold, then a 20-second "ghost hold" grace with one retry.
// Owner: Aliza.
import React from 'react';
import { GRACE_SECONDS, HOLD_SECONDS, UI, mmss } from './cinemaLayout';

const R = 30;
const CIRC = 2 * Math.PI * R;

export default function HoldTimer({ phase, secondsLeft, retried, busy, onRetry }) {
  if (phase !== 'HELD' && phase !== 'GRACE') return null;
  const grace = phase === 'GRACE';
  const totalSeconds = grace ? GRACE_SECONDS : retried ? GRACE_SECONDS : HOLD_SECONDS;
  const progress = Math.min(1, Math.max(0, secondsLeft / totalSeconds));
  const ringColor = grace || secondsLeft <= 20 ? '#f59e0b' : '#818cf8';

  return (
    <div className={`${UI.PANEL} ${grace ? 'border-amber-500/60' : 'border-indigo-500/40'}`} role="timer" aria-live="polite">
      <div className="flex items-center gap-4">
        <div className="relative h-[76px] w-[76px] shrink-0">
          <svg viewBox="0 0 76 76" className="h-full w-full -rotate-90">
            <circle cx="38" cy="38" r={R} fill="none" stroke="#1e293b" strokeWidth="6" />
            <circle
              cx="38"
              cy="38"
              r={R}
              fill="none"
              stroke={ringColor}
              strokeWidth="6"
              strokeLinecap="round"
              strokeDasharray={CIRC}
              strokeDashoffset={CIRC * (1 - progress)}
              style={{ transition: 'stroke-dashoffset .5s linear' }}
            />
          </svg>
          <span className="absolute inset-0 grid place-items-center font-mono text-[14px] font-bold text-slate-100">
            {mmss(secondsLeft)}
          </span>
        </div>
        <div className="min-w-0">
          <div className="text-[14px] font-bold text-slate-100">{grace ? 'Ghost hold: last chance' : 'Seats held for you'}</div>
          <p className="mt-0.5 text-[12px] leading-snug text-slate-400">
            {grace
              ? `Timer ended. Seats are kept ${GRACE_SECONDS}s more: pay now${retried ? '' : ' or retry once'}.`
              : 'Complete payment before the timer ends. Unpaid chairs are auto-released.'}
          </p>
          <span
            className={`mt-2 inline-block rounded-md border px-2 py-0.5 text-[10px] font-bold ${
              grace ? 'border-amber-500/60 bg-amber-500/15 text-amber-300' : 'border-amber-500/40 bg-amber-500/10 text-amber-300'
            }`}
          >
            {grace ? `GRACE · ${GRACE_SECONDS}s ghost hold` : `HELD · ${HOLD_SECONDS / 60} min hold`}
          </span>
        </div>
      </div>
      {grace && !retried && (
        <button type="button" className={`${UI.BTN} ${UI.BTN_WARN} mt-3`} disabled={busy} onClick={onRetry}>
          Retry (+{GRACE_SECONDS}s)
        </button>
      )}
    </div>
  );
}
