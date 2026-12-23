import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, newIdempotencyKey } from '../services/api';
import useGhostHold from '../components/ghosthold/useGhostHold';
import GhostHoldGuard from '../components/ghosthold/GhostHoldGuard';

const SLOT_ID = Number(import.meta.env.VITE_COLDPLAY_SLOT_ID || 1);
const MAX_SEATS = 5;
const HOLD_LABEL = '2 minutes';
const DECLINE_CARD = '4000000000000002';

const EVENT = {
  name: 'Coldplay',
  subtitle: 'Music of the Spheres',
  tagline: 'A breathtaking journey through music, light and love.',
  date: 'Sat, 24 Jan 2026, 7:00 PM',
  city: 'New Delhi',
};

const NAV = ['Home', 'Events', 'Analytics', 'Settings', 'Profile'];

const TIERS = [
  { id: 'VIP', name: 'VIP Pit', price: 12000, perk: 'Closest to the stage. Limited.', rows: ['A', 'B'], cols: 10, color: '#c084fc' },
  { id: 'GLD', name: 'Gold Stand', price: 8000, perk: 'Premium view, elevated seating.', rows: ['A', 'B', 'C'], cols: 12, color: '#ffc857' },
  { id: 'SLV', name: 'Silver Stand', price: 4500, perk: 'Great view, great vibes.', rows: ['A', 'B', 'C'], cols: 14, color: '#55d6ff' },
  { id: 'GEN', name: 'Bronze Stand', price: 2500, perk: 'Standard admission area.', rows: ['A', 'B'], cols: 16, color: '#42e6b5' },
];

const SEATS = TIERS.flatMap((t) =>
  t.rows.flatMap((r) =>
    Array.from({ length: t.cols }, (_, i) => ({ id: `${t.id}-${r}${i + 1}`, tier: t, row: r, num: i + 1 }))
  )
);
const SEAT = Object.fromEntries(SEATS.map((s) => [s.id, s]));

const inr = (n) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n);
const mmss = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.max(0, s % 60)).padStart(2, '0')}`;
const ago = (t, now) => {
  const s = Math.max(0, Math.floor((now - t) / 1000));
  if (s < 10) return 'just now';
  if (s < 60) return `${s} secs ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min${m > 1 ? 's' : ''} ago`;
  const h = Math.floor(m / 60);
  return `${h} hr${h > 1 ? 's' : ''} ago`;
};

const PAGE = 'min-h-screen bg-[#0b0a1f] text-[#f4f2ff]';
const FONT = { fontFamily: "'Sora', 'Space Grotesk', system-ui, -apple-system, 'Segoe UI', sans-serif" };
const PANEL = 'rounded-2xl bg-[#15122e] p-6';
const MUTED = 'text-[#a9a3d6]';
const INPUT =
  'w-full rounded-lg border border-[#2d2955] bg-[#0f0d26] p-3 text-[13px] text-[#f4f2ff] outline-none focus:border-[#ff4d9d]';
const ROW = 'flex items-center justify-between rounded-lg bg-[#0f0d26] px-3 py-2 text-xs';
const BTN =
  'rounded-xl px-4 py-3.5 text-sm font-bold transition hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:brightness-100';
const BTN_HOLD = `${BTN} w-full bg-[#ff4d9d] text-[#2a0618]`;
const BTN_PAY = `${BTN} flex-1 bg-[#42e6b5] text-[#06251c]`;
const BTN_QUIET = `${BTN} border border-[#2d2955] bg-transparent text-[#cfc9f5]`;
const STEP =
  'grid h-10 w-10 place-items-center rounded-lg bg-[#2d2870] text-lg font-bold text-white transition hover:bg-[#3a3590] focus-visible:outline focus-visible:outline-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-40';

export default function ColdplayPage() {
  const [slot, setSlot] = useState(null);
  const [backendSeats, setBackendSeats] = useState([]);
  const [hold, setHold] = useState(null);
  const [tierId, setTierId] = useState(TIERS[0].id);
  const [qty, setQty] = useState(1);
  const [now, setNow] = useState(Date.now());
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const [log, setLog] = useState([]);
  const [showAll, setShowAll] = useState(false);
  const [problem, setProblem] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [payStatus, setPayStatus] = useState('idle');
  const [payMsg, setPayMsg] = useState('');
  const [method, setMethod] = useState('card');
  const [card, setCard] = useState({ number: '', exp: '', cvv: '', name: '' });
  const [upi, setUpi] = useState('');
  const [receipt, setReceipt] = useState(null);

  const toastTimer = useRef(null);
  const holdKeyRef = useRef(newIdempotencyKey('coldplay-hold'));
  const payKeyRef = useRef(newIdempotencyKey('coldplay-pay'));

  const notify = useCallback((msg) => {
    setToast(msg);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(''), 2800);
  }, []);

  const addLog = useCallback((title, detail) => {
    setLog((l) => [{ title, detail, time: Date.now() }, ...l].slice(0, 50));
  }, []);

  const refreshSlot = useCallback(async () => {
    try {
      const [slotData, seatsData] = await Promise.all([
        api.getSlot(SLOT_ID),
        api.getSeats(SLOT_ID).catch(() => []),
      ]);
      setSlot(slotData);
      setBackendSeats(Array.isArray(seatsData) ? seatsData : []);
      setProblem('');
    } catch (e) {
      setProblem(e.message || 'Unable to load slot inventory from backend.');
    }
  }, []);

  // Hold still active when the page opens: show it again with its timer.
  useEffect(() => {
    api
      .activeHolds()
      .then((holds) => {
        const mine = holds.find((h) => h.slotId === SLOT_ID && Date.parse(h.expiresAt) > Date.now());
        if (mine) setHold((prev) => prev || mine);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    refreshSlot();
    const poll = setInterval(refreshSlot, 5000);
    return () => clearInterval(poll);
  }, [refreshSlot]);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, []);

  const expiresMs = hold?.expiresAt ? Date.parse(hold.expiresAt) : 0;
  const holdActive = Boolean(hold?.holdId && hold.status === 'HELD' && expiresMs > now);
  const ghost = useGhostHold({
    holdId: hold?.status === 'HELD' ? hold.holdId : null,
    expiresAt: expiresMs,
    paying: payStatus === 'processing',
    onExtended: (iso) => setHold((prev) => (prev ? { ...prev, expiresAt: iso } : prev)),
    onRelease: async () => {
      const id = hold.holdId;
      setHold(null);
      setConfirmed(false);
      setPayOpen(false);
      holdKeyRef.current = newIdempotencyKey('coldplay-hold');
      addLog('Hold released', `Hold #${id} released`);
      await api.releaseHold(id).catch(() => {}); // if this fails, the backend expiry frees the tickets
      await refreshSlot();
    },
  });
  const remaining = ghost.secondsLeft;

  useEffect(() => {
    if (hold?.holdId && hold.status === 'HELD' && expiresMs > 0 && expiresMs <= now) {
      setHold((prev) => (prev ? { ...prev, status: 'EXPIRED' } : null));
      setConfirmed(false);
      setPayOpen(false);
      holdKeyRef.current = newIdempotencyKey('coldplay-hold');
      addLog('Hold expired', `Hold #${hold.holdId} expired`);
      notify('Time is up. Your hold expired.');
      refreshSlot();
    }
  }, [hold, expiresMs, now, addLog, notify, refreshSlot]);

  const available = useCallback(
    (tid) => {
      if (backendSeats.length > 0) {
        const matches = backendSeats.filter((s) => s.section === tid);
        if (matches.length > 0) return matches.filter((s) => s.status === 'AVAILABLE').length;
      }
      if (!slot) return SEATS.filter((s) => s.tier.id === tid).length;
      const share = slot.availableCount / TIERS.length;
      return Math.max(0, Math.floor(share));
    },
    [backendSeats, slot]
  );

  const activeTier = useMemo(() => {
    if (hold?.seatIds?.length && SEAT[hold.seatIds[0]]) return SEAT[hold.seatIds[0]].tier;
    return TIERS.find((t) => t.id === tierId) || TIERS[0];
  }, [hold, tierId]);

  const shownQty = holdActive ? (hold.quantity || hold.seatIds?.length || qty) : qty;
  const total = (slot?.unitPrice || activeTier.price) * shownQty;
  const maxQty = Math.max(1, Math.min(MAX_SEATS, available(tierId) || MAX_SEATS));

  useEffect(() => {
    setQty((q) => Math.min(q, maxQty));
  }, [maxQty]);

  async function run(fn) {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setProblem(e.message || 'Action failed');
      notify(e.message || 'Action failed');
      if (e.status === 409 || e.status === 410) {
        holdKeyRef.current = newIdempotencyKey('coldplay-hold');
        refreshSlot();
      }
    } finally {
      setBusy(false);
    }
  }

  const holdTickets = () =>
    run(async () => {
      const t = TIERS.find((x) => x.id === tierId);
      const created = await api.createHold(
        { slotId: SLOT_ID, quantity: qty, seatIds: [] },
        holdKeyRef.current
      );
      setHold(created);
      setConfirmed(false);
      payKeyRef.current = newIdempotencyKey('coldplay-pay');
      addLog(`${t.name}, ${qty} ticket(s)`, `Hold #${created.holdId} (${created.status})`);
      notify(`Hold #${created.holdId} created.`);
      await refreshSlot();
    });

  const releaseHold = () =>
    run(async () => {
      if (!hold?.holdId) return;
      await api.releaseHold(hold.holdId);
      setHold(null);
      setConfirmed(false);
      holdKeyRef.current = newIdempotencyKey('coldplay-hold');
      addLog('Hold released', `Hold #${hold.holdId} released`);
      notify('Hold released.');
      await refreshSlot();
    });

  const confirmBooking = () =>
    run(async () => {
      if (!hold?.holdId) return;
      setConfirmed(true); // tickets are sold only by the payment (POST /payments confirms the hold)
      addLog('Ready for payment', `Hold #${hold.holdId}`);
      notify('Continue to payment to book your tickets.');
    });

  const openPayment = () => {
    setPayStatus('idle');
    setPayMsg('');
    setPayOpen(true);
  };

  const closePayment = () => {
    if (payStatus === 'processing') return;
    setPayOpen(false);
    setPayStatus('idle');
    setPayMsg('');
    setReceipt(null);
  };

  async function processPayment(e) {
    e.preventDefault();
    if (!hold?.holdId || payStatus === 'processing') return;
    const digits = card.number.replace(/\s/g, '');
    let payload = { holdId: hold.holdId, method: 'UPI', upiId: upi.trim(), otp: '123456' };

    if (method === 'card') {
      if (!/^\d{16}$/.test(digits) || !/^(0[1-9]|1[0-2])\/\d{2}$/.test(card.exp) || !/^\d{3}$/.test(card.cvv)) {
        setPayMsg('Enter a 16-digit card number, expiry as MM/YY and a 3-digit CVV.');
        return;
      }
      payload = { holdId: hold.holdId, method: 'CARD', cardNumber: digits, otp: digits === DECLINE_CARD ? '000000' : '123456' };
    } else if (!/^[\w.-]+@[\w]+$/.test(upi.trim())) {
      setPayMsg('Enter a valid UPI ID, for example name@upi.');
      return;
    }

    setPayStatus('processing');
    setPayMsg('');
    try {
      const res = await api.pay(payload, payKeyRef.current);
      if (res.status === 'FAILED' || res.status === 'DECLINED') {
        payKeyRef.current = newIdempotencyKey('coldplay-pay'); // the next try is a new payment
        setPayStatus('failed');
        setPayMsg(res.failureReason || 'Payment declined.');
        addLog('Payment failed', res.gatewayRef || '');
        return;
      }
      setReceipt({
        paymentId: res.gatewayRef || res.bookingId || `PAY-${res.paymentId}`,
        amount: res.amount ?? total,
        ids: hold.seatIds || [],
        method,
        last4: method === 'card' ? digits.slice(-4) : null,
      });
      setPayStatus('success');
      setHold((prev) => (prev ? { ...prev, status: 'CONFIRMED' } : null));
      holdKeyRef.current = newIdempotencyKey('coldplay-hold');
      addLog('Payment successful', res.bookingId || res.gatewayRef || '');
      await refreshSlot();
    } catch (err) {
      if (err.status) payKeyRef.current = newIdempotencyKey('coldplay-pay');
      setPayStatus('failed');
      setPayMsg(err.message || 'Payment failed');
      addLog('Payment failed', err.message);
    }
  }

  const timerClass = `font-mono text-xl font-bold ${remaining <= 20 ? 'text-[#ff6b91]' : 'text-[#8fd8ff]'}`;
  const activity = showAll ? log : log.slice(0, 1);

  return (
    <div className={PAGE} style={FONT}>
      <GhostHoldGuard {...ghost.guard} />
      <header className="mx-auto flex w-[min(1100px,calc(100%-40px))] items-center justify-between py-7">
        <a href="/" className="text-lg font-extrabold tracking-tight">
          Flash<span className="text-[#c084fc]">Ledger</span>
        </a>
        <nav aria-label="Main" className="flex gap-5 text-xs font-medium sm:gap-6">
          {NAV.map((n, i) => (
            <a
              key={n}
              href="#"
              aria-current={i === 0 ? 'page' : undefined}
              className={`transition hover:text-white ${i === 0 ? 'text-white' : 'text-[#9b94e8]'}`}
            >
              {n}
            </a>
          ))}
        </nav>
      </header>

      <main className="mx-auto grid w-[min(1100px,calc(100%-40px))] gap-5 pb-16">
        <section className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#1a1450] to-[#17123f] px-8 py-10 sm:px-12">
          <div className="relative z-10 max-w-[60%]">
            <h1 className="text-[clamp(40px,7vw,64px)] font-extrabold leading-none tracking-tight">
              {slot?.title || EVENT.name}
            </h1>
            <p className="mt-3 text-[clamp(18px,2.4vw,24px)]">{EVENT.subtitle}</p>
            <p className="mt-2 text-sm text-[#b9b2ff]">{EVENT.tagline}</p>
            <div className="mt-8 flex flex-wrap gap-x-8 gap-y-1 text-xs font-bold">
              <span>{EVENT.date}</span>
              <span>{slot?.venue || EVENT.city}</span>
            </div>
          </div>
          <div
            aria-hidden="true"
            className="absolute -bottom-16 right-[4%] h-[clamp(200px,32vw,300px)] w-[clamp(200px,32vw,300px)] rounded-full"
            style={{
              background:
                'radial-gradient(circle at 30% 28%, #8ff3ff 0%, #6f7cff 32%, #8b4dff 58%, #ff4d9d 100%)',
              boxShadow: '0 0 80px rgba(139,77,255,.45)',
            }}
          />
        </section>

        <div className="grid items-start gap-5 lg:grid-cols-[1.75fr_1fr]">
          <section className={PANEL} aria-labelledby="tickets-h">
            <h2 id="tickets-h" className="mb-4 text-lg font-extrabold">
              Choose your ticket
            </h2>
            <div role="radiogroup" aria-label="Ticket type" className="grid gap-3 sm:grid-cols-2">
              {TIERS.map((t) => {
                const left = available(t.id);
                const picked = (holdActive ? activeTier.id : tierId) === t.id;
                const soldOut = left === 0;
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="radio"
                    aria-checked={picked}
                    disabled={holdActive || soldOut}
                    onClick={() => setTierId(t.id)}
                    className={`rounded-xl border p-4 text-left transition ${
                      picked ? 'border-[#4b3fc4] bg-[#2a2366]' : 'border-transparent bg-[#0f0d26] hover:border-[#2d2955]'
                    } ${soldOut ? 'opacity-50' : ''}`}
                  >
                    <span className="mb-3 block h-1 w-6 rounded-full" style={{ background: t.color }} />
                    <span className="block text-sm font-bold">{t.name}</span>
                    <span className={`mt-1 block min-h-8 text-[11px] leading-snug ${MUTED}`}>{t.perk}</span>
                    <span className="mt-2 flex items-baseline justify-between">
                      <span className="text-xl font-extrabold tracking-tight">{inr(slot?.unitPrice || t.price)}</span>
                      <span className={`text-[10px] ${left <= 5 ? 'text-[#ff8fb5]' : MUTED}`}>
                        {soldOut ? 'Sold out' : left <= 5 ? `Only ${left} left` : `${left} left`}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          <aside className={PANEL} aria-labelledby="booking-h">
            <h2 id="booking-h" className="mb-4 text-lg font-extrabold">
              Your booking
            </h2>
            <div className="flex items-center justify-between text-xs font-bold">
              <span>{activeTier.name}</span>
              <span>{inr(total)}</span>
            </div>

            <div className="mt-4 flex items-center justify-between rounded-xl bg-[#0f0d26] p-2">
              <button
                type="button"
                className={STEP}
                disabled={holdActive || qty <= 1}
                onClick={() => setQty((q) => Math.max(1, q - 1))}
              >
                -
              </button>
              <span className="text-base font-bold">{shownQty}</span>
              <button
                type="button"
                className={STEP}
                disabled={holdActive || qty >= MAX_SEATS}
                onClick={() => setQty((q) => Math.min(maxQty, q + 1))}
              >
                +
              </button>
            </div>

            <div className="mt-5 flex items-center justify-between border-t border-[#2d2955] pt-5">
              <span className="text-xs font-bold">Total</span>
              <b className="text-[28px] font-extrabold tracking-tight">{inr(total)}</b>
            </div>

            {!holdActive ? (
              <>
                <button type="button" className={`${BTN_HOLD} mt-5`} disabled={busy} onClick={holdTickets}>
                  {busy ? 'Holding...' : 'Hold tickets'}
                </button>
                {problem ? (
                  <p role="alert" className="mt-4 rounded-lg border border-[rgba(255,107,145,.3)] bg-[rgba(255,107,145,.1)] px-3 py-2 text-[11px] text-[#ff8fb0]">
                    {problem}
                  </p>
                ) : (
                  <p className={`mt-4 text-center text-[11px] ${MUTED}`}>We hold your tickets for {HOLD_LABEL}</p>
                )}
              </>
            ) : (
              <div className="mt-5 rounded-xl bg-[#0f0d26] p-4">
                <div className="flex items-center justify-between text-[11px]">
                  <span className={MUTED}>{shownQty} ticket(s) held</span>
                  <span className="rounded-full bg-[rgba(255,200,87,.12)] px-2 py-1 text-[10px] font-bold text-[#ffc857]">
                    {confirmed ? 'Awaiting payment' : 'On hold'}
                  </span>
                </div>
                <div className="mt-3 flex items-center justify-between text-[11px]">
                  <span className={MUTED}>{ghost.phase === 'GRACE' ? 'Extra time to pay' : 'Time remaining'}</span>
                  <span className={timerClass}>{mmss(remaining)}</span>
                </div>
                <div className="mt-4 flex gap-2.5">
                  {confirmed ? (
                    <button className={BTN_PAY} disabled={busy} onClick={openPayment}>
                      Pay {inr(total)}
                    </button>
                  ) : (
                    <button className={`${BTN} flex-1 bg-[#ff4d9d] text-[#2a0618]`} disabled={busy} onClick={confirmBooking}>
                      Confirm booking
                    </button>
                  )}
                  <button className={BTN_QUIET} disabled={busy} onClick={releaseHold}>
                    Release
                  </button>
                </div>
              </div>
            )}
          </aside>
        </div>

        <section className="rounded-2xl bg-[#15122e] px-6 py-5" aria-labelledby="activity-h">
          <div className="flex items-start justify-between">
            <h2 id="activity-h" className={`text-sm font-medium ${MUTED}`}>
              Recent activity
            </h2>
            {log.length > 1 && (
              <button
                type="button"
                onClick={() => setShowAll((v) => !v)}
                className="text-xs font-medium text-[#b9a4ff] underline underline-offset-2 hover:text-white"
              >
                {showAll ? 'Show less' : 'View all'}
              </button>
            )}
          </div>
          {activity.length ? (
            <ul className="mt-1.5 grid max-h-[220px] gap-3 overflow-auto">
              {activity.map((l, i) => (
                <li key={`${l.time}-${i}`}>
                  <div className="text-xs font-bold">{l.title}</div>
                  <div className={`mt-0.5 text-[11px] ${MUTED}`}>
                    {l.detail} · {ago(l.time, now)}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className={`mt-1.5 text-xs ${MUTED}`}>No activity yet. Hold some tickets to get started.</p>
          )}
        </section>
      </main>

      {payOpen && (
        <div className="fixed inset-0 z-30 grid place-items-center bg-[rgba(5,4,18,.78)] p-5 backdrop-blur-sm" role="dialog" aria-modal="true">
          <div className="max-h-[92vh] w-[min(420px,100%)] overflow-auto rounded-2xl border border-[#2d2955] bg-[#15122e] p-6">
            {payStatus === 'success' && receipt ? (
              <div className="text-center">
                <h2 className="text-lg font-bold">Payment successful</h2>
                <div className="my-4 grid gap-2 text-left">
                  <div className={ROW}><span className={MUTED}>Reference</span><b>{receipt.paymentId}</b></div>
                  <div className={ROW}><span className={MUTED}>Amount</span><b>{inr(receipt.amount)}</b></div>
                  <div className={ROW}>
                    <span className={MUTED}>Method</span>
                    <b>{receipt.method === 'card' ? `Card •••• ${receipt.last4}` : 'UPI'}</b>
                  </div>
                </div>
                <button className={BTN_HOLD} onClick={closePayment}>Done</button>
              </div>
            ) : (
              <form onSubmit={processPayment}>
                <div className="flex items-center justify-between gap-3">
                  <h2 className="text-lg font-bold">Secure payment</h2>
                  <span className={timerClass}>{mmss(remaining)}</span>
                </div>
                <div className="my-4 flex gap-2">
                  {['card', 'upi'].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setMethod(m)}
                      className={`flex-1 rounded-lg border p-2.5 text-xs font-bold ${
                        method === m ? 'border-transparent bg-[#2d2870] text-white' : 'border-[#2d2955] text-[#a9a3d6]'
                      }`}
                    >
                      {m === 'card' ? 'Card' : 'UPI'}
                    </button>
                  ))}
                </div>
                {method === 'card' ? (
                  <div className="grid gap-2.5">
                    <input className={INPUT} placeholder="Card number (4242 4242 4242 4242)" value={card.number} onChange={(e) => setCard({ ...card, number: e.target.value.replace(/[^\d ]/g, '') })} />
                    <div className="grid grid-cols-2 gap-2.5">
                      <input className={INPUT} placeholder="MM/YY" maxLength={5} value={card.exp} onChange={(e) => setCard({ ...card, exp: e.target.value })} />
                      <input className={INPUT} placeholder="CVV" maxLength={3} value={card.cvv} onChange={(e) => setCard({ ...card, cvv: e.target.value.replace(/\D/g, '') })} />
                    </div>
                    <input className={INPUT} placeholder="Name on card" value={card.name} onChange={(e) => setCard({ ...card, name: e.target.value })} />
                  </div>
                ) : (
                  <input className={INPUT} placeholder="UPI ID (name@upi)" value={upi} onChange={(e) => setUpi(e.target.value)} />
                )}
                {payMsg && (
                  <div role="alert" className="mt-3 rounded-lg border border-[rgba(255,107,145,.3)] bg-[rgba(255,107,145,.1)] px-3 py-2.5 text-xs text-[#ff8fb0]">
                    {payMsg}
                  </div>
                )}
                <div className="mt-4 flex gap-2.5">
                  <button className={BTN_PAY} type="submit" disabled={payStatus === 'processing'}>
                    {payStatus === 'processing' ? 'Processing…' : `Pay ${inr(total)}`}
                  </button>
                  <button className={BTN_QUIET} type="button" disabled={payStatus === 'processing'} onClick={closePayment}>
                    Cancel
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {toast && (
        <div className="fixed bottom-6 right-6 z-40 max-w-[min(360px,calc(100vw-40px))] rounded-xl border border-[#2d2955] bg-[#1d1942] px-4 py-3 text-xs shadow-lg" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}