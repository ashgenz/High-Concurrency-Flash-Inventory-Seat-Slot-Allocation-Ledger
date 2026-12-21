import { useEffect, useState } from "react";
import { Info } from "lucide-react";

// Placeholder cut-offs (hours before showtime). Exact values are still to be
// confirmed with Ashish, so change them here only.
const EARLY_CUTOFF_HOURS = 24;
const NO_REFUND_HOURS = 1;

const RULES = [
  {
    id: "early",
    title: "Early cancellation",
    detail: `More than ${EARLY_CUTOFF_HOURS} hours before the show`,
    refund: "80%",
    active: "border-emerald-500 bg-emerald-950/40",
    text: "text-emerald-300",
  },
  {
    id: "closer",
    title: "Closer to showtime",
    detail: `${NO_REFUND_HOURS} to ${EARLY_CUTOFF_HOURS} hours before the show`,
    refund: "75%",
    active: "border-amber-500 bg-amber-950/40",
    text: "text-amber-300",
  },
  {
    id: "none",
    title: "Within 1 hour of the show",
    detail: "Cancellations in the last hour",
    refund: "No refund",
    active: "border-rose-500 bg-rose-950/40",
    text: "text-rose-300",
  },
];

function getActiveRuleId(showTime, now) {
  const show = new Date(showTime).getTime();
  if (Number.isNaN(show)) return null;
  const hoursLeft = (show - now) / 36e5;
  if (hoursLeft <= NO_REFUND_HOURS) return "none";
  if (hoursLeft < EARLY_CUTOFF_HOURS) return "closer";
  return "early";
}

export default function RefundPolicy({ showTime }) {
  const [now, setNow] = useState(() => Date.now());

  // Re-check every minute so the highlighted rule stays current.
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);

  const activeId = getActiveRuleId(showTime, now);

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
      <h2 className="mb-3 text-base font-bold text-white">Refund policy</h2>

      <ul className="flex flex-col gap-2">
        {RULES.map((rule) => {
          const isActive = rule.id === activeId;
          return (
            <li
              key={rule.id}
              className={`flex items-center justify-between gap-3 rounded-xl border px-3 py-2.5 ${
                isActive ? rule.active : "border-slate-800 bg-slate-950"
              }`}
            >
              <div className="min-w-0">
                <p className="text-sm font-medium text-slate-200">{rule.title}</p>
                <p className="text-[11px] text-slate-500">{rule.detail}</p>
                {isActive && (
                  <span className={`mt-1 inline-block text-[11px] font-bold ${rule.text}`}>
                    ← Applies now
                  </span>
                )}
              </div>
              <span
                className={`shrink-0 text-sm font-bold ${
                  isActive ? rule.text : "text-slate-300"
                }`}
              >
                {rule.refund}
              </span>
            </li>
          );
        })}
      </ul>

      <p className="mt-3 flex items-start gap-2 text-[11px] text-slate-500">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        Exact cut-off times to be confirmed with Ashish.
      </p>
    </section>
  );
}
