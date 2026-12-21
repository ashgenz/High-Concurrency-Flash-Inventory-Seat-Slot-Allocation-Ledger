// All cinema booking logic: live seat state, selection, holds, ghost grace, retry, demo payment.
// Owner: Aliza. Shared seat state lives in Firebase Firestore (same approach as the Coldplay page).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { collection, doc, onSnapshot, runTransaction, setDoc, updateDoc } from 'firebase/firestore';
import { db, firebaseReady, ensureSignedIn } from '../../firebase';
import { DEMO, EVENT_ID, GRACE_SECONDS, HOLD_SECONDS, MAX_SEATS, SEAT, SEATS } from './cinemaLayout';

const HOLD_MS = HOLD_SECONDS * 1000;
const GRACE_MS = GRACE_SECONDS * 1000;

const seatsCol = () => collection(db, 'events', EVENT_ID, 'seats');
const seatRef = (id) => doc(db, 'events', EVENT_ID, 'seats', id);
const payRef = (id) => doc(db, 'events', EVENT_ID, 'payments', id);
const readAll = (tx, ids) => Promise.all(ids.map((id) => tx.get(seatRef(id))));
const newPaymentId = () => `PAY-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`.toUpperCase();

// A hold stays "alive" until its timer ends + the ghost grace (no grace after a retry).
export const graceEnd = (d) => d.holdExpiresAt + (d.retried ? 0 : GRACE_MS);

// Can this user take the seat? Free if: no record, held by me, or someone's hold fully ran out.
const isFreeFor = (d, uid, now) => !d || (d.status === 'held' && (d.heldBy === uid || now > graceEnd(d)));

async function holdSeatsTx(ids, uid) {
  await runTransaction(db, async (tx) => {
    const now = Date.now();
    const snaps = await readAll(tx, ids);
    snaps.forEach((s, i) => {
      if (!isFreeFor(s.exists() ? s.data() : null, uid, now)) throw new Error(`Seat ${ids[i]} was just taken by someone else`);
    });
    ids.forEach((id) => tx.set(seatRef(id), { status: 'held', heldBy: uid, holdExpiresAt: now + HOLD_MS, retried: false }));
  });
}

// One retry during the ghost grace: extends the hold by GRACE_SECONDS.
async function retryHoldTx(ids, uid) {
  await runTransaction(db, async (tx) => {
    const now = Date.now();
    const snaps = await readAll(tx, ids);
    snaps.forEach((s, i) => {
      const d = s.exists() ? s.data() : null;
      if (!d || d.status !== 'held' || d.heldBy !== uid || now > graceEnd(d)) throw new Error(`Your hold on ${ids[i]} has ended`);
      if (d.retried) throw new Error('You already used your retry');
    });
    ids.forEach((id) => tx.update(seatRef(id), { holdExpiresAt: now + GRACE_MS, retried: true }));
  });
}

async function completePaymentTx(ids, uid, paymentId) {
  await runTransaction(db, async (tx) => {
    const now = Date.now();
    const snaps = await readAll(tx, ids);
    snaps.forEach((s, i) => {
      const d = s.exists() ? s.data() : null;
      if (!d || d.status !== 'held' || d.heldBy !== uid || now > graceEnd(d)) {
        throw new Error(`Your hold expired before payment finished (${ids[i]})`);
      }
    });
    ids.forEach((id) => tx.set(seatRef(id), { status: 'sold', soldTo: uid, soldAt: now, paymentId }));
    tx.update(payRef(paymentId), { status: 'success', completedAt: now });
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

// Checks the payment form in the browser. Card details are never stored (only the last 4 digits).
function checkPayment({ method, cardNumber = '', exp = '', cvv = '', upiId = '', otp = '' }) {
  if (method === 'card') {
    const digits = cardNumber.replace(/\s/g, '');
    if (!/^\d{16}$/.test(digits) || !/^(0[1-9]|1[0-2])\/\d{2}$/.test(exp) || !/^\d{3}$/.test(cvv)) {
      return { valid: false, message: 'Enter a 16-digit card number, expiry as MM/YY and a 3-digit CVV.' };
    }
    if (otp !== DEMO.OTP) return { valid: false, message: 'Wrong OTP. (Demo OTP is 123456.)' };
    if (digits === DEMO.DECLINE_CARD) return { valid: true, ok: false, last4: digits.slice(-4), reason: 'Card declined by the bank' };
    return { valid: true, ok: true, last4: digits.slice(-4) };
  }
  if (!/^[\w.-]+@[\w]+$/.test(upiId.trim())) return { valid: false, message: 'Enter a valid UPI ID, e.g. name@upi.' };
  if (otp !== DEMO.OTP) return { valid: false, message: 'Wrong OTP. (Demo OTP is 123456.)' };
  if (upiId.trim().toLowerCase().startsWith(DEMO.FAIL_UPI_PREFIX)) return { valid: true, ok: false, reason: 'UPI payment failed' };
  return { valid: true, ok: true, last4: null };
}

export default function useCinemaSeats() {
  const [uid, setUid] = useState(null);
  const [seatData, setSeatData] = useState({});
  const [selected, setSelected] = useState([]);
  const [now, setNow] = useState(Date.now());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [payState, setPayState] = useState('idle'); // idle | processing | failed
  const [receipt, setReceipt] = useState(null);
  const [flash, setFlash] = useState(null); // short-lived edge-case banner { kind, tone, text }
  const [expired, setExpired] = useState(false);
  const msgTimer = useRef(null);
  const flashTimer = useRef(null);
  const releasing = useRef(false);

  const notify = useCallback((msg) => {
    setMessage(msg);
    clearTimeout(msgTimer.current);
    msgTimer.current = setTimeout(() => setMessage(''), 3500);
  }, []);

  const flashNotice = useCallback((kind, tone, text) => {
    setFlash({ kind, tone, text });
    clearTimeout(flashTimer.current);
    flashTimer.current = setTimeout(() => setFlash(null), 5000);
  }, []);

  // Sign in anonymously, then listen to every seat in real time (other users' holds show instantly).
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
            snap.forEach((d) => { m[d.id] = d.data(); });
            setSeatData(m);
          },
          (err) => notify(`Live updates failed: ${err.message}`)
        );
      })
      .catch((err) => notify(`Sign-in failed: ${err.message}`));
    return () => { cancelled = true; unsub(); };
  }, [notify]);

  // Clock for timers.
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, []);

  // seat state for drawing: free | selected | mine | held | sold
  const stateOf = useCallback(
    (id) => {
      const d = seatData[id];
      if (d?.status === 'sold') return d.soldTo === uid ? 'mine-sold' : 'sold';
      if (d?.status === 'held' && now <= graceEnd(d)) return d.heldBy === uid ? 'mine' : 'held';
      return selected.includes(id) ? 'selected' : 'free';
    },
    [seatData, now, uid, selected]
  );

  // Drop selected seats that someone else just held or bought.
  useEffect(() => {
    const next = selected.filter((id) => isFreeFor(seatData[id], uid, Date.now()) && seatData[id]?.status !== 'sold');
    if (next.length !== selected.length) {
      const lost = selected.filter((id) => !next.includes(id));
      setSelected(next);
      flashNotice('SEAT_TAKEN', 'error', `Seat ${lost.join(', ')} was just taken by another user. Seat map refreshed. Please choose another.`);
    }
  }, [seatData, uid, selected, flashNotice]);

  const myHeld = useMemo(
    () => SEATS.filter((s) => seatData[s.id]?.status === 'held' && seatData[s.id]?.heldBy === uid).map((s) => s.id),
    [seatData, uid]
  );
  const first = myHeld.length ? seatData[myHeld[0]] : null;
  const expiresAt = first ? Math.min(...myHeld.map((id) => seatData[id].holdExpiresAt)) : 0;
  const endsAt = first ? Math.min(...myHeld.map((id) => graceEnd(seatData[id]))) : 0;
  const retried = Boolean(first?.retried);

  // HELD = timer running · GRACE = ghost hold (can still pay / retry once) · NONE = nothing held
  let phase = 'NONE';
  if (myHeld.length && now < expiresAt) phase = 'HELD';
  else if (myHeld.length && now <= endsAt) phase = 'GRACE';
  const secondsLeft = phase === 'HELD' ? Math.ceil((expiresAt - now) / 1000) : phase === 'GRACE' ? Math.ceil((endsAt - now) / 1000) : 0;

  // What the checkout shows.
  let holdStatus = phase;
  if (receipt) holdStatus = 'CONFIRMED';
  else if (payState === 'processing') holdStatus = 'PROCESSING';
  else if (payState === 'failed' && phase !== 'NONE') holdStatus = 'PAYMENT_FAILED';

  // Fully ran out (timer + grace): release seats.
  useEffect(() => {
    if (!uid || myHeld.length === 0 || phase !== 'NONE' || releasing.current || payState === 'processing') return;
    releasing.current = true;
    releaseSeatsTx(myHeld, uid)
      .then(() => { setExpired(true); setPayState('idle'); })
      .catch(() => {})
      .finally(() => { releasing.current = false; });
  }, [uid, myHeld, phase, payState]);

  async function run(fn) {
    if (busy) return undefined;
    setBusy(true);
    try {
      return await fn();
    } catch (e) {
      notify(e.message || 'Something went wrong');
      return { ok: false, message: e.message };
    } finally {
      setBusy(false);
    }
  }

  function toggleSeat(id, activeSectionId) {
    if (phase !== 'NONE') return notify('Finish or release your current hold first.');
    const st = stateOf(id);
    if (st !== 'free' && st !== 'selected') return undefined;
    if (activeSectionId && SEAT[id].section.id !== activeSectionId) return notify(`Pick seats in the ${SEAT[id].section.name} section, or switch ticket type.`);
    if (selected.includes(id)) return setSelected(selected.filter((x) => x !== id));
    if (selected.length >= MAX_SEATS) return flashNotice('MAX_SEATS', 'warn', `You can select a maximum of ${MAX_SEATS} seats.`);
    setReceipt(null);
    setExpired(false);
    return setSelected([...selected, id]);
  }

  const clearSelection = () => setSelected([]);
  const pickAgain = () => { setExpired(false); setReceipt(null); setSelected([]); };

  const reserve = () =>
    run(async () => {
      if (!selected.length) return;
      const ids = [...selected];
      setExpired(false);
      try {
        await holdSeatsTx(ids, uid);
      } catch (e) {
        flashNotice('SEAT_TAKEN', 'error', `${e.message}. Seat map refreshed. Please choose another.`);
        return;
      }
      setSelected([]);
      setPayState('idle');
      setReceipt(null);
      notify(`Seats ${ids.join(', ')} held for ${HOLD_SECONDS / 60} minutes. Complete payment to confirm.`);
    });

  const retry = () =>
    run(async () => {
      await retryHoldTx(myHeld, uid);
      notify(`Retry granted: ${GRACE_SECONDS} more seconds to pay.`);
    });

  const release = () =>
    run(async () => {
      await releaseSeatsTx(myHeld, uid);
      setPayState('idle');
      notify('Hold released. Seats are back on sale.');
    });

  // "Change seats": release the current hold so the user can pick again.
  const changeSeats = () => release();

  // Demo payment gateway. Returns { ok, message } so the checkout UI can show the result.
  const pay = (details) =>
    run(async () => {
      if (phase === 'NONE') return { ok: false, message: 'Your hold has ended. Please pick seats again.' };
      const check = checkPayment(details);
      if (!check.valid) return { ok: false, message: check.message };

      const ids = [...myHeld];
      const amount = ids.reduce((sum, id) => sum + SEAT[id].section.price, 0);
      const paymentId = newPaymentId();
      setPayState('processing');
      await setDoc(payRef(paymentId), {
        paymentId, uid, seatIds: ids, amount, currency: 'INR',
        method: details.method, last4: check.last4, status: 'processing', createdAt: Date.now(),
      });
      await new Promise((r) => setTimeout(r, 1500)); // pretend to talk to the bank

      if (!check.ok) {
        await updateDoc(payRef(paymentId), { status: 'failed', reason: check.reason });
        setPayState('failed');
        const msg = `${check.reason}. Your seats stay held: retry payment or change seats before the timer ends.`;
        notify(msg);
        return { ok: false, message: msg };
      }
      try {
        await completePaymentTx(ids, uid, paymentId);
      } catch (e) {
        await updateDoc(payRef(paymentId), { status: 'failed', reason: e.message }).catch(() => {});
        setPayState('failed');
        throw e;
      }
      setPayState('idle');
      const r = { paymentId, amount, seats: ids, method: details.method, last4: check.last4 };
      setReceipt(r);
      notify('Payment successful. Enjoy the show!');
      return { ok: true, message: 'Payment successful', receipt: r };
    });

  const counts = useMemo(() => {
    const c = {};
    SEATS.forEach((s) => {
      const st = stateOf(s.id);
      c[s.section.id] = c[s.section.id] || { total: 0, available: 0 };
      c[s.section.id].total += 1;
      if (st === 'free' || st === 'selected') c[s.section.id].available += 1;
    });
    return c;
  }, [stateOf]);

  let notice = flash;
  if (phase === 'GRACE') {
    notice = { kind: 'GRACE', tone: 'warn', text: `Timer ended. Grace period 0:${String(secondsLeft).padStart(2, '0')} left. You can still ${retried ? 'pay' : 'retry'} before seats are released.` };
  } else if (holdStatus === 'PROCESSING') {
    notice = { kind: 'DELAY', tone: 'warn', text: 'Waiting for OTP / bank confirmation. Timer stays visible. Retry is allowed during the grace period.' };
  } else if (expired && phase === 'NONE') {
    notice = { kind: 'EXPIRED', tone: 'error', text: 'Hold expired. Your seats were released.' };
  }
  if (expired && phase === 'NONE' && holdStatus === 'NONE') holdStatus = 'EXPIRED';

  const heldOrSelected = phase !== 'NONE' ? myHeld : selected;
  const total = heldOrSelected.reduce((sum, id) => sum + SEAT[id].section.price, 0);

  return {
    firebaseReady, connected: Boolean(uid), busy, message,
    stateOf, selected, myHeld, heldOrSelected, total, counts,
    phase, holdStatus, secondsLeft, retried, receipt, notice,
    toggleSeat, clearSelection, pickAgain, reserve, retry, release, changeSeats, pay,
  };
}
