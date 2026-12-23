import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, newIdempotencyKey } from '../../services/api';
import { DEMO, GRACE_SECONDS, HOLD_SECONDS, MAX_SEATS, SEAT, SEATS } from './cinemaLayout';

const SLOT_ID = Number(import.meta.env.VITE_CINEMA_SLOT_ID || 2);
const HOLD_MS = HOLD_SECONDS * 1000;
const GRACE_MS = GRACE_SECONDS * 1000;
const LOCAL_UID = 'local-session-user';

const newPaymentId = () =>
  `PAY-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`.toUpperCase();

export const graceEnd = (d) => d.holdExpiresAt + (d.retried ? 0 : GRACE_MS);

const isFreeFor = (d, uid, now) =>
  !d || (d.status === 'held' && (d.heldBy === uid || now > graceEnd(d)));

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
  const [uid] = useState(LOCAL_UID);
  const [connected, setConnected] = useState(false);
  const [seatData, setSeatData] = useState({});
  const [selected, setSelected] = useState([]);
  const [now, setNow] = useState(Date.now());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [payState, setPayState] = useState('idle');
  const [receipt, setReceipt] = useState(null);
  const [flash, setFlash] = useState(null);
  const [expired, setExpired] = useState(false);

  const holdRef = useRef(null);
  const holdKeyRef = useRef(newIdempotencyKey('cinema-hold'));
  const payKeyRef = useRef(newIdempotencyKey('cinema-pay'));
  const msgTimer = useRef(null);
  const flashTimer = useRef(null);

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

  const syncSeats = useCallback(async () => {
    try {
      const seats = await api.getSeats(SLOT_ID);
      if (!Array.isArray(seats)) return;
      const mapped = {};
      for (const s of seats) {
        const key = s.label; // backend seat name, e.g. "D5"
        if (!key) continue;
        if (s.status === 'SOLD') mapped[key] = { status: 'sold', soldTo: s.userId || null };
        else if (s.status === 'HELD') {
          mapped[key] = {
            status: 'held',
            heldBy: holdRef.current?.seatIds?.includes(key) ? uid : 'remote',
            holdExpiresAt: holdRef.current?.expiresAt ? Date.parse(holdRef.current.expiresAt) : Date.now() + HOLD_MS,
            retried: Boolean(holdRef.current?.retried),
          };
        }
      }
      setSeatData(mapped);
      setConnected(true);
    } catch {
      setConnected(false);
    }
  }, [uid]);

  // Hold still active after a refresh or page change: take it back so the timer shows again.
  const restoreHold = useCallback(async () => {
    try {
      const holds = await api.activeHolds();
      const mine = holds.find((h) => h.slotId === SLOT_ID && Date.parse(h.expiresAt) > Date.now());
      if (mine && !holdRef.current) {
        holdRef.current = { holdId: mine.holdId, seatIds: mine.seatIds, expiresAt: mine.expiresAt, retried: false };
      }
    } catch {
      // no hold to restore
    }
  }, []);

  useEffect(() => {
    restoreHold().then(syncSeats);
    const poll = setInterval(syncSeats, 5000);
    return () => clearInterval(poll);
  }, [restoreHold, syncSeats]);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, []);

  const stateOf = useCallback(
    (id) => {
      const d = seatData[id];
      if (d?.status === 'sold') return d.soldTo === uid ? 'mine-sold' : 'sold';
      if (d?.status === 'held' && now <= graceEnd(d)) return d.heldBy === uid ? 'mine' : 'held';
      return selected.includes(id) ? 'selected' : 'free';
    },
    [seatData, now, uid, selected]
  );

  const myHeld = useMemo(
    () => SEATS.filter((s) => seatData[s.id]?.status === 'held' && seatData[s.id]?.heldBy === uid).map((s) => s.id),
    [seatData, uid]
  );
  const first = myHeld.length ? seatData[myHeld[0]] : null;
  const expiresAt = first ? Math.min(...myHeld.map((id) => seatData[id].holdExpiresAt)) : 0;
  const endsAt = first ? Math.min(...myHeld.map((id) => graceEnd(seatData[id]))) : 0;
  const retried = Boolean(first?.retried);

  let phase = 'NONE';
  if (myHeld.length && now < expiresAt) phase = 'HELD';
  else if (myHeld.length && now <= endsAt) phase = 'GRACE';
  const secondsLeft =
    phase === 'HELD' ? Math.ceil((expiresAt - now) / 1000) : phase === 'GRACE' ? Math.ceil((endsAt - now) / 1000) : 0;

  let holdStatus = phase;
  if (receipt) holdStatus = 'CONFIRMED';
  else if (payState === 'processing') holdStatus = 'PROCESSING';
  else if (payState === 'failed' && phase !== 'NONE') holdStatus = 'PAYMENT_FAILED';

  useEffect(() => {
    if (!holdRef.current?.holdId || myHeld.length > 0 || phase !== 'NONE' || payState === 'processing') return;
    holdRef.current = null;
    holdKeyRef.current = newIdempotencyKey('cinema-hold');
    setExpired(true);
    setPayState('idle');
  }, [myHeld.length, phase, payState]);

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
    if (activeSectionId && SEAT[id].section.id !== activeSectionId) {
      return notify(`Pick seats in the ${SEAT[id].section.name} section, or switch ticket type.`);
    }
    if (selected.includes(id)) return setSelected(selected.filter((x) => x !== id));
    if (selected.length >= MAX_SEATS) {
      return flashNotice('MAX_SEATS', 'warn', `You can select a maximum of ${MAX_SEATS} seats.`);
    }
    setReceipt(null);
    setExpired(false);
    return setSelected([...selected, id]);
  }

  const clearSelection = () => setSelected([]);
  const pickAgain = () => {
    setExpired(false);
    setReceipt(null);
    setSelected([]);
  };

  const reserve = () =>
    run(async () => {
      if (!selected.length) return;
      const ids = [...selected];
      setExpired(false);
      let created;
      try {
        created = await api.createHold({ slotId: SLOT_ID, quantity: ids.length, seatIds: ids }, holdKeyRef.current);
      } catch (e) {
        if (e.status) holdKeyRef.current = newIdempotencyKey('cinema-hold'); // answered with an error: next try is a new request
        setSelected([]);
        await syncSeats(); // show who took the seat
        throw e;
      }
      const expTs = created?.expiresAt ? Date.parse(created.expiresAt) : Date.now() + HOLD_MS;
      holdRef.current = { holdId: created.holdId, seatIds: ids, expiresAt: created.expiresAt, retried: false };
      setSeatData((prev) => {
        const next = { ...prev };
        ids.forEach((id) => {
          next[id] = { status: 'held', heldBy: uid, holdExpiresAt: expTs, retried: false };
        });
        return next;
      });
      setSelected([]);
      setPayState('idle');
      setReceipt(null);
      payKeyRef.current = newIdempotencyKey('cinema-pay');
      notify(`Seats ${ids.join(', ')} held. Complete payment to confirm.`);
      await syncSeats();
    });

  const retry = () =>
    run(async () => {
      if (!holdRef.current?.holdId || retried) return;
      const nextExp = Date.now() + GRACE_MS;
      holdRef.current = { ...holdRef.current, retried: true };
      setSeatData((prev) => {
        const next = { ...prev };
        myHeld.forEach((id) => {
          if (next[id]) next[id] = { ...next[id], holdExpiresAt: nextExp, retried: true };
        });
        return next;
      });
      notify(`Retry granted: ${GRACE_SECONDS} more seconds to pay.`);
    });

  const release = () =>
    run(async () => {
      if (holdRef.current?.holdId) await api.releaseHold(holdRef.current.holdId);
      holdRef.current = null;
      holdKeyRef.current = newIdempotencyKey('cinema-hold');
      setPayState('idle');
      notify('Hold released. Seats are back on sale.');
      await syncSeats();
    });

  const changeSeats = () => release();

  const pay = (details) =>
    run(async () => {
      if (phase === 'NONE' || !holdRef.current?.holdId) {
        return { ok: false, message: 'Your hold has ended. Please pick seats again.' };
      }
      const check = checkPayment(details);
      if (!check.valid) return { ok: false, message: check.message };

      const ids = [...myHeld];
      const amount = ids.reduce((sum, id) => sum + SEAT[id].section.price, 0);
      const paymentId = newPaymentId();
      setPayState('processing');

      if (!check.ok) {
        setPayState('failed');
        const msg = `${check.reason}. Your seats stay held: retry payment or change seats before the timer ends.`;
        notify(msg);
        return { ok: false, message: msg };
      }

      const payload =
        details.method === 'card'
          ? { holdId: holdRef.current.holdId, method: 'CARD', cardNumber: details.cardNumber.replace(/\s/g, ''), otp: details.otp }
          : { holdId: holdRef.current.holdId, method: 'UPI', upiId: details.upiId.trim(), otp: details.otp };

      let res;
      try {
        res = await api.pay(payload, payKeyRef.current);
      } catch (e) {
        if (e.status) payKeyRef.current = newIdempotencyKey('cinema-pay');
        setPayState('failed'); // never stay stuck on "processing"
        if (e.status === 410) await syncSeats();
        throw e;
      }
      if (res?.status === 'FAILED') {
        payKeyRef.current = newIdempotencyKey('cinema-pay');
        setPayState('failed');
        const msg = `${res.failureReason || 'Payment failed'}. Your seats stay held until the timer ends.`;
        notify(msg);
        return { ok: false, message: msg };
      }
      holdRef.current = null;
      holdKeyRef.current = newIdempotencyKey('cinema-hold');
      setPayState('idle');
      const r = {
        paymentId: res?.gatewayRef || res?.bookingId || paymentId,
        amount: res?.amount ?? amount,
        seats: ids,
        method: details.method,
        last4: check.last4,
      };
      setReceipt(r);
      notify('Payment successful. Enjoy the show!');
      await syncSeats();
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
    notice = {
      kind: 'GRACE',
      tone: 'warn',
      text: `Timer ended. Grace period 0:${String(secondsLeft).padStart(2, '0')} left. You can still ${retried ? 'pay' : 'retry'} before seats are released.`,
    };
  } else if (holdStatus === 'PROCESSING') {
    notice = { kind: 'DELAY', tone: 'warn', text: 'Waiting for OTP / bank confirmation. Timer stays visible.' };
  } else if (expired && phase === 'NONE') {
    notice = { kind: 'EXPIRED', tone: 'error', text: 'Hold expired. Your seats were released.' };
  }
  if (expired && phase === 'NONE' && holdStatus === 'NONE') holdStatus = 'EXPIRED';

  const heldOrSelected = phase !== 'NONE' ? myHeld : selected;
  const total = heldOrSelected.reduce((sum, id) => sum + SEAT[id].section.price, 0);

  return {
    firebaseReady: false,
    connected,
    busy,
    message,
    stateOf,
    selected,
    myHeld,
    heldOrSelected,
    total,
    counts,
    phase,
    holdStatus,
    secondsLeft,
    retried,
    receipt,
    notice,
    toggleSeat,
    clearSelection,
    pickAgain,
    reserve,
    retry,
    release,
    changeSeats,
    pay,
  };
}