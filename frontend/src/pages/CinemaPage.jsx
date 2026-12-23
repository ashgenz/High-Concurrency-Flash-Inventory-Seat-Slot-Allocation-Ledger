import React, { useEffect, useMemo, useRef, useState } from 'react';
import { POOL_LABEL, SECTIONS, UI, inr } from '../components/cinema/cinemaLayout';
import useCinemaSeats from '../components/cinema/useCinemaSeats';
import SeatGrid from '../components/cinema/SeatGrid';
import SeatLegend from '../components/cinema/SeatLegend';
import HoldTimer from '../components/cinema/HoldTimer';
import GhostHoldGuard from '../components/ghosthold/GhostHoldGuard';
import StatusBanner from '../components/cinema/StatusBanner';
import MovieInfo from '../components/cinema/MovieInfo';
import TicketTypeSelector from '../components/cinema/TicketTypeSelector';
import CheckoutPanel from '../components/cinema/CheckoutPanel';
import RefundPolicy from '../components/cinema/RefundPolicy';
import { usePastBookings } from '../components/cinema/usePastBookings';
import PastBookingsPanel from '../components/cinema/PastBookingsPanel';
import SeatColorLegend from '../components/cinema/SeatColorLegend';
import { MOVIE_DATA as MOVIE } from '../components/cinema/cinemaData';
import { api } from '../services/api';

const CINEMA_SLOT_ID = Number(import.meta.env.VITE_CINEMA_SLOT_ID || 2);

export default function CinemaPage() {
  const cinema = useCinemaSeats();
  const pastBookings = usePastBookings();
  const [typeId, setTypeId] = useState('GLD');
  const [backendShards, setBackendShards] = useState([]);

  useEffect(() => {
    api
      .getShards(CINEMA_SLOT_ID)
      .then((shards) => setBackendShards(Array.isArray(shards) ? shards : []))
      .catch(() => {}); // the shard badge is optional
  }, []);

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

  // The hook owns the hold: one click = one hold, one payment, one release.
  const payFromCheckout = (otp, upiOrCard = '') => {
    const clean = upiOrCard.replace(/\s/g, '');
    const isCard = /^\d{16}$/.test(clean);
    const payload = isCard
      ? { method: 'CARD', cardNumber: clean, otp }
      : { method: 'UPI', upiId: upiOrCard, otp };

    if (activeHold?.holdId) {
      setApiBusy(true);
      try {
        const payment = await api.pay(
          { holdId: activeHold.holdId, ...payload },
          payKeyRef.current
        );
        setActiveHold((prev) => (prev ? { ...prev, status: payment.status || 'CONFIRMED' } : prev));
        notify(`Payment ${payment.status} â€¢ Booking ${payment.bookingId || ''}`);
        await syncBackendState();
      } catch (err) {
        notify(err.code ? `${err.code}: ${err.message}` : err.message);
        throw err;
      } finally {
        setApiBusy(false);
      }
    }

    return cinema.pay(
      /^\d{16}$/.test(clean)
        ? { method: 'card', cardNumber: clean, exp: '12/30', cvv: '123', otp }
        : { method: 'upi', upiId: upiOrCard, otp }
    );
  };

  const banner = cinema.notice && !['GRACE', 'EXPIRED'].includes(cinema.notice.kind) ? cinema.notice : null;

  const changeType = (id) => {
    setTypeId(id);
    cinema.clearSelection();
  };

  return (
    <div className={UI.PAGE}>
      <GhostHoldGuard {...cinema.guard} />
      <main className="mx-auto w-full max-w-[1200px] p-4 sm:p-5">
        <div className="mb-4 flex items-center justify-between">
          <h1 className="text-lg font-bold">Cinema Tickets</h1>
          <div className="flex items-center gap-2 text-[11px] text-slate-400">
            <span className="rounded-md border border-slate-700 px-2.5 py-1">Pool: {POOL_LABEL}</span>
            {backendShards.length > 0 && (
              <span className="rounded-md border border-slate-700 px-2.5 py-1 font-mono">
                Shards: {backendShards.length}
              </span>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.8fr)_minmax(0,1.05fr)]">
          <div className="flex flex-col gap-4">
            <MovieInfo movie={MOVIE} />
            <TicketTypeSelector types={types} selected={typeId} onChange={changeType} disabled={holding} />
          </div>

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

          <div className="flex flex-col gap-4">
            <HoldTimer phase={cinema.phase} secondsLeft={cinema.secondsLeft} />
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
                  disabled={!cinema.selected.length || cinema.busy}
                  onClick={cinema.reserve}
                >
                  {cinema.busy ? 'Reserving...' : 'Reserve seats'}
                </button>
                <p className={`${UI.HINT} mt-2`}>
                  Sends <code>POST /api/v1/allocations/holds</code> with <code>Idempotency-Key</code>.
                </p>
              </div>
            )}
            <CheckoutPanel
              seats={cinema.receipt?.seats ?? cinema.heldOrSelected}
              ticketType={ticketType?.name}
              total={cinema.receipt?.amount ?? cinema.total}
              holdStatus={cinema.holdStatus === 'PROCESSING' ? 'HELD' : cinema.holdStatus}
              receipt={cinema.receipt}
              onPay={payFromCheckout}
              onChangeSeats={cinema.holdStatus === 'EXPIRED' ? cinema.pickAgain : cinema.changeSeats}
            />
            <RefundPolicy showTime={MOVIE.showTime} />
          </div>
        </div>

        {cinema.message && (
          <div
            role="status"
            className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-lg border border-slate-600 bg-slate-900 px-4 py-2.5 text-[13px] text-slate-100 shadow-xl"
          >
            {cinema.message}
          </div>
        )}
      </main>
    
      <div className="mt-6"><SeatColorLegend showTiers={true} />
        <PastBookingsPanel bookings={pastBookings.bookings} loading={pastBookings.loading} error={pastBookings.error} onRefresh={pastBookings.refresh} /></div>
    </div>
  );
}

