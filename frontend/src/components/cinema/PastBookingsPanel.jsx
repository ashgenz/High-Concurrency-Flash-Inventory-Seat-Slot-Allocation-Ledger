import { History, RefreshCw, Ticket } from 'lucide-react';
import { UI, inr } from './cinemaLayout';

export default function PastBookingsPanel({ bookings = [], loading = false, onRefresh }) {
  return (
    <div className={UI?.PANEL || 'rounded-xl border border-slate-700/50 bg-[#0f1629] p-4'}>
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <History className="h-4 w-4 text-indigo-400" />
          <h3 className={UI?.TITLE || 'text-sm font-semibold text-slate-100'}>
            Past bookings
          </h3>
        </div>
        {onRefresh && (
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex items-center gap-1 rounded-md border border-slate-700/60 px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-800 disabled:opacity-50"
          >
            <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        )}
      </div>

      {bookings.length === 0 ? (
        <p className="text-xs text-slate-400">
          No past cinema bookings yet. Confirmed tickets will appear here.
        </p>
      ) : (
        <div className="space-y-2">
          {bookings.map((b) => {
            const id = b.id || b.bookingId || b.paymentId;
            const amount = Number(b.total ?? b.amount ?? 0);
            const seats = Array.isArray(b.seats) ? b.seats.join(', ') : b.seats || '—';
            const dateStr = b.bookedAt
              ? new Date(b.bookedAt).toLocaleString('en-IN', {
                  day: 'numeric',
                  month: 'short',
                  hour: '2-digit',
                  minute: '2-digit',
                })
              : '';

            return (
              <div
                key={id}
                className="rounded-lg border border-slate-700/50 bg-slate-900/50 p-3 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 font-medium text-slate-100">
                    <Ticket className="h-3.5 w-3.5 text-emerald-400" />
                    {b.movieTitle || 'Interstellar Rush'}
                  </span>
                  <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                    {b.status || 'CONFIRMED'}
                  </span>
                </div>
                <div className="mt-1.5 flex items-center justify-between text-slate-400">
                  <span>Seats: {seats}</span>
                  <span className="font-semibold text-slate-200">
                    {typeof inr === 'function' ? inr(amount) : `₹${amount}`}
                  </span>
                </div>
                <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500">
                  <span>ID: {id}</span>
                  <span>{dateStr}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
