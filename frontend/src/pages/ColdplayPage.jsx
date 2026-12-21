// frontend/src/pages/ColdplayPage.jsx  (styled with Tailwind CSS, no separate .css file)
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { collection, doc, onSnapshot, runTransaction, setDoc, updateDoc } from 'firebase/firestore';
import { db, firebaseReady, ensureSignedIn } from '../firebase';

const EVENT_ID = 'coldplay-001';
const MAX_SEATS = 5; // max seats selected / held at a time
const HOLD_SECONDS = 120; // 2 minutes to confirm payment

const EVENT = {
  name: 'Coldplay · Music of the Spheres',
  description:
    'A night of anthems, LED wristbands, confetti and fireworks. Pick your section, grab up to five seats, and confirm payment within two minutes before they go back on sale.',
  photo: '/images/coldplay.jpg', // put the file in frontend/public/images/coldplay.jpg
  date: 'Set your event date',
  venue: 'Set your venue',
};

const TIERS = [
  { id: 'VIP', name: 'VIP Pit', price: 12000, perk: 'Closest to the stage · Standing', rows: ['A', 'B'], cols: 10, color: '#c084fc' },
  { id: 'GLD', name: 'Gold Stand', price: 8000, perk: 'Lower stand · Reserved seating', rows: ['A', 'B', 'C'], cols: 12, color: '#ffc857' },
  { id: 'SLV', name: 'Silver Stand', price: 4500, perk: 'Upper stand · Great view', rows: ['A', 'B', 'C'], cols: 14, color: '#55d6ff' },
  { id: 'GEN', name: 'General', price: 2500, perk: 'Open area · Standard entry', rows: ['A', 'B'], cols: 16, color: '#42e6b5' },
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

// A seat can be taken if it has no record, its hold expired, or the hold is already ours.
const isFree = (d, uid) => !d || (d.status === 'held' && (d.holdExpiresAt <= Date.now() || d.heldBy === uid));

const seatsCol = () => collection(db, 'events', EVENT_ID, 'seats');
const seatRef = (id) => doc(db, 'events', EVENT_ID, 'seats', id);
const payRef = (id) => doc(db, 'events', EVENT_ID, 'payments', id);
const readAll = (tx, ids) => Promise.all(ids.map((id) => tx.get(seatRef(id))));

// Demo gateway test values (like Stripe/Razorpay test mode).
const DECLINE_CARD = '4000000000000002'; // this card is always declined; any other valid card succeeds
const newPaymentId = () => `PAY-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`.toUpperCase();

async function holdSeatsTx(ids, uid, expiresAt) {
  await runTransaction(db, async (tx) => {
    const snaps = await readAll(tx, ids);
    snaps.forEach((s, i) => {
      if (!isFree(s.exists() ? s.data() : null, uid)) throw new Error(`Seat ${ids[i]} was just taken`);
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
const PAGE_BG = {
  background:
    'radial-gradient(ellipse at 12% 0%, rgba(104,80,255,.20), transparent 34%), radial-gradient(ellipse at 88% 8%, rgba(0,208,255,.15), transparent 32%), radial-gradient(ellipse at 50% 100%, rgba(255,83,153,.09), transparent 38%), #090d1c',
};
const PANEL =
  'rounded-2xl border border-[rgba(154,170,255,.2)] bg-gradient-to-br from-[rgba(25,34,66,.97)] to-[rgba(15,24,46,.98)] p-[22px] shadow-[0_18px_50px_rgba(0,0,0,.22)]';
const EYEBROW = 'mb-2.5 text-[11px] font-extrabold uppercase tracking-[1.5px] text-[#55d6ff]';
const DESC = 'mb-4 text-sm leading-relaxed text-[#a6b0cc]';
const HINT = 'mt-1.5 text-xs leading-normal text-[#a6b0cc]';
const CHIP = 'rounded-[9px] border border-[rgba(154,170,255,.2)] bg-[rgba(8,14,26,.4)] px-[11px] py-[7px] text-xs text-[#cfd8ee]';
const EMPTY =
  'my-3 rounded-[11px] border border-dashed border-[rgba(148,163,184,.25)] bg-[rgba(8,14,26,.35)] px-3.5 py-[18px] text-center text-xs text-[#a6b0cc]';
const BTN =
  'flex-auto rounded-[9px] border border-transparent px-3.5 py-[11px] text-xs font-bold transition hover:-translate-y-px disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:translate-y-0';
const BTN_PRIMARY = `${BTN} bg-gradient-to-r from-[#54d9ff] to-[#69a8ff] text-[#07182a]`;
const BTN_SUCCESS = `${BTN} bg-gradient-to-r from-[#42e6b5] to-[#6ee7a8] text-[#06251c]`;
const BTN_QUIET = `${BTN} border-[rgba(154,170,255,.2)] bg-transparent text-[#c4d1e5]`;
const INPUT =
  'w-full rounded-[9px] border border-[rgba(154,170,255,.2)] bg-[#10172c] p-3 text-[13px] text-[#f5f6ff] outline-none focus:border-[#55d6ff]';
const SEL_ITEM =
  'flex justify-between rounded-[9px] border border-[rgba(154,170,255,.2)] bg-[rgba(8,14,26,.4)] px-2.5 py-2 text-xs';

const SEAT_BASE =
  'h-[21px] w-[21px] shrink-0 rounded-b-[4px] rounded-t-[7px] border p-0 text-[9px] transition sm:h-[26px] sm:w-[26px]';
const SEAT_STATE = {
  free: 'text-transparent hover:-translate-y-0.5 hover:bg-white/10 hover:text-[#f5f6ff]',
  selected: 'font-extrabold text-[#0a1020]',
  mine: 'border-[#42e6b5] bg-[#42e6b5] font-extrabold text-[#05241a]',
  held: 'cursor-not-allowed border-[rgba(255,200,87,.5)] bg-[rgba(255,200,87,.18)] text-transparent',
  sold: 'cursor-not-allowed border-[rgba(148,163,184,.25)] bg-[rgba(148,163,184,.18)] text-sm text-[#7d8aa6]',
};

export default function ColdplayPage() {
  const [uid, setUid] = useState(null);
  const [seatData, setSeatData] = useState({});
  const [selected, setSelected] = useState([]);
  const [now, setNow] = useState(Date.now());
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const [log, setLog] = useState([]);
  const [photoOk, setPhotoOk] = useState(true);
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
    setLog((l) => [{ title, detail, time: new Date() }, ...l].slice(0, 50));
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
          (err) => notify(`Live updates failed: ${err.message}`)
        );
      })
      .catch((err) => notify(`Sign-in failed: ${err.message}`));
    return () => {
      cancelled = true;
      unsub();
    };
  }, [notify]);

  // Clock for the countdown.
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, []);

  // Drop selected seats that someone else just took.
  useEffect(() => {
    setSelected((prev) => {
      const next = prev.filter((id) => {
        const d = seatData[id];
        if (!d) return true;
        if (d.status === 'sold') return false;
        return !(d.status === 'held' && d.holdExpiresAt > Date.now() && d.heldBy !== uid);
      });
      return next.length === prev.length ? prev : next;
    });
  }, [seatData, uid]);

  const stateOf = useCallback(
    (id) => {
      const d = seatData[id];
      if (d && d.status === 'sold') return 'sold';
      if (d && d.status === 'held' && d.holdExpiresAt > now) return d.heldBy === uid ? 'mine' : 'held';
      return selected.includes(id) ? 'selected' : 'free';
    },
    [seatData, now, uid, selected]
  );

  // Seats this user has on hold (including ones whose time ran out, so we can clean them up).
  const myHeld = useMemo(
    () => SEATS.filter((s) => seatData[s.id]?.status === 'held' && seatData[s.id]?.heldBy === uid).map((s) => s.id),
    [seatData, uid]
  );
  const holdExpiresAt = myHeld.length ? Math.min(...myHeld.map((id) => seatData[id].holdExpiresAt)) : 0;
  const holdActive = myHeld.length > 0 && holdExpiresAt > now;
  const remaining = holdActive ? Math.ceil((holdExpiresAt - now) / 1000) : 0;

  // Time is up: release the seats back to the pool.
  useEffect(() => {
    if (myHeld.length === 0 || holdActive || expiring.current || !uid) return;
    expiring.current = true;
    releaseSeatsTx(myHeld, uid)
      .then(() => {
        addLog('Hold expired', `${myHeld.length} seat(s) returned to inventory`);
        notify('Time is up. Your seats were released.');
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
      notify(e.message || 'Something went wrong');
    }
    setBusy(false);
  }

  function toggleSeat(id) {
    if (holdActive) return;
    const st = stateOf(id);
    if (st === 'sold' || st === 'held' || st === 'mine') return;
    if (selected.includes(id)) {
      setSelected(selected.filter((x) => x !== id));
    } else if (selected.length >= MAX_SEATS) {
      notify(`You can select at most ${MAX_SEATS} seats at a time.`);
    } else {
      setSelected([...selected, id]);
    }
  }

  const holdSeats = () =>
    run(async () => {
      const ids = [...selected];
      await holdSeatsTx(ids, uid, Date.now() + HOLD_SECONDS * 1000);
      setSelected([]);
      addLog('Seats held', `${ids.join(', ')} · ${HOLD_SECONDS / 60} min to pay`);
      notify(`Seats held. Confirm payment within ${HOLD_SECONDS / 60} minutes.`);
    });

  const releaseHold = () =>
    run(async () => {
      await releaseSeatsTx(myHeld, uid);
      addLog('Hold released', `${myHeld.length} seat(s) back on sale`);
      notify('Hold released.');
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

  // Demo payment gateway: writes a payment record to Firestore, "processes" it, then books the seats.
  // Card details are checked in the browser and NEVER stored; only the last 4 digits are kept.
  async function processPayment(e) {
    e.preventDefault();
    if (!holdActive || payStatus === 'processing') return;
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
        setPayMsg(`${outcome.reason}. Your seats stay held until the timer ends, so you can try another method.`);
        return;
      }
      await completePaymentTx(ids, uid, paymentId);
      addLog('Payment successful', `${paymentId} · ${ids.length} seat(s) · ${inr(amount)}`);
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

  const shownIds = holdActive ? myHeld : selected;
  const total = shownIds.reduce((sum, id) => sum + SEAT[id].tier.price, 0);
  const timerClass = `font-mono text-[22px] font-bold ${remaining <= 20 ? 'text-[#ff6b91]' : 'text-[#55d6ff]'}`;

  if (!firebaseReady) {
    return (
      <div className="min-h-screen font-sans text-[#f5f6ff]" style={PAGE_BG}>
        <main className="mx-auto my-8 w-[min(1220px,calc(100%-40px))]">
          <div className={PANEL}>
            <h2 className="text-lg font-bold">Firebase is not configured</h2>
            <p className={`${DESC} mt-2`}>
              Add VITE_FIREBASE_API_KEY, VITE_FIREBASE_AUTH_DOMAIN, VITE_FIREBASE_PROJECT_ID and VITE_FIREBASE_APP_ID to
              frontend/.env, then restart <code>npm run dev</code>.
            </p>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen font-sans text-[#f5f6ff]" style={PAGE_BG}>
      <main className="mx-auto my-8 mb-[70px] w-[min(1220px,calc(100%-40px))]">
        {/* Photo + description */}
        <section className="mb-[22px] grid grid-cols-1 gap-6 lg:grid-cols-[1fr_1.1fr]">
          <div className="relative min-h-[280px] overflow-hidden rounded-2xl border border-[rgba(154,170,255,.2)] bg-gradient-to-br from-[#176e9c] via-[#5540a6] to-[#c04483] shadow-[0_18px_50px_rgba(0,0,0,.22)]">
            <div className="absolute inset-0 grid place-items-center text-7xl text-white/75">♫</div>
            {photoOk && (
              <img
                src={EVENT.photo}
                alt="Coldplay concert"
                className="absolute inset-0 h-full w-full object-cover"
                onError={() => setPhotoOk(false)}
              />
            )}
          </div>
          <div className={PANEL}>
            <div className={EYEBROW}>Live event · Launch simulation</div>
            <h1 className="mb-3 text-[clamp(26px,3vw,36px)] font-extrabold leading-tight tracking-tight">{EVENT.name}</h1>
            <p className={DESC}>{EVENT.description}</p>
            <div className="flex flex-wrap gap-2">
              <span className={CHIP}>📅 <b className="text-[#f5f6ff]">{EVENT.date}</b></span>
              <span className={CHIP}>📍 <b className="text-[#f5f6ff]">{EVENT.venue}</b></span>
              <span className={CHIP}>🎟 Max <b className="text-[#f5f6ff]">{MAX_SEATS}</b> per booking</span>
              <span className={CHIP}>⏱ <b className="text-[#f5f6ff]">{HOLD_SECONDS / 60} min</b> to pay</span>
              <span className={`${CHIP} border-[rgba(66,230,181,.35)] text-[#42e6b5]`}>
                {uid ? 'Firebase live' : 'Connecting…'}
              </span>
            </div>
          </div>
        </section>

        {/* Ticket types */}
        <section className="mb-[22px] grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4" aria-label="Ticket types">
          {TIERS.map((t) => {
            const seats = SEATS.filter((s) => s.tier === t);
            const free = seats.filter((s) => ['free', 'selected'].includes(stateOf(s.id))).length;
            return (
              <article
                key={t.id}
                className="rounded-2xl border border-t-[3px] border-[rgba(154,170,255,.2)] bg-gradient-to-br from-[rgba(30,39,76,.96)] to-[rgba(17,27,51,.98)] px-[18px] py-4"
                style={{ borderTopColor: t.color }}
              >
                <div className="flex items-center gap-2 text-sm font-extrabold">
                  <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: t.color }} />
                  {t.name}
                </div>
                <div className="mb-0.5 mt-2.5 text-2xl font-extrabold tracking-tight">{inr(t.price)}</div>
                <div className="min-h-8 text-[11px] leading-normal text-[#a6b0cc]">{t.perk}</div>
                <div className="mt-2 text-[11px] text-[#a6b0cc]">
                  <b style={{ color: t.color }}>{free}</b> of {seats.length} seats available
                </div>
              </article>
            );
          })}
        </section>

        <section className="grid grid-cols-1 items-start gap-[18px] lg:grid-cols-[minmax(0,1.5fr)_minmax(300px,1fr)]">
          {/* Seat map */}
          <article className={PANEL}>
            <h2 className="text-lg font-bold">Choose your seats</h2>
            <p className={`${HINT} mb-3.5`}>
              Tap seats to select them. Reserved seats are taken, amber seats are on hold by someone else.
            </p>
            <div className="mx-auto mb-5 w-[70%] rounded-b-[40px] border border-[rgba(154,170,255,.2)] bg-gradient-to-b from-[rgba(104,80,255,.45)] to-[rgba(85,214,255,.08)] p-2.5 text-center text-[11px] font-extrabold tracking-[6px] text-[#d9f5ff]">
              STAGE
            </div>
            {TIERS.map((t) => (
              <div className="mb-[18px]" key={t.id}>
                <div className="mb-2 flex justify-between text-xs font-bold text-[#cfd8ee]">
                  {t.name} <span className="font-semibold text-[#a6b0cc]">{inr(t.price)} each</span>
                </div>
                {t.rows.map((r) => (
                  <div className="mb-[5px] flex items-center justify-center gap-[5px]" key={r}>
                    <span className="w-4 text-center text-[10px] text-[#a6b0cc]">{r}</span>
                    {SEATS.filter((s) => s.tier === t && s.row === r).map((s) => {
                      const st = stateOf(s.id);
                      const style =
                        st === 'free'
                          ? { borderColor: t.color }
                          : st === 'selected'
                            ? { borderColor: t.color, backgroundColor: t.color }
                            : undefined;
                      return (
                        <button
                          key={s.id}
                          type="button"
                          className={`${SEAT_BASE} ${SEAT_STATE[st]}`}
                          style={style}
                          disabled={st === 'sold' || st === 'held' || st === 'mine'}
                          title={`${t.name} ${s.row}${s.num} · ${st === 'sold' ? 'Reserved' : st === 'held' ? 'On hold' : inr(t.price)}`}
                          onClick={() => toggleSeat(s.id)}
                        >
                          {st === 'sold' ? '×' : s.num}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            ))}
            <div className="mt-1.5 flex flex-wrap gap-3.5 text-[11px] text-[#a6b0cc]">
              <span><i className="mr-1.5 inline-block h-3 w-3 rounded border border-[#8aa] align-[-2px]" />Available</span>
              <span><i className="mr-1.5 inline-block h-3 w-3 rounded border border-[#8aa] bg-[#55d6ff] align-[-2px]" />Selected</span>
              <span><i className="mr-1.5 inline-block h-3 w-3 rounded border border-[#42e6b5] bg-[#42e6b5] align-[-2px]" />Your hold</span>
              <span><i className="mr-1.5 inline-block h-3 w-3 rounded border border-[#ffc857] bg-[rgba(255,200,87,.3)] align-[-2px]" />On hold</span>
              <span><i className="mr-1.5 inline-block h-3 w-3 rounded border border-[#8aa] bg-[rgba(148,163,184,.3)] align-[-2px]" />Reserved</span>
            </div>
          </article>

          {/* Booking + ledger */}
          <aside className="grid gap-[18px] lg:sticky lg:top-6">
            <article className={PANEL}>
              <h2 className="text-lg font-bold">Your booking</h2>
              <p className={HINT}>
                Select up to {MAX_SEATS} seats, then hold them to start your {HOLD_SECONDS / 60}-minute payment window.
              </p>
              {shownIds.length ? (
                <div className="my-3 grid max-h-[170px] gap-[7px] overflow-auto">
                  {shownIds.map((id) => (
                    <div className={SEL_ITEM} key={id}>
                      <div>{SEAT[id].tier.name} <span className="text-[#a6b0cc]">· {SEAT[id].row}{SEAT[id].num}</span></div>
                      <b>{inr(SEAT[id].tier.price)}</b>
                    </div>
                  ))}
                </div>
              ) : (
                <div className={EMPTY}>No seats selected yet.</div>
              )}
              <div className="mt-2 flex items-baseline justify-between text-[13px] text-[#a6b0cc]">
                <span>Total</span>
                <b className="text-[22px] text-[#f5f6ff]">{inr(total)}</b>
              </div>

              <div className="mt-3 flex flex-wrap gap-[9px]">
                <button className={BTN_PRIMARY} disabled={busy || holdActive || selected.length === 0} onClick={holdSeats}>
                  Hold seats
                </button>
                <button className={BTN_QUIET} disabled={busy || selected.length === 0} onClick={() => setSelected([])}>
                  Clear
                </button>
              </div>

              {holdActive && (
                <div className="mt-3 rounded-xl border border-[rgba(85,214,255,.3)] bg-gradient-to-br from-[rgba(35,91,125,.23)] to-[rgba(93,59,145,.17)] p-3.5">
                  <div className="flex items-center justify-between text-[11px] text-[#a6b0cc]">
                    <span>{myHeld.length} seat(s) held</span>
                    <span className="rounded-full bg-[rgba(245,189,79,.12)] px-2 py-[5px] text-[10px] font-extrabold text-[#ffc857]">
                      AWAITING PAYMENT
                    </span>
                  </div>
                  <div className="my-3 mb-2 flex items-center justify-between text-[11px] text-[#a6b0cc]">
                    <span>Time remaining</span>
                    <span className={timerClass}>{mmss(remaining)}</span>
                  </div>
                  <div className="h-[5px] overflow-hidden rounded-full bg-[rgba(148,163,184,.14)]">
                    <div
                      className="h-full bg-[#55d6ff] transition-[width] duration-300 ease-linear"
                      style={{ width: `${Math.min(100, (remaining / HOLD_SECONDS) * 100)}%` }}
                    />
                  </div>
                  <div className="mt-3 flex flex-wrap gap-[9px]">
                    <button className={BTN_SUCCESS} disabled={busy} onClick={openPayment}>Pay {inr(total)}</button>
                    <button className={BTN_QUIET} disabled={busy} onClick={releaseHold}>Release</button>
                  </div>
                </div>
              )}
            </article>

            <article className={PANEL}>
              <h2 className="text-lg font-bold">Activity ledger</h2>
              <p className={HINT}>Newest first. Shared seat state lives in Firebase.</p>
              <div className="mt-2.5 grid max-h-[200px] overflow-auto">
                {log.length ? (
                  log.map((l, i) => (
                    <div
                      className="flex justify-between gap-2.5 border-b border-[rgba(154,170,255,.2)] py-[9px] text-[11px] last:border-b-0"
                      key={i}
                    >
                      <div>
                        {l.title}
                        <small className="mt-[3px] block text-[#a6b0cc]">{l.detail}</small>
                      </div>
                      <time className="whitespace-nowrap font-mono text-[10px] text-[#a6b0cc]">
                        {l.time.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                      </time>
                    </div>
                  ))
                ) : (
                  <div className={EMPTY}>No activity yet.</div>
                )}
              </div>
            </article>
          </aside>
        </section>
      </main>

      {/* Payment modal */}
      {payOpen && (
        <div
          className="fixed inset-0 z-30 grid place-items-center bg-[rgba(4,7,18,.72)] p-5 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Payment"
        >
          <div className="max-h-[92vh] w-[min(420px,100%)] overflow-auto rounded-2xl border border-[rgba(154,170,255,.2)] bg-gradient-to-br from-[rgba(25,34,66,.99)] to-[rgba(15,24,46,.99)] p-[22px] shadow-[0_18px_50px_rgba(0,0,0,.22)]">
            {payStatus === 'success' && receipt ? (
              <div className="text-center">
                <div className="mx-auto mb-2.5 grid h-[52px] w-[52px] place-items-center rounded-full bg-[#42e6b5] text-[26px] text-[#05241a]">✓</div>
                <h2 className="text-lg font-bold">Payment successful</h2>
                <p className={HINT}>Your seats are booked. Keep this payment ID for your records.</p>
                <div className="my-3 grid gap-[7px] text-left">
                  <div className={SEL_ITEM}><span className="text-[#a6b0cc]">Payment ID</span><b>{receipt.paymentId}</b></div>
                  <div className={SEL_ITEM}><span className="text-[#a6b0cc]">Amount</span><b>{inr(receipt.amount)}</b></div>
                  <div className={SEL_ITEM}><span className="text-[#a6b0cc]">Method</span><b>{receipt.method === 'card' ? `Card •••• ${receipt.last4}` : 'UPI'}</b></div>
                  <div className={SEL_ITEM}>
                    <span className="text-[#a6b0cc]">Seats</span>
                    <b>{receipt.ids.map((id) => `${SEAT[id].tier.id} ${SEAT[id].row}${SEAT[id].num}`).join(', ')}</b>
                  </div>
                </div>
                <button className={`${BTN_PRIMARY} w-full`} onClick={closePayment}>Done</button>
              </div>
            ) : (
              <form onSubmit={processPayment}>
                <div className="flex items-center justify-between gap-3">
                  <h2 className="text-lg font-bold">Secure payment</h2>
                  <span className={timerClass}>{mmss(remaining)}</span>
                </div>
                <p className={HINT}>
                  Demo gateway, no real money is charged. Pay <b>{inr(total)}</b> for {myHeld.length} seat(s).
                </p>

                <div className="my-3.5 flex gap-2">
                  {['card', 'upi'].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setMethod(m)}
                      className={`flex-1 rounded-[9px] border p-[9px] text-xs font-bold ${
                        method === m
                          ? 'border-transparent bg-gradient-to-r from-[#54d9ff] to-[#69a8ff] text-[#07182a]'
                          : 'border-[rgba(154,170,255,.2)] bg-transparent text-[#a6b0cc]'
                      }`}
                    >
                      {m === 'card' ? 'Card' : 'UPI'}
                    </button>
                  ))}
                </div>

                {method === 'card' ? (
                  <div className="grid gap-2.5">
                    <input className={INPUT} placeholder="Card number (4242 4242 4242 4242)" inputMode="numeric" maxLength={19}
                      value={card.number}
                      onChange={(e) => setCard({ ...card, number: e.target.value.replace(/[^\d ]/g, '') })} />
                    <div className="grid grid-cols-2 gap-2.5">
                      <input className={INPUT} placeholder="MM/YY" maxLength={5} value={card.exp}
                        onChange={(e) => setCard({ ...card, exp: e.target.value })} />
                      <input className={INPUT} placeholder="CVV" inputMode="numeric" maxLength={3} value={card.cvv}
                        onChange={(e) => setCard({ ...card, cvv: e.target.value.replace(/\D/g, '') })} />
                    </div>
                    <input className={INPUT} placeholder="Name on card" value={card.name}
                      onChange={(e) => setCard({ ...card, name: e.target.value })} />
                    <small className="text-[10px] leading-normal text-[#a6b0cc]">
                      Test cards: any valid number works. 4000 0000 0000 0002 is always declined.
                    </small>
                  </div>
                ) : (
                  <div className="grid gap-2.5">
                    <input className={INPUT} placeholder="UPI ID (name@upi)" value={upi} onChange={(e) => setUpi(e.target.value)} />
                    <small className="text-[10px] leading-normal text-[#a6b0cc]">
                      Test UPI: any ID works. IDs starting with "fail" are declined.
                    </small>
                  </div>
                )}

                {payMsg && (
                  <div
                    className={`mt-3 rounded-[9px] border px-3 py-2.5 text-xs ${
                      payStatus === 'failed'
                        ? 'border-[rgba(255,107,145,.3)] bg-[rgba(255,107,145,.1)] text-[#ff6b91]'
                        : 'border-[rgba(255,200,87,.3)] bg-[rgba(255,200,87,.1)] text-[#ffc857]'
                    }`}
                  >
                    {payMsg}
                  </div>
                )}

                <div className="mt-3 flex flex-wrap gap-[9px]">
                  <button className={BTN_SUCCESS} type="submit" disabled={payStatus === 'processing'}>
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
        className={`pointer-events-none fixed bottom-[22px] right-[22px] z-20 max-w-[min(360px,calc(100vw-40px))] rounded-[11px] border border-[rgba(154,170,255,.2)] bg-[#172338] px-4 py-[13px] text-xs shadow-[0_18px_50px_rgba(0,0,0,.22)] transition duration-200 ${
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