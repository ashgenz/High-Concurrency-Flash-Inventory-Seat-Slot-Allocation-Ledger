import { Check } from 'lucide-react';
import { UI, inr } from './cinemaLayout';

export default function TicketTypeSelector({
  types = [],
  selectedIds,
  selected,
  onToggle,
  onChange,
  disabled = false,
}) {
  const isMulti = Array.isArray(selectedIds);
  const activeIds = isMulti ? selectedIds : selected ? [selected] : [];
  const sorted = [...types].sort((a, b) => (b.price || 0) - (a.price || 0));

  const handleSelect = (id) => {
    if (disabled) return;
    if (onToggle) onToggle(id);
    else if (onChange) onChange(id);
  };

  return (
    <div className={UI?.PANEL || 'rounded-xl border border-slate-700/50 bg-[#0f1629] p-4'}>
      <div className="mb-3 flex items-center justify-between">
        <h3 className={UI?.TITLE || 'text-sm font-semibold text-slate-100'}>
          Choose ticket type
        </h3>
        {isMulti && (
          <span className="text-[11px] text-indigo-300">
            {activeIds.length} selected
          </span>
        )}
      </div>

      <div className="space-y-2">
        {sorted.map((tier) => {
          const isSelected = activeIds.includes(tier.id);
          return (
            <button
              key={tier.id}
              type="button"
              disabled={disabled}
              aria-pressed={isSelected}
              onClick={() => handleSelect(tier.id)}
              className={`flex w-full items-center gap-3 rounded-lg border p-3 text-left transition ${
                disabled
                  ? 'cursor-not-allowed border-slate-700/40 bg-slate-900/40 opacity-50'
                  : isSelected
                    ? 'border-indigo-500 bg-indigo-500/15'
                    : 'border-slate-700/50 bg-slate-900/50 hover:border-slate-600'
              }`}
            >
              <span
                className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                  isSelected
                    ? 'border-indigo-400 bg-indigo-500 text-white'
                    : 'border-slate-500 bg-transparent'
                }`}
              >
                {isSelected && <Check className="h-3 w-3" />}
              </span>

              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-slate-100">{tier.name}</p>
                {tier.perk && (
                  <p className="truncate text-xs text-slate-400">{tier.perk}</p>
                )}
              </div>

              <span className="shrink-0 text-sm font-semibold text-slate-100">
                {typeof inr === 'function' ? inr(tier.price) : `₹${tier.price}`}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
