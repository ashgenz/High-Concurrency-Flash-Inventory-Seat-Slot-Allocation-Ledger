export const SEAT_STATUS_COLORS = {
  AVAILABLE: {
    label: 'Available',
    badgeClass: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
    swatchClass: 'bg-emerald-400',
  },
  SELECTED: {
    label: 'Selected',
    badgeClass: 'border-indigo-400 bg-indigo-500/25 text-indigo-200',
    swatchClass: 'bg-indigo-400',
  },
  HELD: {
    label: 'Held (Timer)',
    badgeClass: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
    swatchClass: 'bg-amber-400',
  },
  BOOKED: {
    label: 'Booked',
    badgeClass: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
    swatchClass: 'bg-rose-400',
  },
};

export const TIER_COLOR_MAP = {
  vip: {
    label: 'VIP',
    borderClass: 'border-amber-400/60',
    accentText: 'text-amber-300',
    dotClass: 'bg-amber-400',
  },
  premium: {
    label: 'Premium',
    borderClass: 'border-purple-400/60',
    accentText: 'text-purple-300',
    dotClass: 'bg-purple-400',
  },
  standard: {
    label: 'Standard',
    borderClass: 'border-sky-400/60',
    accentText: 'text-sky-300',
    dotClass: 'bg-sky-400',
  },
};

export function getSeatColorStyle(status = 'AVAILABLE') {
  const key = String(status).toUpperCase();
  return SEAT_STATUS_COLORS[key] || SEAT_STATUS_COLORS.AVAILABLE;
}

export function getTierColorStyle(tierId = 'standard') {
  const key = String(tierId).toLowerCase();
  return TIER_COLOR_MAP[key] || TIER_COLOR_MAP.standard;
}
