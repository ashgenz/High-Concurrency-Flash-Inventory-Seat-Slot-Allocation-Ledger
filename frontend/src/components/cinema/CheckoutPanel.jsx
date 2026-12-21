import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Info,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { MOVIE_DATA, TICKET_TYPES } from "./cinemaData";

const OTP_LENGTH = 6;
const DEMO_BOOKING_ID = "FL-48213";
const emptyOtp = () => Array(OTP_LENGTH).fill("");
const formatINR = (n) => `₹${Number(n || 0).toLocaleString("en-IN")}`;

const STATUS_BADGE = {
  NONE: { label: "No seats held", cls: "bg-slate-800 text-slate-400" },
  HELD: { label: "Seats held", cls: "bg-indigo-500/15 text-indigo-300" },
  GRACE: { label: "Grace period", cls: "bg-amber-500/15 text-amber-300" },
  PAYMENT_FAILED: { label: "Payment failed", cls: "bg-rose-500/15 text-rose-300" },
  CONFIRMED: { label: "Confirmed", cls: "bg-emerald-500/15 text-emerald-300" },
  EXPIRED: { label: "Expired", cls: "bg-rose-500/15 text-rose-300" },
};

function SummaryRow({ label, value }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-dashed border-slate-800 py-2 text-sm">
      <span className="text-slate-400">{label}</span>
      <span className="text-right font-semibold text-white">{value}</span>
    </div>
  );
}

export default function CheckoutPanel({
  seats = [],
  ticketType,
  total = 0,
  holdStatus = "NONE",
  receipt,
  onPay,
  onChangeSeats,
}) {
  const [upi, setUpi] = useState("");
  const [otp, setOtp] = useState(emptyOtp);
  const inputsRef = useRef([]);

  const ticketLabel =
    TICKET_TYPES.find((t) => t.id === ticketType)?.name ?? ticketType ?? "—";
  const seatsLabel = seats.length ? seats.join(", ") : "No seats selected";
  const badge = STATUS_BADGE[holdStatus] ?? STATUS_BADGE.NONE;

  const isRetry = holdStatus === "GRACE" || holdStatus === "PAYMENT_FAILED";
  const showForm = !["CONFIRMED", "EXPIRED"].includes(holdStatus);
  const inputsDisabled = holdStatus === "NONE" || seats.length === 0;
  const otpComplete = otp.every(Boolean);
  const canPay = !inputsDisabled && otpComplete && upi.trim().length > 0;

  // Clear OTP boxes whenever a new attempt is needed or the hold is gone.
  useEffect(() => {
    if (["PAYMENT_FAILED", "EXPIRED", "NONE"].includes(holdStatus)) {
      setOtp(emptyOtp());
    }
    if (holdStatus === "PAYMENT_FAILED") {
      inputsRef.current[0]?.focus();
    }
  }, [holdStatus]);

  const handleOtpChange = (index, value) => {
    const digit = value.replace(/\D/g, "").slice(-1);
    setOtp((prev) => {
      const next = [...prev];
      next[index] = digit;
      return next;
    });
    if (digit && index < OTP_LENGTH - 1) inputsRef.current[index + 1]?.focus();
  };

  const handleOtpKeyDown = (index, e) => {
    if (e.key === "Backspace" && !otp[index] && index > 0) {
      e.preventDefault();
      setOtp((prev) => {
        const next = [...prev];
        next[index - 1] = "";
        return next;
      });
      inputsRef.current[index - 1]?.focus();
    } else if (e.key === "ArrowLeft" && index > 0) {
      inputsRef.current[index - 1]?.focus();
    } else if (e.key === "ArrowRight" && index < OTP_LENGTH - 1) {
      inputsRef.current[index + 1]?.focus();
    }
  };

  const handleOtpPaste = (e) => {
    const digits = e.clipboardData
      .getData("text")
      .replace(/\D/g, "")
      .slice(0, OTP_LENGTH);
    if (!digits) return;
    e.preventDefault();
    const next = emptyOtp();
    digits.split("").forEach((d, i) => (next[i] = d));
    setOtp(next);
    inputsRef.current[Math.min(digits.length, OTP_LENGTH - 1)]?.focus();
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!canPay) return;
    onPay?.(otp.join(""), upi.trim());
  };

  /* ---------- CONFIRMED ---------- */
  if (holdStatus === "CONFIRMED") {
    return (
      <section className="rounded-2xl border border-emerald-500/40 bg-emerald-950/40 p-4 sm:p-5">
        <div className="flex items-center gap-3">
          <CheckCircle2 className="h-8 w-8 shrink-0 text-emerald-400" />
          <div>
            <h2 className="text-base font-bold text-white">Booking confirmed!</h2>
            <p className="text-xs text-emerald-300">
              Your seats are booked. Enjoy the show.
            </p>
          </div>
        </div>
        <div className="mt-4">
          <SummaryRow label="Booking ID" value={receipt?.paymentId ?? DEMO_BOOKING_ID} />
          <SummaryRow label="Movie" value={MOVIE_DATA.title} />
          <SummaryRow label="Ticket type" value={ticketLabel} />
          <SummaryRow label="Seats" value={seatsLabel} />
          <div className="flex items-center justify-between pt-3">
            <span className="text-sm text-slate-300">Total paid</span>
            <span className="text-2xl font-bold text-white">{formatINR(total)}</span>
          </div>
        </div>
      </section>
    );
  }

  /* ---------- EXPIRED ---------- */
  if (holdStatus === "EXPIRED") {
    return (
      <section className="rounded-2xl border border-rose-500/40 bg-rose-950/30 p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-6 w-6 shrink-0 text-rose-400" />
          <div>
            <h2 className="text-base font-bold text-white">Hold expired</h2>
            <p className="mt-1 text-sm text-rose-200">
              Your hold expired and the seats were released back to available.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onChangeSeats?.()}
          className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-bold text-white transition hover:bg-indigo-500"
        >
          <ArrowLeft className="h-4 w-4" />
          Pick seats again
        </button>
      </section>
    );
  }

  /* ---------- NONE / HELD / GRACE / PAYMENT_FAILED ---------- */
  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-base font-bold text-white">Checkout</h2>
        <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${badge.cls}`}>
          {badge.label}
        </span>
      </div>

      {holdStatus === "PAYMENT_FAILED" && (
        <div
          role="alert"
          className="mb-4 flex items-start gap-3 rounded-xl border border-rose-500/50 bg-rose-950/40 p-3 text-sm text-rose-200"
        >
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" />
          <p>
            <span className="font-bold text-rose-100">
              Payment declined / OTP delayed.
            </span>{" "}
            Your seats are still held. You have a 20-second window to retry
            payment or change seats.
          </p>
        </div>
      )}

      {holdStatus === "GRACE" && (
        <div
          role="alert"
          className="mb-4 flex items-start gap-3 rounded-xl border border-amber-500/50 bg-amber-950/40 p-3 text-sm text-amber-200"
        >
          <Clock className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
          <p>
            <span className="font-bold text-amber-100">Timer ended.</span> The
            grace period is active, so you can still retry payment before the
            seats are released.
          </p>
        </div>
      )}

      {/* Summary */}
      <div>
        <SummaryRow label="Movie" value={MOVIE_DATA.title} />
        <SummaryRow label="Ticket type" value={ticketLabel} />
        <SummaryRow label="Seats" value={seatsLabel} />
      </div>
      <div className="flex items-center justify-between py-3">
        <span className="text-sm text-slate-300">Total</span>
        <span className="text-2xl font-bold text-white">{formatINR(total)}</span>
      </div>

      {inputsDisabled && (
        <div className="mb-3 flex items-start gap-2 rounded-lg border border-slate-700 bg-slate-950 p-3 text-xs text-slate-400">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
          Select seats and click Reserve to start checkout.
        </div>
      )}

      {showForm && (
        <form onSubmit={handleSubmit} noValidate>
          <label htmlFor="cinema-upi" className="mb-1.5 block text-xs font-medium text-slate-400">
            UPI ID / Demo card
          </label>
          <input
            id="cinema-upi"
            type="text"
            value={upi}
            onChange={(e) => setUpi(e.target.value)}
            disabled={inputsDisabled}
            placeholder="demo@upi"
            autoComplete="off"
            className="mb-4 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white placeholder-slate-600 outline-none transition focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
          />

          <p className="mb-2 text-xs font-medium text-slate-400">
            Enter the 6-digit OTP (demo)
          </p>
          <div className="mb-4 flex gap-2" onPaste={handleOtpPaste}>
            {otp.map((digit, i) => (
              <input
                key={i}
                ref={(el) => (inputsRef.current[i] = el)}
                type="text"
                inputMode="numeric"
                autoComplete={i === 0 ? "one-time-code" : "off"}
                maxLength={1}
                value={digit}
                disabled={inputsDisabled}
                onChange={(e) => handleOtpChange(i, e.target.value)}
                onKeyDown={(e) => handleOtpKeyDown(i, e)}
                onFocus={(e) => e.target.select()}
                aria-label={`OTP digit ${i + 1}`}
                className="h-11 min-w-0 flex-1 rounded-xl border border-slate-700 bg-slate-950 text-center text-lg font-bold text-white outline-none transition focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
              />
            ))}
          </div>

          <button
            type="submit"
            disabled={!canPay}
            className="mb-2.5 flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-bold text-white transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isRetry ? (
              <>
                <RefreshCw className="h-4 w-4" />
                Retry payment
              </>
            ) : (
              `Pay ${formatINR(total)}`
            )}
          </button>

          <button
            type="button"
            onClick={() => onChangeSeats?.()}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-600 bg-transparent px-4 py-3 text-sm font-semibold text-slate-200 transition hover:bg-slate-800"
          >
            <ArrowLeft className="h-4 w-4" />
            Change seats
          </button>
        </form>
      )}

      <p className="mt-3 flex items-start gap-2 text-[11px] leading-relaxed text-slate-500">
        <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-600" />
        Each Reserve click uses a unique idempotency key, so double clicks never
        book twice.
      </p>
    </section>
  );
}
