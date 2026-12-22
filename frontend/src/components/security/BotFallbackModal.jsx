import { useState } from 'react';
import { ShieldAlert, CheckCircle2 } from 'lucide-react';

export default function BotFallbackModal({ reason, onVerify, onCancel }) {
  const [checked, setChecked] = useState(false);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="w-full max-w-md rounded-xl border border-amber-500/40 bg-slate-900 p-6 text-slate-100 shadow-2xl">
        <div className="mb-3 flex items-center gap-2 text-amber-400">
          <ShieldAlert className="h-5 w-5" />
          <h2 className="text-lg font-semibold">Security Check Required</h2>
        </div>
        <p className="mb-4 text-sm text-slate-300">
          {reason || 'Unusual activity detected. Complete this quick check to continue.'}
        </p>
        <label className="mb-5 flex cursor-pointer items-center gap-3 rounded-lg border border-slate-700 bg-slate-800/70 p-3">
          <input
            type="checkbox"
            checked={checked}
            onChange={(e) => setChecked(e.target.checked)}
            className="h-4 w-4 accent-indigo-500"
          />
          <span className="text-sm">I am a human user (demo CAPTCHA fallback)</span>
          {checked && <CheckCircle2 className="ml-auto h-4 w-4 text-emerald-400" />}
        </label>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-300 hover:bg-slate-800"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!checked}
            onClick={onVerify}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-40 hover:bg-indigo-500"
          >
            Verify & Continue
          </button>
        </div>
      </div>
    </div>
  );
}
