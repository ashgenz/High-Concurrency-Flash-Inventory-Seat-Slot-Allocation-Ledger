// frontend/src/pages/ColdplayPage.jsx  (styled with Tailwind CSS, no separate .css file)
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink } from 'react-router-dom';

const MAX_SEATS = 5; // max tickets per booking, across ALL tiers combined
const HOLD_SECONDS = 150; // 2 min 30 sec to pay
const HOLD_LABEL = '2 min 30 sec';
const LOCAL_UID = 'local-user';

const EVENT = {
  name: 'Coldplay',
  subtitle: 'Music of the Spheres',
  tagline: 'A breathtaking journey through music, light and love.',
  date: 'Sat, 24 Jan 2026, 7:00 PM',
  city: 'New Delhi',
};

// Set `to` to the real route of each page. Items without `to` are placeholders for now.
const NAV = [
  { label: 'Home', to: '/' },
  { label: 'Events' },
  { label: 'Analytics' },
  { label: 'Settings' },
  { label: 'Profile' },
];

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
const EMPTY_CART = Object.fromEntries(TIERS.map((t) => [t.id, 0]));
const seatLabel = (id) => `${SEAT[id].tier.name} ${SEAT[id].row}${SEAT[id].num}`;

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
const when = (t) => new Date(t).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
const methodLabel = (p) => (p.method === 'card' ? `Card •••• ${p.last4}` : 'UPI');

// Demo gateway test values (like Stripe/Razorpay test mode).
const DECLINE_CARD = '4000000000000002'; // always declined; any other valid card succeeds
const newPaymentId = () => `PAY-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`.toUpperCase();

// Payment helpers
const refundedIds = (p) => p.refundedSeatIds || [];
const refundableIds = (p) =>
  p.status === 'success' || p.status === 'partially_refunded'
    ? p.seatIds.filter((id) => !refundedIds(p).includes(id))
    : [];

/* ------------------------- Tailwind class presets ------------------------- */
const PAGE = 'min-h-screen w-full min-w-0 flex-1 bg-[#0b0a1f] text-[#f4f2ff]';
const FONT = { fontFamily: "'Sora', 'Space Grotesk', system-ui, -apple-system, 'Segoe UI', sans-serif" };
const PANEL = 'rounded-2xl bg-[#15122e] p-6';
const MUTED = 'text-[#a9a3d6]';
const INPUT =
  'w-full rounded-lg border border-[#2d2955] bg-[#0f0d26] p-3 text-[13px] text-[#f4f2ff] outline-none focus:border-[#ff4d9d]';
const ROW = 'flex items-center justify-between gap-3 rounded-lg bg-[#0f0d26] px-3 py-2 text-xs';
const MODAL_WRAP = 'fixed inset-0 z-30 grid place-items-center bg-[rgba(5,4,18,.78)] p-5 backdrop-blur-sm';
const MODAL = 'max-h-[92vh] w-[min(440px,100%)] overflow-auto rounded-2xl border border-[#2d2955] bg-[#15122e] p-6';

const BTN =
  'rounded-xl px-4 py-3.5 text-sm font-bold transition hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:brightness-100';
const BTN_HOLD = `${BTN} w-full bg-[#ff4d9d] text-[#2a0618]`;
const BTN_PAY = `${BTN} flex-1 bg-[#42e6b5] text-[#06251c]`;
const BTN_REFUND = `${BTN} flex-1 bg-[#ff6b91] text-[#2a0618]`;
const BTN_QUIET = `${BTN} border border-[#2d2955] bg-transparent text-[#cfc9f5]`;
const STEP =
  'grid h-8 w-8 place-items-center rounded-lg bg-[#2d2870] text-base font-bold text-white transition hover:bg-[#3a3590] focus-visible:outline focus-visible:outline-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-40';

const STATUS_BADGE = {
  success: { text: 'Confirmed', cls: 'bg-[rgba(66,230,181,.14)] text-[#42e6b5]' },
  partially_refunded: { text: 'Partially refunded', cls: 'bg-[rgba(255,200,87,.14)] text-[#ffc857]' },
  refunded: { text: 'Refunded', cls: 'bg-[rgba(255,107,145,.14)] text-[#ff8fb0]' },
};

export default function ColdplayPage() {
  const [uid] = useState(LOCAL_UID);
  const [seatData, setSeatData] = useState({});
  const [payments, setPayments] = useState([]);
  const [cart, setCart] = useState(EMPTY_CART);
  const [now, setNow] = useState(Date.now());
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const [log, setLog] = useState([]);
  const [showAll, setShowAll] = useState(false);
  const [problem, setProblem] = useState('');
  const [confirmedHold, setConfirmedHold] = useState(0);
  // payment gateway (demo) state
  const [payOpen, setPayOpen] = useState(false);
  const [payStatus, setPayStatus] = useState('idle'); // idle | processing | success | failed
  const [payMsg, setPayMsg] = useState('');
  const [method, setMethod] = useState('card');
  const [card, setCard] = useState({ number: '', exp: '', cvv: '', name: '' });
  const [upi, setUpi] = useState('');
  const [receipt, setReceipt] = useState(null);
  // refund state
  const [refundId, setRefundId] = useState(null);
  const [refundSel, setRefundSel] = useState([]);
  const [refundStatus, setRefundStatus] = useState('idle'); // idle | processing | success | failed
  const [refundMsg, setRefundMsg] = useState('');
  const [refundResult, setRefundResult] = useState(null);
  const toastTimer = useRef(null);
  const expiring = useRef(false);

  const notify = useCallback((msg) => {
    setToast(msg);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(''), 2800);
  }, []);
  const addLog = useCallback((title, detail) => {
    setLog((l) => [{ title, detail, time: Date.now() }, ...l].slice(0, 50));
  }, []);

  // Clock for the countdown and "x mins ago" labels.
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, []);

  const freeSeatsOf = useCallback(
    (tid) =>
      SEATS.filter((s) => {
        if (s.tier.id !== tid) return false;
        const d = seatData[s.id];
        if (!d) return true;
        if (d.status === 'sold') return false;
        return d.status === 'held' && (d.holdExpiresAt <= now || d.heldBy === uid);
      }),
    [seatData, now, uid]
  );
  const available = (tid) => freeSeatsOf(tid).length;

  const myHeld = useMemo(
    () => SEATS.filter((s) => seatData[s.id]?.status === 'held' && seatData[s.id]?.heldBy === uid).map((s) => s.id),
    [seatData, uid]
  );
  const holdExpiresAt = myHeld.length ? Math.min(...myHeld.map((id) => seatData[id].holdExpiresAt)) : 0;
  const holdActive = myHeld.length > 0 && holdExpiresAt > now;
  const remaining = holdActive ? Math.ceil((holdExpiresAt - now) / 1000) : 0;
  const confirmed = holdActive && confirmedHold === holdExpiresAt;

  const heldByTier = useMemo(() => {
    const m = {};
    myHeld.forEach((id) => {
      const t = SEAT[id].tier.id;
      m[t] = (m[t] || 0) + 1;
    });
    return m;
  }, [myHeld]);
  const qtyOf = (tid) => (holdActive ? heldByTier[tid] || 0 : cart[tid]);
  const lines = TIERS.map((t) => ({ tier: t, qty: qtyOf(t.id) })).filter((l) => l.qty > 0);
  const totalQty = lines.reduce((s, l) => s + l.qty, 0);
  const total = lines.reduce((s, l) => s + l.qty * l.tier.price, 0);

  useEffect(() => {
    setCart((c) => {
      let changed = false;
      const next = { ...c };
      TIERS.forEach((t) => {
        const left = freeSeatsOf(t.id).length;
        if (next[t.id] > left) {
          next[t.id] = left;
          changed = true;
        }
      });
      return changed ? next : c;
    });
  }, [freeSeatsOf]);

  const changeQty = (t, delta) => {
    if (holdActive) return;
    const next = cart[t.id] + delta;
    if (next < 0) return;
    if (delta > 0) {
      if (totalQty >= MAX_SEATS) {
        notify(`You can book at most ${MAX_SEATS} tickets at a time.`);
        return;
      }
      if (next > available(t.id)) {
        notify(`Only ${available(t.id)} ${t.name} ticket(s) left.`);
        return;
      }
    }
    setCart({ ...cart, [t.id]: next });
  };

  // Release expired holds back to the pool.
  useEffect(() => {
    if (myHeld.length === 0 || holdActive || expiring.current || !uid) return;
    expiring.current = true;
    setSeatData((prev) => {
      const next = { ...prev };
      myHeld.forEach((id) => {
        if (next[id]?.status === 'held' && next[id]?.heldBy === uid) delete next[id];
      });
      return next;
    });
    addLog('Hold expired', `${myHeld.length} ticket(s) returned to inventory`);
    notify('Time is up. Your tickets were released.');
    expiring.current = false;
  }, [myHeld, holdActive, uid, addLog, notify]);

  useEffect(() => {
    if (payOpen && !holdActive && payStatus !== 'processing' && payStatus !== 'success') {
      setPayOpen(false);
      setPayMsg('');
    }
  }, [payOpen, holdActive, payStatus]);

  async function run(fn) {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      console.error('Action failed:', e);
      setProblem(e.message || 'Something went wrong');
      notify(e.message || 'Something went wrong');
    }
    setBusy(false);
  }

  const holdTickets = () =>
    run(async () => {
      const picks = [];
      for (const t of TIERS) {
        const n = cart[t.id];
        if (!n) continue;
        const free = freeSeatsOf(t.id).slice(0, n);
        if (free.length < n) throw new Error(`Only ${free.length} ${t.name} ticket(s) left.`);
        picks.push(...free.map((s) => s.id));
      }
      if (!picks.length) throw new Error('Choose at least one ticket first.');
      const expiresAt = Date.now() + HOLD_SECONDS * 1000;
      setSeatData((prev) => {
        const next = { ...prev };
        picks.forEach((id) => {
          next[id] = { status: 'held', heldBy: uid, holdExpiresAt: expiresAt };
        });
        return next;
      });
      setProblem('');
      setCart(EMPTY_CART);
      addLog(
        `${lines.map((l) => `${l.qty}× ${l.tier.name}`).join(', ')} · ${inr(total)}`,
        `Held for ${HOLD_LABEL}`
      );
      notify(`Tickets held for ${HOLD_LABEL}. Confirm your booking.`);
    });

  const releaseHold = () =>
    run(async () => {
      setSeatData((prev) => {
        const next = { ...prev };
        myHeld.forEach((id) => {
          if (next[id]?.status === 'held' && next[id]?.heldBy === uid) delete next[id];
        });
        return next;
      });
      addLog('Hold released', `${myHeld.length} ticket(s) back on sale`);
      notify('Hold released.');
    });

  const confirmBooking = () => {
    setConfirmedHold(holdExpiresAt);
    addLog('Booking confirmed', `${myHeld.length} ticket(s), payment pending`);
    notify('Booking confirmed. Continue to payment.');
  };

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
    if (!confirmed || payStatus === 'processing') return;
    const ids = [...myHeld];
    const amount = ids.reduce((sum, id) => sum + SEAT[id].tier.price, 0);
    let digits = '';
    let outcome = { ok: true };

    if (method === 'card') {
      digits = card.number.replace(/\s/g, '');
      if (!/^\d{16}$/.test(digits) || !/^(0[1-9]|1[0-2])\/\d{2}$/.test(card.exp) || !/^\d{3}$/.test(card.cvv)) {
        setPayMsg('Enter a 16-digit card number, expiry as MM/YY and a 3-digit CVV.');
        return;
      }
      if (digits === DECLINE_CARD) outcome = { ok: false, reason: 'Card declined by the bank (test card)' };
    } else {
      if (!/^[\w.-]+@[\w]+$/.test(upi.trim())) {
        setPayMsg('Enter a valid UPI ID, for example name@upi.');
        return;
      }
      if (upi.trim().toLowerCase().startsWith('fail')) outcome = { ok: false, reason: 'UPI payment failed (test ID)' };
    }

    const paymentId = newPaymentId();
    setPayStatus('processing');
    setPayMsg('');
    try {
      await new Promise((r) => setTimeout(r, 1500));
      if (!outcome.ok) {
        addLog('Payment failed', `${paymentId} · ${outcome.reason}`);
        setPayStatus('failed');
        setPayMsg(`${outcome.reason}. Your tickets stay held until the timer ends, so you can try another method.`);
        return;
      }
      const completedAt = Date.now();
      setSeatData((prev) => {
        const next = { ...prev };
        ids.forEach((id) => {
          next[id] = { status: 'sold', soldTo: uid, soldAt: completedAt, paymentId };
        });
        return next;
      });
      setPayments((prev) => [
        {
          paymentId,
          uid,
          seatIds: ids,
          amount,
          currency: 'INR',
          method,
          last4: method === 'card' ? digits.slice(-4) : null,
          status: 'success',
          createdAt: completedAt,
          completedAt,
        },
        ...prev,
      ]);
      addLog('Payment successful', `${paymentId} · ${ids.length} ticket(s) · ${inr(amount)}`);
      setReceipt({ paymentId, amount, ids, method, last4: digits.slice(-4) });
      setPayStatus('success');
      setCard({ number: '', exp: '', cvv: '', name: '' });
      setUpi('');
    } catch (err) {
      addLog('Payment failed', `${paymentId} · ${err.message}`);
      setPayStatus('failed');
      setPayMsg(err.message);
    }
  }

  /* ------------------------------- Refunds ------------------------------- */
  const bookings = useMemo(
    () =>
      payments
        .filter((p) => ['success', 'partially_refunded', 'refunded'].includes(p.status))
        .sort((a, b) => b.createdAt - a.createdAt),
    [payments]
  );
  const refundTarget = bookings.find((p) => p.paymentId === refundId) || null;
  const refundAmount = refundSel.reduce((sum, id) => sum + SEAT[id].tier.price, 0);

  const openRefund = (p) => {
    setRefundId(p.paymentId);
    setRefundSel(refundableIds(p));
    setRefundStatus('idle');
    setRefundMsg('');
    setRefundResult(null);
  };

  const closeRefund = () => {
    if (refundStatus === 'processing') return;
    setRefundId(null);
    setRefundSel([]);
    setRefundStatus('idle');
    setRefundMsg('');
    setRefundResult(null);
  };

  const toggleRefundSeat = (id) =>
    setRefundSel((sel) => (sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]));

  async function processRefund() {
    if (refundStatus === 'processing' || !refundTarget) return;
    if (!refundSel.length) {
      setRefundMsg('Select at least one ticket to refund.');
      return;
    }
    const paymentId = refundTarget.paymentId;
    const chosen = [...refundSel];
    const where_ = methodLabel(refundTarget);
    setRefundStatus('processing');
    setRefundMsg('');
    try {
      await new Promise((r) => setTimeout(r, 1200));
      const todo = chosen.filter((id) => refundableIds(refundTarget).includes(id));
      if (!todo.length) throw new Error('These tickets were already refunded.');
      const amount = todo.reduce((sum, id) => sum + SEAT[id].tier.price, 0);
      const allRefunded = [...refundedIds(refundTarget), ...todo];

      setSeatData((prev) => {
        const next = { ...prev };
        todo.forEach((id) => delete next[id]);
        return next;
      });
      setPayments((prev) =>
        prev.map((p) =>
          p.paymentId === paymentId
            ? {
                ...p,
                status: allRefunded.length === p.seatIds.length ? 'refunded' : 'partially_refunded',
                refundedSeatIds: allRefunded,
                refundedAmount: (p.refundedAmount || 0) + amount,
                refundedAt: Date.now(),
              }
            : p
        )
      );
      addLog('Refund issued', `${paymentId} · ${todo.length} ticket(s) · ${inr(amount)} to ${where_}`);
      setRefundResult({ paymentId, amount, count: todo.length, where: where_ });
      setRefundStatus('success');
    } catch (err) {
      console.error('Refund failed:', err);
      addLog('Refund failed', `${paymentId} · ${err.message}`);
      setRefundStatus('failed');
      setRefundMsg(err.message);
    }
  }

  const timerClass = `font-mono text-xl font-bold ${remaining <= 20 ? 'text-[#ff6b91]' : 'text-[#8fd8ff]'}`;
  const activity = showAll ? log : log.slice(0, 1);

  return (
    <div className={PAGE} style={FONT}>
      {/* Header */}
      <header className="mx-auto flex w-[min(1100px,calc(100%-40px))] items-center justify-between py-7">
        <Link to="/" className="text-lg font-extrabold tracking-tight">
          Flash<span className="text-[#c084fc]">Ledger</span>
        </Link>
        <nav aria-label="Main" className="flex gap-5 text-xs font-medium sm:gap-6">
          {NAV.map((n) =>
            n.to ? (
              <NavLink
                key={n.label}
                to={n.to}
                end
                className={({ isActive }) =>
                  `transition hover:text-white ${isActive ? 'text-white' : 'text-[#9b94e8]'}`
                }
              >
                {n.label}
              </NavLink>
            ) : (
              <a key={n.label} href="#" className="text-[#9b94e8] transition hover:text-white">
                {n.label}
              </a>
            )
          )}
        </nav>
      </header>

      <main className="mx-auto grid w-[min(1100px,calc(100%-40px))] gap-5 pb-16">
        {/* Hero */}
        <section className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#1a1450] to-[#17123f] px-8 py-10 sm:px-12">
          <div className="relative z-10 max-w-[60%]">
            <h1 className="text-[clamp(40px,7vw,64px)] font-extrabold leading-none tracking-tight">{EVENT.name}</h1>
            <p className="mt-3 text-[clamp(18px,2.4vw,24px)]">{EVENT.subtitle}</p>
            <p className="mt-2 text-sm text-[#b9b2ff]">{EVENT.tagline}</p>
            <div className="mt-8 flex flex-wrap gap-x-8 gap-y-1 text-xs font-bold">
              <span>{EVENT.date}</span>
              <span>{EVENT.city}</span>
            </div>
          </div>
          <div
            aria-hidden="true"
            className="absolute -bottom-16 right-[4%] h-[clamp(200px,32vw,300px)] w-[clamp(200px,32vw,300px)] rounded-full"
            style={{
              background: 'radial-gradient(circle at 30% 28%, #8ff3ff 0%, #6f7cff 32%, #8b4dff 58%, #ff4d9d 100%)',
              boxShadow: '0 0 80px rgba(139,77,255,.45)',
            }}
          />
        </section>

        <div className="grid items-start gap-5 lg:grid-cols-[1.75fr_1fr]">
          {/* Choose your ticket (any mix of tiers) */}
          <section className={PANEL} aria-labelledby="tickets-h">
            <div className="mb-4 flex items-baseline justify-between gap-3">
              <h2 id="tickets-h" className="text-lg font-extrabold">
                Choose your tickets
              </h2>
              <span className={`text-[11px] ${MUTED}`}>
                Mix any tiers · {totalQty}/{MAX_SEATS} selected
              </span>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {TIERS.map((t) => {
                const left = available(t.id);
                const qty = qtyOf(t.id);
                const soldOut = left === 0 && qty === 0;
                return (
                  <div
                    key={t.id}
                    className={`rounded-xl border p-4 transition ${
                      qty > 0 ? 'border-[#4b3fc4] bg-[#2a2366]' : 'border-transparent bg-[#0f0d26]'
                    } ${soldOut ? 'opacity-50' : ''}`}
                  >
                    <span className="mb-3 block h-1 w-6 rounded-full" style={{ background: t.color }} />
                    <span className="block text-sm font-bold">{t.name}</span>
                    <span className={`mt-1 block min-h-8 text-[11px] leading-snug ${MUTED}`}>{t.perk}</span>
                    <div className="mt-2 flex items-end justify-between gap-2">
                      <div>
                        <span className="block text-xl font-extrabold tracking-tight">{inr(t.price)}</span>
                        <span className={`block text-[10px] ${!holdActive && left <= 5 ? 'text-[#ff8fb5]' : MUTED}`}>
                          {holdActive ? '\u00A0' : soldOut ? 'Sold out' : left <= 5 ? `Only ${left} left` : '\u00A0'}
                        </span>
                      </div>
                      <div className="flex items-center gap-2" role="group" aria-label={`${t.name} quantity`}>
                        <button
                          type="button"
                          className={STEP}
                          aria-label={`Fewer ${t.name} tickets`}
                          disabled={holdActive || qty <= 0}
                          onClick={() => changeQty(t, -1)}
                        >
                          −
                        </button>
                        <span className="w-4 text-center text-sm font-bold" aria-live="polite">
                          {qty}
                        </span>
                        <button
                          type="button"
                          className={STEP}
                          aria-label={`More ${t.name} tickets`}
                          disabled={holdActive || soldOut}
                          onClick={() => changeQty(t, 1)}
                        >
                          +
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Your booking */}
          <aside className={PANEL} aria-labelledby="booking-h">
            <h2 id="booking-h" className="mb-4 text-lg font-extrabold">
              Your booking
            </h2>

            {lines.length ? (
              <ul className="grid gap-2.5">
                {lines.map((l) => (
                  <li key={l.tier.id} className="flex items-center justify-between text-xs font-bold">
                    <span className="flex items-center gap-2">
                      <span className="h-2 w-2 rounded-full" style={{ background: l.tier.color }} />
                      {l.tier.name} <span className={`font-medium ${MUTED}`}>× {l.qty}</span>
                    </span>
                    <span>{inr(l.qty * l.tier.price)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className={`rounded-lg border border-dashed border-[#2d2955] px-3 py-4 text-center text-xs ${MUTED}`}>
                No tickets yet. Use + on any tier to add them.
              </p>
            )}

            <div className="mt-5 flex items-center justify-between border-t border-[#2d2955] pt-5">
              <span className="text-xs font-bold">
                Total <span className={`font-medium ${MUTED}`}>({totalQty} ticket{totalQty === 1 ? '' : 's'})</span>
              </span>
              <b className="text-[28px] font-extrabold tracking-tight">{inr(total)}</b>
            </div>

            {!holdActive ? (
              <>
                <button
                  type="button"
                  className={`${BTN_HOLD} mt-5`}
                  disabled={busy || totalQty === 0}
                  onClick={holdTickets}
                >
                  Hold tickets
                </button>
                {totalQty > 0 && (
                  <button
                    type="button"
                    onClick={() => setCart(EMPTY_CART)}
                    className={`mt-3 block w-full text-center text-[11px] underline underline-offset-2 hover:text-white ${MUTED}`}
                  >
                    Clear selection
                  </button>
                )}
                {problem ? (
                  <p
                    role="alert"
                    className="mt-4 rounded-lg border border-[rgba(255,107,145,.3)] bg-[rgba(255,107,145,.1)] px-3 py-2 text-[11px] text-[#ff8fb0]"
                  >
                    {problem}
                  </p>
                ) : (
                  <p className={`mt-4 text-center text-[11px] ${MUTED}`}>We hold your tickets for {HOLD_LABEL}</p>
                )}
              </>
            ) : (
              <div className="mt-5 rounded-xl bg-[#0f0d26] p-4">
                <div className="flex items-center justify-between text-[11px]">
                  <span className={MUTED}>{myHeld.length} ticket(s) held</span>
                  <span className="rounded-full bg-[rgba(255,200,87,.12)] px-2 py-1 text-[10px] font-bold text-[#ffc857]">
                    {confirmed ? 'Awaiting payment' : 'On hold'}
                  </span>
                </div>
                <div className="mt-3 flex items-center justify-between text-[11px]">
                  <span className={MUTED}>Time remaining</span>
                  <span className={timerClass}>{mmss(remaining)}</span>
                </div>
                <div className="mt-2 h-1 overflow-hidden rounded-full bg-[#2d2955]">
                  <div
                    className="h-full bg-[#ff4d9d] transition-[width] duration-300 ease-linear"
                    style={{ width: `${Math.min(100, (remaining / HOLD_SECONDS) * 100)}%` }}
                  />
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

        {/* My bookings + refunds */}
        <section className="rounded-2xl bg-[#15122e] px-6 py-5" aria-labelledby="bookings-h">
          <h2 id="bookings-h" className="text-lg font-extrabold">
            My bookings
          </h2>
          {bookings.length ? (
            <ul className="mt-4 grid gap-3">
              {bookings.map((p) => {
                const badge = STATUS_BADGE[p.status];
                const canRefund = refundableIds(p).length > 0;
                const net = p.amount - (p.refundedAmount || 0);
                return (
                  <li key={p.paymentId} className="rounded-xl bg-[#0f0d26] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-mono text-xs font-bold">{p.paymentId}</div>
                        <div className={`mt-0.5 text-[11px] ${MUTED}`}>
                          {when(p.createdAt)} · {methodLabel(p)}
                        </div>
                      </div>
                      <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${badge.cls}`}>{badge.text}</span>
                    </div>

                    <ul className="mt-3 flex flex-wrap gap-1.5">
                      {p.seatIds.map((id) => {
                        const gone = refundedIds(p).includes(id);
                        return (
                          <li
                            key={id}
                            className={`rounded-md px-2 py-1 text-[11px] ${
                              gone ? 'bg-[#1b1838] text-[#7d77aa] line-through' : 'bg-[#2a2366] text-[#e4e0ff]'
                            }`}
                          >
                            {seatLabel(id)}
                            {gone && <span className="ml-1 no-underline">(refunded)</span>}
                          </li>
                        );
                      })}
                    </ul>

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                      <div className="text-xs">
                        <span className={MUTED}>Paid </span>
                        <b>{inr(p.amount)}</b>
                        {(p.refundedAmount || 0) > 0 && (
                          <>
                            <span className={MUTED}> · Refunded </span>
                            <b className="text-[#ff8fb0]">{inr(p.refundedAmount)}</b>
                            <span className={MUTED}> · Net </span>
                            <b>{inr(net)}</b>
                          </>
                        )}
                      </div>
                      {canRefund && (
                        <button
                          type="button"
                          onClick={() => openRefund(p)}
                          className="rounded-lg border border-[#ff6b91] px-3.5 py-2 text-xs font-bold text-[#ff8fb0] transition hover:bg-[rgba(255,107,145,.12)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                        >
                          Request refund
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className={`mt-2 text-xs ${MUTED}`}>
              Tickets you pay for will appear here, and you can request a refund from this list.
            </p>
          )}
        </section>

        {/* Recent activity */}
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

      {/* Payment modal */}
      {payOpen && (
        <div className={MODAL_WRAP} role="dialog" aria-modal="true" aria-label="Payment">
          <div className={MODAL}>
            {payStatus === 'success' && receipt ? (
              <div className="text-center">
                <div className="mx-auto mb-3 grid h-[52px] w-[52px] place-items-center rounded-full bg-[#42e6b5] text-[26px] text-[#05241a]">
                  ✓
                </div>
                <h2 className="text-lg font-bold">Payment successful</h2>
                <p className={`mt-1 text-xs ${MUTED}`}>
                  Your tickets are booked. You can request a refund anytime from My bookings.
                </p>
                <div className="my-4 grid gap-2 text-left">
                  <div className={ROW}><span className={MUTED}>Payment ID</span><b>{receipt.paymentId}</b></div>
                  <div className={ROW}><span className={MUTED}>Amount</span><b>{inr(receipt.amount)}</b></div>
                  <div className={ROW}>
                    <span className={MUTED}>Method</span>
                    <b>{receipt.method === 'card' ? `Card •••• ${receipt.last4}` : 'UPI'}</b>
                  </div>
                  <div className={ROW}>
                    <span className={MUTED}>Tickets</span>
                    <b className="text-right">{receipt.ids.map(seatLabel).join(', ')}</b>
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
                <p className={`mt-1 text-xs ${MUTED}`}>
                  Demo gateway, no real money is charged. Pay <b className="text-white">{inr(total)}</b> for {myHeld.length} ticket(s).
                </p>

                <div className="my-4 flex gap-2">
                  {['card', 'upi'].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setMethod(m)}
                      className={`flex-1 rounded-lg border p-2.5 text-xs font-bold ${
                        method === m
                          ? 'border-transparent bg-[#2d2870] text-white'
                          : 'border-[#2d2955] bg-transparent text-[#a9a3d6]'
                      }`}
                    >
                      {m === 'card' ? 'Card' : 'UPI'}
                    </button>
                  ))}
                </div>

                {method === 'card' ? (
                  <div className="grid gap-2.5">
                    <input className={INPUT} placeholder="Card number (4242 4242 4242 4242)" inputMode="numeric" maxLength={19}
                      aria-label="Card number" value={card.number}
                      onChange={(e) => setCard({ ...card, number: e.target.value.replace(/[^\d ]/g, '') })} />
                    <div className="grid grid-cols-2 gap-2.5">
                      <input className={INPUT} placeholder="MM/YY" aria-label="Expiry" maxLength={5} value={card.exp}
                        onChange={(e) => setCard({ ...card, exp: e.target.value })} />
                      <input className={INPUT} placeholder="CVV" aria-label="CVV" inputMode="numeric" maxLength={3} value={card.cvv}
                        onChange={(e) => setCard({ ...card, cvv: e.target.value.replace(/\D/g, '') })} />
                    </div>
                    <input className={INPUT} placeholder="Name on card" aria-label="Name on card" value={card.name}
                      onChange={(e) => setCard({ ...card, name: e.target.value })} />
                    <small className={`text-[10px] leading-normal ${MUTED}`}>
                      Test cards: any valid number works. 4000 0000 0000 0002 is always declined.
                    </small>
                  </div>
                ) : (
                  <div className="grid gap-2.5">
                    <input className={INPUT} placeholder="UPI ID (name@upi)" aria-label="UPI ID" value={upi}
                      onChange={(e) => setUpi(e.target.value)} />
                    <small className={`text-[10px] leading-normal ${MUTED}`}>
                      Test UPI: any ID works. IDs starting with "fail" are declined.
                    </small>
                  </div>
                )}

                {payMsg && (
                  <div
                    role="alert"
                    className={`mt-3 rounded-lg border px-3 py-2.5 text-xs ${
                      payStatus === 'failed'
                        ? 'border-[rgba(255,107,145,.3)] bg-[rgba(255,107,145,.1)] text-[#ff8fb0]'
                        : 'border-[rgba(255,200,87,.3)] bg-[rgba(255,200,87,.1)] text-[#ffc857]'
                    }`}
                  >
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

      {/* Refund modal */}
      {refundId && (
        <div className={MODAL_WRAP} role="dialog" aria-modal="true" aria-label="Refund tickets">
          <div className={MODAL}>
            {refundStatus === 'success' && refundResult ? (
              <div className="text-center">
                <div className="mx-auto mb-3 grid h-[52px] w-[52px] place-items-center rounded-full bg-[#42e6b5] text-[26px] text-[#05241a]">
                  ✓
                </div>
                <h2 className="text-lg font-bold">Refund issued</h2>
                <p className={`mt-1 text-xs ${MUTED}`}>
                  {refundResult.count} ticket{refundResult.count === 1 ? '' : 's'} went back on sale.
                </p>
                <div className="my-4 grid gap-2 text-left">
                  <div className={ROW}><span className={MUTED}>Payment ID</span><b>{refundResult.paymentId}</b></div>
                  <div className={ROW}><span className={MUTED}>Refunded</span><b>{inr(refundResult.amount)}</b></div>
                  <div className={ROW}><span className={MUTED}>Sent to</span><b>{refundResult.where}</b></div>
                </div>
                <button className={BTN_HOLD} onClick={closeRefund}>Done</button>
              </div>
            ) : refundTarget ? (
              <>
                <h2 className="text-lg font-bold">Request a refund</h2>
                <p className={`mt-1 text-xs ${MUTED}`}>
                  Choose the tickets to refund. They go straight back on sale, and the money returns to{' '}
                  <b className="text-white">{methodLabel(refundTarget)}</b>. Demo gateway, no real money moves.
                </p>

                <ul className="my-4 grid gap-2">
                  {refundableIds(refundTarget).map((id) => (
                    <li key={id}>
                      <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg bg-[#0f0d26] px-3 py-2.5 text-xs">
                        <span className="flex items-center gap-2.5">
                          <input
                            type="checkbox"
                            className="h-4 w-4 accent-[#ff4d9d]"
                            checked={refundSel.includes(id)}
                            disabled={refundStatus === 'processing'}
                            onChange={() => toggleRefundSeat(id)}
                          />
                          <span className="flex items-center gap-2">
                            <span className="h-2 w-2 rounded-full" style={{ background: SEAT[id].tier.color }} />
                            {seatLabel(id)}
                          </span>
                        </span>
                        <b>{inr(SEAT[id].tier.price)}</b>
                      </label>
                    </li>
                  ))}
                </ul>

                <div className="flex items-center justify-between border-t border-[#2d2955] pt-4">
                  <span className="text-xs font-bold">Refund amount</span>
                  <b className="text-2xl font-extrabold tracking-tight">{inr(refundAmount)}</b>
                </div>

                {refundMsg && (
                  <div
                    role="alert"
                    className="mt-3 rounded-lg border border-[rgba(255,107,145,.3)] bg-[rgba(255,107,145,.1)] px-3 py-2.5 text-xs text-[#ff8fb0]"
                  >
                    {refundMsg}
                  </div>
                )}

                <div className="mt-4 flex gap-2.5">
                  <button
                    className={BTN_REFUND}
                    disabled={refundStatus === 'processing' || refundSel.length === 0}
                    onClick={processRefund}
                  >
                    {refundStatus === 'processing' ? 'Refunding…' : `Refund ${inr(refundAmount)}`}
                  </button>
                  <button className={BTN_QUIET} disabled={refundStatus === 'processing'} onClick={closeRefund}>
                    Keep tickets
                  </button>
                </div>
              </>
            ) : (
              <div className="text-center">
                <p className={`text-xs ${MUTED}`}>Nothing left to refund on this booking.</p>
                <button className={`${BTN_HOLD} mt-4`} onClick={closeRefund}>Close</button>
              </div>
            )}
          </div>
        </div>
      )}

      <div
        className={`pointer-events-none fixed bottom-6 right-6 z-40 max-w-[min(360px,calc(100vw-40px))] rounded-xl border border-[#2d2955] bg-[#1d1942] px-4 py-3 text-xs shadow-lg transition duration-200 ${
          toast ? 'translate-y-0 opacity-100' : 'translate-y-2.5 opacity-0'
        }`}
        role="status"
        aria-live="polite"
      >
        {toast}
      </div>
    </div>
  );
}