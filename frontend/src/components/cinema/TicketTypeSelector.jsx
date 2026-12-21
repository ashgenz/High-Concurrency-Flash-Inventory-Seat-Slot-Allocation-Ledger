const formatINR = (n) => `₹${Number(n || 0).toLocaleString("en-IN")}`;

export default function TicketTypeSelector({ types = [], selected, onChange }) {
  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
      <h2 className="mb-3 text-base font-bold text-white">Choose ticket type</h2>

      <div role="radiogroup" aria-label="Ticket type" className="flex flex-col gap-2.5">
        {types.map((type) => {
          const active = type.id === selected;
          return (
            <button
              key={type.id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChange?.(type.id)}
              className={`flex w-full items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left transition focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 ${
                active
                  ? "border-indigo-500 bg-indigo-950/60 ring-1 ring-indigo-500"
                  : "border-slate-700 bg-slate-950 hover:border-slate-600 hover:bg-slate-900"
              }`}
            >
              <span className="flex items-center gap-3">
                <span
                  className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 ${
                    active ? "border-indigo-400" : "border-slate-600"
                  }`}
                >
                  {active && <span className="h-2 w-2 rounded-full bg-indigo-400" />}
                </span>
                <span>
                  <span className="block text-sm font-bold text-white">
                    {type.name}
                  </span>
                  {type.description && (
                    <span className="mt-0.5 block text-xs text-slate-500">
                      {type.description}
                    </span>
                  )}
                </span>
              </span>
              <span
                className={`text-base font-bold ${
                  active ? "text-indigo-300" : "text-white"
                }`}
              >
                {formatINR(type.price)}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
