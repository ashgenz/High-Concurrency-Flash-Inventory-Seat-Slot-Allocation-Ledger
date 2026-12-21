// Page-level banners for the UI states & edge cases: grace, expired, seat taken, 6th seat blocked,
// OTP/UPI delay. (Payment failed / confirmed are shown inside Isha's CheckoutPanel.)
// Owner: Aliza.
import React from 'react';
import { UI } from './cinemaLayout';

export default function StatusBanner({ notice, onPickAgain }) {
  if (!notice) return null;
  return (
    <div className={`rounded-lg border px-3 py-2.5 text-[12px] leading-snug ${UI.BANNER[notice.tone] || UI.BANNER.info}`} role="status">
      {notice.text}
      {notice.kind === 'EXPIRED' && (
        <button type="button" className={`${UI.BTN} ${UI.BTN_PRIMARY} mt-2.5`} onClick={onPickAgain}>
          Pick seats again
        </button>
      )}
    </div>
  );
}
