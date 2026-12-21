// TEMPORARY stand-ins for Isha's components so the page works before her PR is merged.
// Owner: Aliza. Isha's PR replaces these: she switches the marked import block in pages/CinemaPage.jsx
// to her real components and deletes this file.
import React, { useState } from 'react';
import { UI, inr } from './cinemaLayout';

export const MOVIE_PLACEHOLDER = {
  title: 'Interstellar Rush',
  genres: ['Sci-Fi'],
  languages: ['Hindi', 'English'],
  format: 'IMAX',
  poster: '',
  trailerUrl: '',
  trailerLength: '2:34',
  showTime: new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString(),
  duration: '2h 48m',
  rating: 8.6,
  certificate: 'UA',
  description: 'Placeholder. Isha’s MovieInfo + cinemaData.js replace this.',
};

export function MovieInfo({ movie }) {
  return (
    <div className={UI.PANEL}>
      <div className="mb-3 flex h-44 items-end rounded-lg bg-gradient-to-br from-indigo-900 to-slate-900 p-3">
        <div>
          <div className="text-xl font-extrabold">{movie.title}</div>
          <div className={UI.HINT}>placeholder · MovieInfo (Isha)</div>
        </div>
      </div>
      <p className={UI.DESC}>{movie.description}</p>
    </div>
  );
}

export function TicketTypeSelector({ types, selected, onChange, disabled }) {
  return (
    <div className={UI.PANEL}>
      <div className={`${UI.TITLE} mb-3`}>Choose ticket type</div>
      <div className="flex flex-col gap-2">
        {[...types].sort((a, b) => b.price - a.price).map((t) => (
          <button
            key={t.id}
            type="button"
            disabled={disabled}
            onClick={() => onChange(t.id)}
            className={`flex items-center justify-between rounded-lg border px-3 py-2.5 text-left text-[13px] disabled:opacity-50 ${
              selected === t.id ? 'border-indigo-400 bg-indigo-500/15' : 'border-slate-700'
            }`}
          >
            <span>{t.name}</span>
            <b>{inr(t.price)}</b>
          </button>
        ))}
      </div>
    </div>
  );
}

export function CheckoutPanel({ ticketType, seats, total, holdStatus, receipt, busy, canReserve, onReserve, onPay, onChangeSeats }) {
  const [pay, setPay] = useState('');
  const [otp, setOtp] = useState('');
  const [msg, setMsg] = useState('');
  const held = ['HELD', 'GRACE', 'PAYMENT_FAILED', 'PROCESSING'].includes(holdStatus);
  const submit = async () => {
    const card = pay.replace(/\s/g, '');
    const details = /^\d{16}$/.test(card)
      ? { method: 'card', cardNumber: card, exp: '12/30', cvv: '123', otp }
      : { method: 'upi', upiId: pay, otp };
    const r = await onPay(details);
    setMsg(r?.message || '');
  };
  return (
    <div className={UI.PANEL}>
      <div className={`${UI.TITLE} mb-3`}>Checkout · placeholder</div>
      <p className="text-[13px]">{ticketType?.name} · {seats.join(', ') || '—'} · <b>{inr(total)}</b></p>
      {holdStatus === 'CONFIRMED' && receipt && <p className="mt-2 text-[12px] text-emerald-300">Booked {receipt.seats.join(', ')} · {receipt.paymentId}</p>}
      {held && (
        <div className="mt-3 flex flex-col gap-2">
          <input className={UI.INPUT} placeholder="UPI ID / Demo card" value={pay} onChange={(e) => setPay(e.target.value)} />
          <input className={UI.INPUT} placeholder="OTP (demo 123456)" value={otp} onChange={(e) => setOtp(e.target.value)} />
        </div>
      )}
      {msg && <p className="mt-2 text-[12px] text-amber-300">{msg}</p>}
      <div className="mt-3 flex flex-col gap-2">
        <button type="button" className={`${UI.BTN} ${UI.BTN_PRIMARY}`} disabled={!canReserve || busy} onClick={onReserve}>Reserve seats</button>
        <button type="button" className={`${UI.BTN} ${UI.BTN_SUCCESS}`} disabled={!held || busy} onClick={submit}>Pay {inr(total)}</button>
        <button type="button" className={`${UI.BTN} ${UI.BTN_OUTLINE}`} disabled={!held || busy} onClick={onChangeSeats}>Change seats</button>
      </div>
    </div>
  );
}

export function RefundPolicy() {
  return (
    <div className={UI.PANEL}>
      <div className={`${UI.TITLE} mb-2`}>Refund policy · placeholder</div>
      <p className={UI.DESC}>80% early · 75% closer to showtime · no refund within 1 hour.</p>
    </div>
  );
}
