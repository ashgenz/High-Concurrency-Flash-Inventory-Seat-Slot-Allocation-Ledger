// frontend/src/pages/ColdplayPage.jsx
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { collection, doc, onSnapshot, runTransaction, setDoc, updateDoc } from 'firebase/firestore';
import { db, firebaseReady, ensureSignedIn } from '../firebase';
import './ColdplayPage.css';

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

  const releaseHold = () =>
    run(async () => {
      await releaseSeatsTx(myHeld, uid);
      addLog('Hold released', `${myHeld.length} seat(s) back on sale`);
      notify('Hold released.');
    });

  const shownIds = holdActive ? myHeld : selected;
  const total = shownIds.reduce((sum, id) => sum + SEAT[id].tier.price, 0);

  if (!firebaseReady) {
    return (
      <div className="cp-page">
        <main className="container">
          <div className="panel">
            <h2>Firebase is not configured</h2>
            <p className="desc">
              Add VITE_FIREBASE_API_KEY, VITE_FIREBASE_AUTH_DOMAIN, VITE_FIREBASE_PROJECT_ID and VITE_FIREBASE_APP_ID to
              frontend/.env, then restart <code>npm run dev</code>.
            </p>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="cp-page">
      <main className="container">
        {/* Photo + description */}
        <section className="hero">
          <div className="hero-photo">
            <div className="photo-fallback">♫</div>
            {photoOk && <img src={EVENT.photo} alt="Coldplay concert" onError={() => setPhotoOk(false)} />}
          </div>
          <div className="panel">
            <div className="eyebrow">Live event · Launch simulation</div>
            <h1>{EVENT.name}</h1>
            <p className="desc">{EVENT.description}</p>
            <div className="meta">
              <span className="chip">📅 <b>{EVENT.date}</b></span>
              <span className="chip">📍 <b>{EVENT.venue}</b></span>
              <span className="chip">🎟 Max <b>{MAX_SEATS}</b> per booking</span>
              <span className="chip">⏱ <b>{HOLD_SECONDS / 60} min</b> to pay</span>
              <span className="chip mode">{uid ? 'Firebase live' : 'Connecting…'}</span>
            </div>
          </div>
        </section>

        {/* Ticket types */}
        <section className="tiers" aria-label="Ticket types">
          {TIERS.map((t) => {
            const seats = SEATS.filter((s) => s.tier === t);
            const free = seats.filter((s) => ['free', 'selected'].includes(stateOf(s.id))).length;
            return (
              <article className="tier" key={t.id} style={{ '--tc': t.color }}>
                <div className="tier-name"><span className="tier-dot" />{t.name}</div>
                <div className="tier-price">{inr(t.price)}</div>
                <div className="tier-perk">{t.perk}</div>
                <div className="tier-avail"><b>{free}</b> of {seats.length} seats available</div>
              </article>
            );
          })}
        </section>

        <section className="main-grid">
          {/* Seat map */}
          <article className="panel">
            <div className="panel-heading">
              <div>
                <h2>Choose your seats</h2>
                <p className="panel-description">
                  Tap seats to select them. Reserved seats are taken, amber seats are on hold by someone else.
                </p>
              </div>
            </div>
            <div className="stage">STAGE</div>
            {TIERS.map((t) => (
              <div className="tier-block" key={t.id} style={{ '--tc': t.color }}>
                <div className="tier-title">{t.name} <span>{inr(t.price)} each</span></div>
                {t.rows.map((r) => (
                  <div className="row" key={r}>
                    <span className="row-label">{r}</span>
                    {SEATS.filter((s) => s.tier === t && s.row === r).map((s) => {
                      const st = stateOf(s.id);
                      return (
                        <button
                          key={s.id}
                          type="button"
                          className={`seat ${st}`}
                          disabled={st === 'sold' || st === 'held' || st === 'mine'}
                          title={`${t.name} ${s.row}${s.num} · ${st === 'sold' ? 'Reserved' : st === 'held' ? 'On hold' : inr(t.price)}`}
                          onClick={() => toggleSeat(s.id)}
                        >
                          {s.num}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            ))}
            <div className="legend">
              <span><i style={{ background: 'transparent' }} />Available</span>
              <span><i style={{ background: '#55d6ff' }} />Selected</span>
              <span><i style={{ background: '#42e6b5' }} />Your hold</span>
              <span><i style={{ background: 'rgba(255,200,87,.3)', borderColor: '#ffc857' }} />On hold</span>
              <span><i style={{ background: 'rgba(148,163,184,.3)' }} />Reserved</span>
            </div>
          </article>

          {/* Booking + ledger */}
          <aside className="side">
            <article className="panel">
              <h2>Your booking</h2>
              <p className="panel-description">
                Select up to {MAX_SEATS} seats, then hold them to start your {HOLD_SECONDS / 60}-minute payment window.
              </p>
              {shownIds.length ? (
                <div className="sel-list">
                  {shownIds.map((id) => (
                    <div className="sel-item" key={id}>
                      <div>{SEAT[id].tier.name} <span>· {SEAT[id].row}{SEAT[id].num}</span></div>
                      <b>{inr(SEAT[id].tier.price)}</b>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="empty">No seats selected yet.</div>
              )}
              <div className="total"><span>Total</span><b>{inr(total)}</b></div>

              <div className="btn-row">
                <button className="btn btn-primary" disabled={busy || holdActive || selected.length === 0} onClick={holdSeats}>
                  Hold seats
                </button>
                <button className="btn btn-quiet" disabled={busy || selected.length === 0} onClick={() => setSelected([])}>
                  Clear
                </button>
              </div>

              {holdActive && (
                <div className="hold-card">
                  <div className="hold-top">
                    <span>{myHeld.length} seat(s) held</span>
                    <span className="status-pill">AWAITING PAYMENT</span>
                  </div>
                  <div className="timer-row">
                    <span>Time remaining</span>
                    <span className={`timer ${remaining <= 20 ? 'low' : ''}`}>{mmss(remaining)}</span>
                  </div>
                  <div className="track">
                    <div className="bar" style={{ width: `${Math.min(100, (remaining / HOLD_SECONDS) * 100)}%` }} />
                  </div>
                  <div className="btn-row">
                    <button className="btn btn-success" disabled={busy} onClick={openPayment}>Pay {inr(total)}</button>
                    <button className="btn btn-quiet" disabled={busy} onClick={releaseHold}>Release</button>
                  </div>
                </div>
              )}
            </article>

            <article className="panel">
              <h2>Activity ledger</h2>
              <p className="panel-description">Newest first. Shared seat state lives in Firebase.</p>
              <div className="ledger">
                {log.length ? (
                  log.map((l, i) => (
                    <div className="log" key={i}>
                      <div>{l.title}<small>{l.detail}</small></div>
                      <time>{l.time.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</time>
                    </div>
                  ))
                ) : (
                  <div className="empty">No activity yet.</div>
                )}
              </div>
            </article>
          </aside>
        </section>
      </main>
      {payOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Payment">
          <div className="modal">
            {payStatus === 'success' && receipt ? (
              <div className="receipt">
                <div className="receipt-icon">✓</div>
                <h2>Payment successful</h2>
                <p className="panel-description">Your seats are booked. Keep this payment ID for your records.</p>
                <div className="sel-list">
                  <div className="sel-item"><span>Payment ID</span><b>{receipt.paymentId}</b></div>
                  <div className="sel-item"><span>Amount</span><b>{inr(receipt.amount)}</b></div>
                  <div className="sel-item"><span>Method</span><b>{receipt.method === 'card' ? `Card •••• ${receipt.last4}` : 'UPI'}</b></div>
                  <div className="sel-item"><span>Seats</span><b>{receipt.ids.map((id) => `${SEAT[id].tier.id} ${SEAT[id].row}${SEAT[id].num}`).join(', ')}</b></div>
                </div>
                <button className="btn btn-primary" onClick={closePayment}>Done</button>
              </div>
            ) : (
              <form onSubmit={processPayment}>
                <div className="modal-head">
                  <h2>Secure payment</h2>
                  <span className={`timer ${remaining <= 20 ? 'low' : ''}`}>{mmss(remaining)}</span>
                </div>
                <p className="panel-description">
                  Demo gateway, no real money is charged. Pay <b>{inr(total)}</b> for {myHeld.length} seat(s).
                </p>

                <div className="tabs">
                  <button type="button" className={`tab ${method === 'card' ? 'on' : ''}`} onClick={() => setMethod('card')}>Card</button>
                  <button type="button" className={`tab ${method === 'upi' ? 'on' : ''}`} onClick={() => setMethod('upi')}>UPI</button>
                </div>

                {method === 'card' ? (
                  <div className="fields">
                    <input className="input" placeholder="Card number (4242 4242 4242 4242)" inputMode="numeric" maxLength={19}
                      value={card.number}
                      onChange={(e) => setCard({ ...card, number: e.target.value.replace(/[^\d ]/g, '') })} />
                    <div className="two">
                      <input className="input" placeholder="MM/YY" maxLength={5} value={card.exp}
                        onChange={(e) => setCard({ ...card, exp: e.target.value })} />
                      <input className="input" placeholder="CVV" inputMode="numeric" maxLength={3} value={card.cvv}
                        onChange={(e) => setCard({ ...card, cvv: e.target.value.replace(/\D/g, '') })} />
                    </div>
                    <input className="input" placeholder="Name on card" value={card.name}
                      onChange={(e) => setCard({ ...card, name: e.target.value })} />
                    <small className="hint">Test cards: any valid number works. 4000 0000 0000 0002 is always declined.</small>
                  </div>
                ) : (
                  <div className="fields">
                    <input className="input" placeholder="UPI ID (name@upi)" value={upi} onChange={(e) => setUpi(e.target.value)} />
                    <small className="hint">Test UPI: any ID works. IDs starting with "fail" are declined.</small>
                  </div>
                )}

                {payMsg && <div className={`pay-msg ${payStatus === 'failed' ? 'bad' : ''}`}>{payMsg}</div>}

                <div className="btn-row">
                  <button className="btn btn-success" type="submit" disabled={payStatus === 'processing'}>
                    {payStatus === 'processing' ? 'Processing…' : `Pay ${inr(total)}`}
                  </button>
                  <button className="btn btn-quiet" type="button" disabled={payStatus === 'processing'} onClick={closePayment}>
                    Cancel
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
      <div className={`toast ${toast ? 'show' : ''}`} role="status" aria-live="polite">{toast}</div>
    </div>
  );
}
