// Explains the seat colours + live availability note. Owner: Aliza.
import React from 'react';

const ITEMS = [
  { label: 'Available', cls: 'bg-slate-600' },
  { label: 'On hold', cls: 'bg-amber-500' },
  { label: 'Taken', cls: 'bg-rose-600' },
  { label: 'Selected by me', cls: 'bg-indigo-500' },
];

export default function SeatLegend({ connected }) {
  return (
    <div className="border-t border-slate-700/60 pt-3 text-center">
      <ul className="flex flex-wrap justify-center gap-x-5 gap-y-2 text-[11px] text-slate-300" aria-label="Seat colours">
        {ITEMS.map((it) => (
          <li key={it.label} className="flex items-center gap-1.5">
            <span className={`h-3 w-3 rounded-[3px] ${it.cls}`} />
            {it.label}
          </li>
        ))}
      </ul>
      <p className="mt-2 text-[11px] text-emerald-400">
        {connected ? '● Live availability · updates in real time' : '○ Connecting to live availability…'}
      </p>
    </div>
  );
}
