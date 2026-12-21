import { useEffect, useState } from "react";
import { Play, X, Clock, Star, Calendar } from "lucide-react";

function formatShowTime(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "TBA";
  const isToday = d.toDateString() === new Date().toDateString();
  const day = isToday
    ? "Today"
    : d.toLocaleDateString("en-IN", {
        weekday: "short",
        day: "numeric",
        month: "short",
      });
  const time = d
    .toLocaleTimeString("en-IN", {
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    })
    .toUpperCase();
  return `${day}, ${time}`;
}

function withAutoplay(url) {
  return `${url}${url.includes("?") ? "&" : "?"}autoplay=1`;
}

const isEmbedUrl = (url) => /youtube\.com\/embed|player\.vimeo\.com/.test(url);

export default function MovieInfo({ movie }) {
  const [showTrailer, setShowTrailer] = useState(false);

  useEffect(() => {
    if (!showTrailer) return;
    const onKey = (e) => e.key === "Escape" && setShowTrailer(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [showTrailer]);

  if (!movie) return null;

  const {
    title,
    subtitle,
    poster,
    trailerUrl,
    description,
    showTime,
    duration,
    rating,
    certification,
  } = movie;

  const handleTrailer = () => {
    if (!trailerUrl) return;
    if (isEmbedUrl(trailerUrl)) setShowTrailer(true);
    else window.open(trailerUrl, "_blank", "noopener,noreferrer");
  };

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
      {/* Poster */}
      <div className="relative h-64 overflow-hidden rounded-xl sm:h-80">
        {poster ? (
          <img
            src={poster}
            alt={`${title} poster`}
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="h-full w-full bg-gradient-to-br from-indigo-700 via-indigo-950 to-slate-950">
            <div className="absolute -right-10 -top-10 h-56 w-56 rounded-full bg-indigo-400/30 blur-3xl" />
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/20 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 p-4 sm:p-5">
          <h1 className="text-2xl font-bold text-white sm:text-3xl">{title}</h1>
          {subtitle && (
            <p className="mt-1 text-xs text-indigo-300 sm:text-sm">{subtitle}</p>
          )}
        </div>
      </div>

      {/* Trailer button */}
      <button
        type="button"
        onClick={handleTrailer}
        disabled={!trailerUrl}
        className="mt-3 flex w-full items-center gap-3 rounded-xl border border-slate-700 bg-slate-800 px-4 py-3 text-sm font-semibold text-white transition hover:border-slate-600 hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-rose-500">
          <Play className="h-3.5 w-3.5 fill-white text-white" />
        </span>
        Watch Trailer
      </button>

      {/* Metadata pills */}
      <div className="mt-4 flex flex-wrap gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs text-slate-300">
          <Calendar className="h-3.5 w-3.5 text-indigo-400" />
          Showtime: {formatShowTime(showTime)}
        </span>
        {duration && (
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs text-slate-300">
            <Clock className="h-3.5 w-3.5 text-indigo-400" />
            {duration}
          </span>
        )}
        {rating && (
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-xs font-semibold text-amber-300">
            <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
            {rating}
          </span>
        )}
        {certification && (
          <span className="inline-flex items-center rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-300">
            {certification}
          </span>
        )}
      </div>

      {/* Description */}
      {description && (
        <p className="mt-4 text-sm leading-relaxed text-slate-400">
          {description}
        </p>
      )}

      {/* Trailer modal */}
      {showTrailer && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={() => setShowTrailer(false)}
          role="dialog"
          aria-modal="true"
          aria-label={`${title} trailer`}
        >
          <div
            className="relative w-full max-w-3xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setShowTrailer(false)}
              aria-label="Close trailer"
              className="absolute -top-11 right-0 flex h-9 w-9 items-center justify-center rounded-full bg-slate-800 text-slate-200 transition hover:bg-slate-700"
            >
              <X className="h-5 w-5" />
            </button>
            <div className="aspect-video overflow-hidden rounded-xl border border-slate-700 bg-black">
              <iframe
                src={withAutoplay(trailerUrl)}
                title={`${title} trailer`}
                className="h-full w-full"
                allow="autoplay; encrypted-media; picture-in-picture"
                allowFullScreen
              />
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
