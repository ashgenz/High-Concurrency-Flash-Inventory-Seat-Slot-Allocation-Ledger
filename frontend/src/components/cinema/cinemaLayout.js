// Cinema hall configuration + shared helpers and style tokens.
// Owner: Aliza. Isha's components may IMPORT from here (read-only), but only Aliza edits it.

export const EVENT_ID = 'cinema-001'; // Firestore: events/cinema-001/seats/{seatId}
export const POOL_LABEL = 'cinema-hall-1';
export const MAX_SEATS = 5; // max seats per booking
export const HOLD_SECONDS = 120; // 2-minute hold to pay
export const GRACE_SECONDS = 30; // "ghost hold": extra time from the backend when the timer ends

// Sections from the screen backwards: Silver (front), Gold (middle), Recliner (back).
export const SECTIONS = [
  { id: 'SLV', name: 'Silver', position: 'Front', price: 200, rows: ['A', 'B', 'C'], cols: 10, perk: 'Front rows · standard' },
  { id: 'GLD', name: 'Gold', position: 'Middle', price: 350, rows: ['D', 'E', 'F'], cols: 10, perk: 'Middle rows · best view' },
  { id: 'RCL', name: 'Recliner', position: 'Back', price: 600, rows: ['G', 'H'], cols: 8, perk: 'Back rows · extra legroom' },
];

// Every seat: { id: 'E4', section, row: 'E', num: 4 }
export const SEATS = SECTIONS.flatMap((section) =>
  section.rows.flatMap((row) =>
    Array.from({ length: section.cols }, (_, i) => ({ id: `${row}${i + 1}`, section, row, num: i + 1 }))
  )
);
export const SEAT = Object.fromEntries(SEATS.map((s) => [s.id, s]));

export const inr = (n) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n);

export const mmss = (s) => {
  const sec = Math.max(0, s);
  return `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
};

// Demo gateway test values (like Razorpay/Stripe test mode). No real money moves.
export const DEMO = {
  OTP: '123456', // the only OTP that passes
  DECLINE_CARD: '4000000000000002', // always declined
  FAIL_UPI_PREFIX: 'fail', // any UPI ID starting with "fail" fails
};

// Shared Tailwind class presets (match the approved mockup). Isha's components should use these too.
export const UI = {
  PAGE: 'min-h-screen bg-[#0a0f1e] text-slate-100',
  PANEL: 'rounded-xl border border-slate-700/50 bg-[#0f1629] p-4',
  TITLE: 'text-[15px] font-bold text-slate-100',
  LABEL: 'text-[11px] font-bold uppercase tracking-[1.5px] text-slate-400',
  DESC: 'text-[13px] leading-relaxed text-slate-400',
  HINT: 'text-[11px] leading-normal text-slate-500',
  BTN: 'w-full rounded-lg px-4 py-2.5 text-[13px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-40',
  BTN_PRIMARY: 'bg-indigo-500 text-white hover:bg-indigo-400',
  BTN_SUCCESS: 'bg-emerald-500 text-white hover:bg-emerald-400',
  BTN_OUTLINE: 'border border-slate-600 bg-transparent text-slate-200 hover:bg-slate-800',
  BTN_WARN: 'border border-amber-500/60 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25',
  INPUT:
    'w-full rounded-lg border border-slate-700 bg-[#0a0f1e] px-3 py-2.5 text-[13px] text-slate-100 outline-none placeholder:text-slate-500 focus:border-indigo-400',
  // Banner colours for the UI states / edge cases
  BANNER: {
    error: 'border-rose-500/50 bg-rose-500/10 text-rose-200',
    warn: 'border-amber-500/50 bg-amber-500/10 text-amber-200',
    success: 'border-emerald-500/50 bg-emerald-500/10 text-emerald-200',
    info: 'border-slate-600 bg-slate-800/60 text-slate-300',
  },
};
