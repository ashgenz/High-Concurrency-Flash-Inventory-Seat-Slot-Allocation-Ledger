// frontend/src/pages/ColdplayPage.jsx  (styled with Tailwind CSS, no separate .css file)
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { collection, doc, onSnapshot, runTransaction, setDoc, updateDoc } from 'firebase/firestore';
import { db, firebaseReady, ensureSignedIn } from '../firebase';

const EVENT_ID = 'coldplay-001';
const MAX_SEATS = 5; // max tickets per booking
const HOLD_SECONDS = 150; // 2 min 30 sec to pay
const HOLD_LABEL = '2 min 30 sec';

const EVENT = {
  name: 'Coldplay',
  subtitle: 'Music of the Spheres',
  tagline: 'A breathtaking journey through music, light and love.',
  date: 'Sat, 24 Jan 2026, 7:00 PM',
  city: 'New Delhi',
};

const NAV = ['Home', 'Events', 'Analytics', 'Settings', 'Profile'];

// Tickets are still stored as individual seats in Firestore (so two people can never get the same one),
// but the buyer only picks a ticket type and a quantity. Seats are assigned automatically.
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

// A seat can be taken if it has no record, its hold expired, or the hold is already ours.
const isFree = (d, uid) => !d || (d.status === 'held' && (d.holdExpiresAt <= Date.now() || d.heldBy === uid));

const seatsCol = () => collection(db, 'events', EVENT_ID, 'seats');
const seatRef = (id) => doc(db, 'events', EVENT_ID, 'seats', id);
const payRef = (id) => doc(db, 'events', EVENT_ID, 'payments', id);
const readAll = (tx, ids) => Promise.all(ids.map((id) => tx.get(seatRef(id))));

// Demo gateway test values (like Stripe/Razorpay test mode).
const DECLINE_CARD = '4000000000000002'; // always declined; any other valid card succeeds
const newPaymentId = () => `PAY-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`.toUpperCase();

async function holdSeatsTx(ids, uid, expiresAt) {
  await runTransaction(db, async (tx) => {
    const snaps = await readAll(tx, ids);
    snaps.forEach((s) => {
      if (!isFree(s.exists() ? s.data() : null, uid)) throw new Error('Those tickets were just taken. Please try again.');
    });
    ids.forEach((id) => tx.set(seatRef(id), { status: 'held', heldBy: uid, holdExpiresAt: expiresAt }));
  });
}

// Payment succeeded: mark the seats sold and the payment record successful in ONE transaction.
async function completePaymentTx(ids, uid, paymentId) {
  await runTransaction(db, async (tx) => {
    const snaps = await readAll(tx, ids);
    snaps.forEach((s, i) => {
      const d = s.exists() ? s.data() : null;
      if (!d || d.status !== 'held' || d.heldBy !== uid || d.holdExpiresAt <= Date.now()) {
        throw new Error(`Your hold expired before payment finished (${ids[i]})`);
      }
    });
    ids.forEach((id) => tx.set(seatRef(id), { status: 'sold', soldTo: uid, soldAt: Date.now(), paymentId }));
    tx.update(payRef(paymentId), { status: 'success', completedAt: Date.now() });
  });
}

async function releaseSeatsTx(ids, uid) {
  await runTransaction(db, async (tx) => {
    const snaps = await readAll(tx, ids);
    snaps.forEach((s, i) => {
      const d = s.exists() ? s.data() : null;
      if (d && d.status === 'held' && d.heldBy === uid) tx.delete(seatRef(ids[i]));
    });
  });
}

/* ------------------------- Tailwind class presets ------------------------- */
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
  const [uid, setUid] = useState(null);
  const [seatData, setSeatData] = useState({});
  const [tierId, setTierId] = useState(TIERS[0].id);
  const [qty, setQty] = useState(1);
  const [now, setNow] = useState(Date.now());
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const [log, setLog] = useState([]);
  const [showAll, setShowAll] = useState(false);
  const [problem, setProblem] = useState(''); // persistent error shown under the Hold button
  const [confirmedHold, setConfirmedHold] = useState(0); // expiry time of the hold the user confirmed
  // payment gateway (demo) state
  const [payOpen, setPayOpen] = useState(false);
  const [payStatus, setPayStatus] = useState('idle'); // idle | processing | success | failed
  const [payMsg, setPayMsg] = useState('');
  const [method, setMethod] = useState('card');
  const [card, setCard] = useState({ number: '', exp: '', cvv: '', name: '' });
  const [upi, setUpi] = useState('');
  const [receipt, setReceipt] = useState(null);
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

  // Sign in anonymously, then listen to all seats in real time.
  useEffect(() => {
    if (!firebaseReady) return undefined;
    let cancelled = false;
    let unsub = () => {};
    ensureSignedIn()
      .then((id) => {
        if (cancelled) return;
        setUid(id);
        unsub = onSnapshot(
          seatsCol(),
          (snap) => {
            const m = {};
            snap.forEach((d) => {
              m[d.id] = d.data();
            });
            setSeatData(m);
          },
          (err) => {
            console.error('Firestore listen error:', err);
            setProblem(`Live updates failed: ${err.message}. Check your Firestore security rules.`);
          }
        );
      })
      .catch((err) => {
        console.error('Sign-in error:', err);
        setProblem(`Sign-in failed: ${err.message}. Enable Anonymous sign-in in Firebase Authentication.`);
      });
    return () => {
      cancelled = true;
      unsub();
    };
  }, [notify]);

  // Clock for the countdown and "x mins ago" labels.
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, []);

  // Seats still available to this user right now (not sold, not held by someone else).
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

  // Seats this user has on hold (including ones whose time ran out, so we can clean them up).
  const myHeld = useMemo(
    () => SEATS.filter((s) => seatData[s.id]?.status === 'held' && seatData[s.id]?.heldBy === uid).map((s) => s.id),
    [seatData, uid]
  );
  const holdExpiresAt = myHeld.length ? Math.min(...myHeld.map((id) => seatData[id].holdExpiresAt)) : 0;
  const holdActive = myHeld.length > 0 && holdExpiresAt > now;
  const remaining = holdActive ? Math.ceil((holdExpiresAt - now) / 1000) : 0;
  const confirmed = holdActive && confirmedHold === holdExpiresAt;

  // While a hold is active, the booking panel shows the held tickets instead of the picker.
  const activeTier = holdActive ? SEAT[myHeld[0]].tier : TIERS.find((t) => t.id === tierId);
  const shownQty = holdActive ? myHeld.length : qty;
  const total = activeTier.price * shownQty;
  const available = (tid) => freeSeatsOf(tid).length;
  const maxQty = Math.max(1, Math.min(MAX_SEATS, available(tierId)));

  // Keep quantity within what is actually available.
  useEffect(() => {
    setQty((q) => Math.min(q, maxQty));
  }, [maxQty]);

  // Time is up: release the seats back to the pool.
  useEffect(() => {
    if (myHeld.length === 0 || holdActive || expiring.current || !uid) return;
    expiring.current = true;
    releaseSeatsTx(myHeld, uid)
      .then(() => {
        addLog('Hold expired', `${myHeld.length} ticket(s) returned to inventory`);
        notify('Time is up. Your tickets were released.');
      })
      .catch(() => {})
      .finally(() => {
        expiring.current = false;
      });
  }, [myHeld, holdActive, uid, addLog, notify]);

  // If the hold runs out while the payment form is open, close it.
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
      const t = TIERS.find((x) => x.id === tierId);
      const pick = freeSeatsOf(tierId)
        .slice(0, qty)
        .map((s) => s.id);
      if (pick.length < qty) throw new Error(`Only ${pick.length} ${t.name} ticket(s) left.`);
      await holdSeatsTx(pick, uid, Date.now() + HOLD_SECONDS * 1000);
      setProblem('');
      addLog(`${t.name}, ${qty} ticket${qty > 1 ? 's' : ''}, ${inr(t.price * qty)}`, `Held for ${HOLD_LABEL}`);
      notify(`Tickets held for ${HOLD_LABEL}. Confirm your booking.`);
    });

  const releaseHold = () =>
    run(async () => {
      await releaseSeatsTx(myHeld, uid);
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

  // Demo payment gateway: writes a payment record to Firestore, "processes" it, then books the seats.
  // Card details are checked in the browser and NEVER stored; only the last 4 digits are kept.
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
      await setDoc(payRef(paymentId), {
        paymentId,
        uid,
        seatIds: ids,
        amount,
        currency: 'INR',
        method,
        last4: method === 'card' ? digits.slice(-4) : null,
        status: 'processing',
        createdAt: Date.now(),
      });
      await new Promise((r) => setTimeout(r, 1500)); // pretend to talk to a bank
      if (!outcome.ok) {
        await updateDoc(payRef(paymentId), { status: 'failed', reason: outcome.reason });
        addLog('Payment failed', `${paymentId} · ${outcome.reason}`);
        setPayStatus('failed');
        setPayMsg(`${outcome.reason}. Your tickets stay held until the timer ends, so you can try another method.`);
        return;
      }
      await completePaymentTx(ids, uid, paymentId);
      addLog('Payment successful', `${paymentId} · ${ids.length} ticket(s) · ${inr(amount)}`);
      setReceipt({ paymentId, amount, ids, method, last4: digits.slice(-4) });
      setPayStatus('success');
      setCard({ number: '', exp: '', cvv: '', name: '' });
      setUpi('');
    } catch (err) {
      try {
        await updateDoc(payRef(paymentId), { status: 'failed', reason: err.message });
      } catch {
        /* ignore */
      }
      addLog('Payment failed', `${paymentId} · ${err.message}`);
      setPayStatus('failed');
      setPayMsg(err.message);
    }
  }

  const timerClass = `font-mono text-xl font-bold ${remaining <= 20 ? 'text-[#ff6b91]' : 'text-[#8fd8ff]'}`;
  const activity = showAll ? log : log.slice(0, 1);

  if (!firebaseReady) {
    return (
      <div className={PAGE} style={FONT}>
        <main className="mx-auto w-[min(1100px,calc(100%-40px))] py-8">
          <div className={PANEL}>
            <h2 className="text-lg font-bold">Firebase is not configured</h2>
            <p className={`${MUTED} mt-2 text-sm leading-relaxed`}>
              Add VITE_FIREBASE_API_KEY, VITE_FIREBASE_AUTH_DOMAIN, VITE_FIREBASE_PROJECT_ID and VITE_FIREBASE_APP_ID to
              frontend/.env, then restart <code>npm run dev</code>.
            </p>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className={PAGE} style={FONT}>
      {/* Header */}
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
              background:
                'radial-gradient(circle at 30% 28%, #8ff3ff 0%, #6f7cff 32%, #8b4dff 58%, #ff4d9d 100%)',
              boxShadow: '0 0 80px rgba(139,77,255,.45)',
            }}
          />
        </section>

        <div className="grid items-start gap-5 lg:grid-cols-[1.75fr_1fr]">
          {/* Choose your ticket */}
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
                    className={`rounded-xl border p-4 text-left transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#8fd8ff] disabled:cursor-not-allowed ${
                      picked
                        ? 'border-[#4b3fc4] bg-[#2a2366]'
                        : 'border-transparent bg-[#0f0d26] hover:border-[#2d2955]'
                    } ${soldOut ? 'opacity-50' : ''}`}
                  >
                    <span className="mb-3 block h-1 w-6 rounded-full" style={{ background: t.color }} />
                    <span className="block text-sm font-bold">{t.name}</span>
                    <span className={`mt-1 block min-h-8 text-[11px] leading-snug ${MUTED}`}>{t.perk}</span>
                    <span className="mt-2 flex items-baseline justify-between">
                      <span className="text-xl font-extrabold tracking-tight">{inr(t.price)}</span>
                      <span className={`text-[10px] ${left <= 5 ? 'text-[#ff8fb5]' : MUTED}`}>
                        {soldOut ? 'Sold out' : left <= 5 ? `Only ${left} left` : ''}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Your booking */}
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
                aria-label="Fewer tickets"
                disabled={holdActive || qty <= 1}
                onClick={() => setQty((q) => Math.max(1, q - 1))}
              >
                −
              </button>
              <span className="text-base font-bold" aria-live="polite">
                {shownQty}
              </span>
              <button
                type="button"
                className={STEP}
                aria-label="More tickets"
                disabled={holdActive || qty >= maxQty}
                onClick={() => {
                  if (qty >= MAX_SEATS) notify(`You can book at most ${MAX_SEATS} tickets at a time.`);
                  else setQty((q) => Math.min(maxQty, q + 1));
                }}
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
                <button
                  type="button"
                  className={`${BTN_HOLD} mt-5`}
                  disabled={busy || !uid || available(tierId) === 0}
                  onClick={holdTickets}
                >
                  Hold tickets
                </button>
                {problem ? (
                  <p role="alert" className="mt-4 rounded-lg border border-[rgba(255,107,145,.3)] bg-[rgba(255,107,145,.1)] px-3 py-2 text-[11px] text-[#ff8fb0]">
                    {problem}
                  </p>
                ) : !uid ? (
                  <p className={`mt-4 text-center text-[11px] ${MUTED}`}>Connecting to Firebase…</p>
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
        <div
          className="fixed inset-0 z-30 grid place-items-center bg-[rgba(5,4,18,.78)] p-5 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Payment"
        >
          <div className="max-h-[92vh] w-[min(420px,100%)] overflow-auto rounded-2xl border border-[#2d2955] bg-[#15122e] p-6">
            {payStatus === 'success' && receipt ? (
              <div className="text-center">
                <div className="mx-auto mb-3 grid h-[52px] w-[52px] place-items-center rounded-full bg-[#42e6b5] text-[26px] text-[#05241a]">
                  ✓
                </div>
                <h2 className="text-lg font-bold">Payment successful</h2>
                <p className={`mt-1 text-xs ${MUTED}`}>Your tickets are booked. Keep this payment ID for your records.</p>
                <div className="my-4 grid gap-2 text-left">
                  <div className={ROW}><span className={MUTED}>Payment ID</span><b>{receipt.paymentId}</b></div>
                  <div className={ROW}><span className={MUTED}>Amount</span><b>{inr(receipt.amount)}</b></div>
                  <div className={ROW}>
                    <span className={MUTED}>Method</span>
                    <b>{receipt.method === 'card' ? `Card •••• ${receipt.last4}` : 'UPI'}</b>
                  </div>
                  <div className={ROW}>
                    <span className={MUTED}>Seats</span>
                    <b className="text-right">
                      {receipt.ids.map((id) => `${SEAT[id].tier.id} ${SEAT[id].row}${SEAT[id].num}`).join(', ')}
                    </b>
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