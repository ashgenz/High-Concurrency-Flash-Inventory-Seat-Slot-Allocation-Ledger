// Cinema ticket page: 3-column layout from the approved mockup.
//   Left:   MovieInfo + TicketTypeSelector              (Isha)
//   Centre: SeatGrid + SeatLegend                       (Aliza)
//   Right:  HoldTimer + StatusBanner + Reserve (Aliza) · CheckoutPanel + RefundPolicy (Isha)
// Owner: Aliza. All logic lives in components/cinema/useCinemaSeats.js.
import React, { useMemo, useState } from 'react';
import { POOL_LABEL, SECTIONS, UI, inr } from '../components/cinema/cinemaLayout';
import useCinemaSeats from '../components/cinema/useCinemaSeats';
import SeatGrid from '../components/cinema/SeatGrid';
import SeatLegend from '../components/cinema/SeatLegend';
import HoldTimer from '../components/cinema/HoldTimer';
import StatusBanner from '../components/cinema/StatusBanner';

// ===== ISHA-COMPONENTS-START =====
import MovieInfo from '../components/cinema/MovieInfo';
import TicketTypeSelector from '../components/cinema/TicketTypeSelector';
import CheckoutPanel from '../components/cinema/CheckoutPanel';
import RefundPolicy from '../components/cinema/RefundPolicy';
import { MOVIE_DATA as MOVIE } from '../components/cinema/cinemaData';
// ===== ISHA-COMPONENTS-END =====

export default function CinemaPage() {
  const cinema = useCinemaSeats();
  const [typeId, setTypeId] = useState('GLD'); // Gold by default

  const types = useMemo(
    () =>
      SECTIONS.map((s) => ({
        id: s.id,
        name: s.name,
        price: s.price,
        perk: s.perk,
        description: s.perk,
        available: cinema.counts[s.id]?.available ?? 0,
        total: cinema.counts[s.id]?.total ?? 0,
      })).sort((a, b) => b.price - a.price),
    [cinema.counts]
  );
  const ticketType = types.find((t) => t.id === typeId);
  const holding = cinema.phase !== 'NONE';

  // Isha's CheckoutPanel calls onPay(otp, upiOrCard): 16 digits = demo card, otherwise UPI ID.
  const payFromCheckout = (otp, upiOrCard = '') => {
    const v = upiOrCard.replace(/\s/g, '');
    return cinema.pay(
      /^\d{16}$/.test(v)
        ? { method: 'card', cardNumber: v, exp: '12/30', cvv: '123', otp }
        : { method: 'upi', upiId: upiOrCard, otp }
    );
  };
  // CheckoutPanel already shows GRACE / EXPIRED, so StatusBanner shows only the other edge cases.
  const banner = cinema.notice && !['GRACE', 'EXPIRED'].includes(cinema.notice.kind) ? cinema.notice : null;

  const changeType = (id) => {
    setTypeId(id);
    cinema.clearSelection();
  };

  if (!cinema.firebaseReady) {
    return (
      <div className={UI.PAGE}>
        <main className="mx-auto w-full max-w-[1200px] p-5">
          <div className={UI.PANEL}>
            <h2 className={UI.TITLE}>Firebase is not configured</h2>
            <p className={`${UI.DESC} mt-2`}>
              Add VITE_FIREBASE_API_KEY, VITE_FIREBASE_AUTH_DOMAIN, VITE_FIREBASE_PROJECT_ID and VITE_FIREBASE_APP_ID to
              frontend/.env (ask Suraj for the values), then restart <code>npm run dev</code>.
            </p>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className={UI.PAGE}>
      <main className="mx-auto w-full max-w-[1200px] p-4 sm:p-5">
        <div className="mb-4 flex items-center justify-between">
          <h1 className="text-lg font-bold">Cinema Tickets</h1>
          <span className="rounded-md border border-slate-700 px-2.5 py-1 text-[11px] text-slate-400">Pool: {POOL_LABEL}</span>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.8fr)_minmax(0,1.05fr)]">
          {/* Left: movie + ticket type */}
          <div className="flex flex-col gap-4">
            <MovieInfo movie={MOVIE} />
            <TicketTypeSelector types={types} selected={typeId} onChange={changeType} disabled={holding} />
          </div>

          {/* Centre: seat map */}
          <section className={`${UI.PANEL} self-start`}>
            <SeatGrid
              sections={SECTIONS}
              stateOf={cinema.stateOf}
              selectedCount={cinema.heldOrSelected.length}
              activeSectionId={holding ? null : typeId}
              onToggle={(id) => cinema.toggleSeat(id, typeId)}
            />
            <SeatLegend connected={cinema.connected} />
          </section>

          {/* Right: timer + banners + checkout + refund */}
          <div className="flex flex-col gap-4">
            <HoldTimer
              phase={cinema.phase}
              secondsLeft={cinema.secondsLeft}
              retried={cinema.retried}
              busy={cinema.busy}
              onRetry={cinema.retry}
            />
            <StatusBanner notice={banner} onPickAgain={cinema.pickAgain} />
            {!holding && cinema.holdStatus !== 'CONFIRMED' && (
              <div className={UI.PANEL}>
                <div className="mb-1 flex items-center justify-between text-[13px]">
                  <span className="text-slate-300">
                    {cinema.selected.length ? cinema.selected.join(', ') : 'No seats selected'}
                  </span>
                  <b>{inr(cinema.total)}</b>
                </div>
                <button
                  type="button"
                  className={`${UI.BTN} ${UI.BTN_PRIMARY} mt-2`}
                  disabled={!cinema.selected.length || cinema.busy || !cinema.connected}
                  onClick={cinema.reserve}
                >
                  Reserve seats
                </button>
                <p className={`${UI.HINT} mt-2`}>
                  Each Reserve click carries a unique idempotency key. Double clicks never book twice.
                </p>
              </div>
            )}
            <CheckoutPanel
              seats={cinema.heldOrSelected}
              ticketType={ticketType?.name}
              total={cinema.total}
              holdStatus={cinema.holdStatus === 'PROCESSING' ? 'HELD' : cinema.holdStatus}
              receipt={cinema.receipt}
              onPay={payFromCheckout}
              onChangeSeats={cinema.holdStatus === 'EXPIRED' ? cinema.pickAgain : cinema.changeSeats}
            />
            <RefundPolicy showTime={MOVIE.showTime} />
          </div>
        </div>

        <p className="mt-4 rounded-lg border border-slate-700/50 bg-[#0f1629] px-4 py-2.5 text-[11px] text-slate-400">
          ☀ <b className="text-slate-300">Future scope:</b> Bot protection · CAPTCHA before reserve · one device per phone number
        </p>

        {cinema.message && (
          <div
            role="status"
            className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-lg border border-slate-600 bg-slate-900 px-4 py-2.5 text-[13px] text-slate-100 shadow-xl"
          >
            {cinema.message}
          </div>
        )}
      </main>
    </div>
  );
}
