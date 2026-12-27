// Seat map: screen at the top, Silver (front) -> Gold (middle) -> Recliner (back), aisle in the middle.
// Owner: Aliza.
import React from 'react';
import { MAX_SEATS, SEATS } from './cinemaLayout';
import { getTierColorStyle } from './cinemaColorCoding';

// grey = available · amber = on hold (others) · red = taken · indigo = selected / held by me
const SEAT_STATE = {
  free: 'border-slate-500/40 bg-slate-600/60 text-slate-300 hover:bg-slate-500',
  selected: 'border-indigo-300 bg-indigo-500 text-white ring-2 ring-indigo-400/50',
  mine: 'border-indigo-300 bg-indigo-500 text-white ring-2 ring-indigo-400/50 cursor-default',
  'mine-sold': 'border-rose-500 bg-rose-600 text-white cursor-default',
  held: 'border-amber-300 bg-amber-400 text-slate-950 ring-2 ring-amber-300/60 cursor-not-allowed',
  sold: 'border-rose-500 bg-rose-600 text-white cursor-not-allowed',
};

const SECTION_TIER_MAP = {
  RCL: 'vip',
  GLD: 'premium',
  SLV: 'standard',
};

export default function SeatGrid({ sections, stateOf, selectedCount, activeSectionId, onToggle }) {
  return (
    <div>
      <div className="mb-1 flex items-center justify-between gap-2">
        <h2 className="text-[15px] font-bold text-slate-100">Select your seats</h2>
        <span className="text-[11px] text-slate-400">
          {selectedCount} / {MAX_SEATS} seats selected · max {MAX_SEATS} per booking
        </span>
      </div>

      {/* Screen */}
      <div className="mx-auto mb-5 mt-2 w-4/5 text-center">
        <div className="h-6 rounded-t-[100%] border-t-4 border-indigo-300/70 shadow-[0_-10px_30px_rgba(129,140,248,.35)]" />
        <div className="-mt-3 text-[10px] font-semibold uppercase tracking-[6px] text-slate-400">Screen this way</div>
      </div>

      <div className="overflow-x-auto pb-1">
        <div className="mx-auto w-max min-w-full">
          {sections.map((section) => {
            const dimmed = activeSectionId && section.id !== activeSectionId;
            const wide = section.id === 'RCL';
            const tierStyle = getTierColorStyle(SECTION_TIER_MAP[section.id] || 'standard');
            return (
              <div key={section.id} className={`mb-4 transition ${dimmed ? 'opacity-50' : ''}`}>
                <div className="mb-2 flex items-center gap-3 text-[11px] font-bold uppercase tracking-[1.5px] text-slate-400">
                  <span className={tierStyle.accentText}>
                    {section.name} · {section.position}
                  </span>
                  <span className="h-px flex-1 bg-slate-700/70" />
                  <span className="text-indigo-300">₹{section.price}</span>
                </div>
                {section.rows.map((row) => {
                  const rowSeats = SEATS.filter((s) => s.row === row);
                  const half = Math.ceil(rowSeats.length / 2);
                  return (
                    <div key={row} className="mb-1.5 flex items-center justify-center gap-1">
                      <span className="w-4 text-right text-[11px] text-slate-500">{row}</span>
                      {rowSeats.map((seat, i) => {
                        const st = stateOf(seat.id);
                        return (
                          <React.Fragment key={seat.id}>
                            {i === half && <span className="w-4 sm:w-5" aria-hidden="true" />}
                            <button
                              type="button"
                              title={`${seat.id} · ${section.name} · ₹${section.price}`}
                              aria-label={`Seat ${seat.id}, ${st}`}
                              onClick={() => onToggle(seat.id)}
                              className={`h-7 shrink-0 rounded-md border text-[10px] font-semibold transition ${
                                wide ? 'w-10' : 'w-8'
                              } ${SEAT_STATE[st] || SEAT_STATE.free} ${
                                st === 'free' ? tierStyle.borderClass : ''
                              }`}
                            >
                              {seat.id}
                            </button>
                          </React.Fragment>
                        );
                      })}
                      <span className="w-4 text-[11px] text-slate-500">{row}</span>
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
