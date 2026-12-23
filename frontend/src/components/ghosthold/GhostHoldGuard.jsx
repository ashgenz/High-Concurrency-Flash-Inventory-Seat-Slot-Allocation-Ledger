// "Stay or leave" dialog and "seats released" message for useGhostHold. Owner: Aliza.
import React from 'react';

const BTN = 'flex-1 rounded-lg px-4 py-2.5 text-[13px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-40';

export default function GhostHoldGuard({ asking, paying, notice, onStay, onLeave, onDismiss }) {
  return (
    <>
      {asking && (
        <div className="fixed inset-0 z-[60] grid place-items-center bg-black/70 p-5" role="alertdialog" aria-modal="true" aria-labelledby="ghost-title">
          <div className="w-[min(400px,100%)] rounded-xl border border-amber-500/60 bg-slate-900 p-5 text-slate-100 shadow-2xl">
            <h2 id="ghost-title" className="text-base font-bold">You have seats on hold</h2>
            <p className="mt-1.5 text-[13px] leading-relaxed text-slate-300">
              {paying ? 'Your payment is still running. Please wait for it to finish.' : 'If you leave this page, your seats will be released.'}
            </p>
            <div className="mt-4 flex gap-2.5">
              <button type="button" autoFocus className={`${BTN} bg-indigo-500 text-white hover:bg-indigo-400`} onClick={onStay}>
                Stay
              </button>
              <button type="button" className={`${BTN} border border-slate-600 text-slate-200 hover:bg-slate-800`} disabled={paying} onClick={onLeave}>
                Leave and release
              </button>
            </div>
          </div>
        </div>
      )}
      {notice && (
        <div role="alert" className="fixed left-1/2 top-5 z-50 flex w-[min(460px,calc(100vw-40px))] -translate-x-1/2 items-center gap-3 rounded-lg border border-amber-500/60 bg-slate-900 px-4 py-3 text-[13px] text-amber-200 shadow-xl">
          <span className="flex-1">{notice}</span>
          <button type="button" className="font-semibold text-slate-100 underline" onClick={onDismiss}>
            OK
          </button>
        </div>
      )}
    </>
  );
}
