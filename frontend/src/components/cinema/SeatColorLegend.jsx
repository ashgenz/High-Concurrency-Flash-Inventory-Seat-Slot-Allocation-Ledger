import { SEAT_STATUS_COLORS, TIER_COLOR_MAP } from './cinemaColorCoding';

export default function SeatColorLegend({ showTiers = true }) {
  const statuses = Object.entries(SEAT_STATUS_COLORS);
  const tiers = Object.entries(TIER_COLOR_MAP);

  return (
    <div className="rounded-xl border border-slate-700/50 bg-[#0f1629] p-3 text-xs text-slate-200">
      <div className="flex flex-wrap items-center gap-3">
        <span className="font-semibold text-slate-300">Seats:</span>
        {statuses.map(([key, cfg]) => (
          <span
            key={key}
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 ${cfg.badgeClass}`}
          >
            <span className={`h-2 w-2 rounded-full ${cfg.swatchClass}`} />
            {cfg.label}
          </span>
        ))}
      </div>

      {showTiers && (
        <div className="mt-2.5 flex flex-wrap items-center gap-3 border-t border-slate-800 pt-2">
          <span className="font-semibold text-slate-300">Tiers:</span>
          {tiers.map(([key, cfg]) => (
            <span key={key} className={`inline-flex items-center gap-1.5 ${cfg.accentText}`}>
              <span className={`h-2 w-2 rounded-full ${cfg.dotClass}`} />
              {cfg.label}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
