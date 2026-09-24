import React, { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Clock, Play } from 'lucide-react';
import { fetchEspnVideoHighlights, type EspnVideoHighlight } from '@/app/services/espnVideos';

/**
 * "Match highlights" strip for the dashboard — ESPN's own video clips,
 * pulled through the same client the /highlights page uses (which shares a
 * five-minute cache, so visiting one refreshes the other). Six clips max,
 * each an ESPN card of the same footprint as a scorecard: thumbnail strip,
 * league + teams, headline, and an honest "Watch on ESPN" external link —
 * the clips are geofenced and unembeddable, and pretending otherwise with a
 * dead player would be worse than one tap away.
 *
 * Thumbnails are the provider's own; when one is missing or dead the strip
 * shows the brand gradient band instead — no stock stand-ins.
 */

const MAX_CLIPS = 6;

function clipAge(iso: string): string {
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return '';
  const mins = Math.max(0, Math.round((Date.now() - t) / 60_000));
  if (mins < 60) return `${mins}m`;
  if (mins < 2880) return `${Math.floor(mins / 60)}h`;
  return `${Math.floor(mins / 1440)}d`;
}

const HighlightCard: React.FC<{ clip: EspnVideoHighlight }> = ({ clip }) => (
  <a
    href={clip.link}
    target="_blank"
    rel="noopener noreferrer"
    data-testid={`highlight-card-${clip.id}`}
    className="group flex w-72 shrink-0 snap-start flex-col overflow-hidden rounded-xl border border-border bg-surface transition-colors hover:border-accent/40 hover:bg-surface-raised sm:w-auto sm:shrink"
  >
    <span className="relative block h-40 overflow-hidden bg-gradient-to-br from-accent/20 to-accent-deep/20">
      {clip.image && (
        <img
          src={clip.image}
          alt=""
          loading="lazy"
          decoding="async"
          width="800"
          height="480"
          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
          onError={(e) => {
            e.currentTarget.style.display = 'none';
          }}
        />
      )}
      <span className="absolute inset-0 bg-gradient-to-t from-background via-background/30 to-transparent" aria-hidden />
      <span className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-full bg-black/70 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white/90 backdrop-blur">
        <Play className="h-3 w-3" aria-hidden /> ESPN
      </span>
      {clip.publishedAt && (
        <span className="absolute right-3 top-3 rounded-full bg-black/70 px-2 py-0.5 text-[10px] font-semibold text-white/80 backdrop-blur">
          <Clock className="mr-1 inline h-3 w-3 align-[-2px]" aria-hidden />
          {clipAge(clip.publishedAt)} ago
        </span>
      )}
    </span>
    <span className="block p-4">
      <span className="mb-2 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-text-tertiary">
        <span className="shrink-0 text-red-400">{clip.leagueLabel}</span>
        {clip.teamLabels.length > 0 && (
          <>
            <span aria-hidden>•</span>
            <span className="min-w-0 truncate">{clip.teamLabels.slice(0, 2).join(' vs ')}</span>
          </>
        )}
      </span>
      <span className="block text-sm font-bold leading-snug text-foreground transition-colors group-hover:text-accent">
        {clip.title}
      </span>
      <span className="mt-3 flex items-center gap-1 border-t border-border pt-2.5 text-[11px] font-semibold text-accent">
        Watch on ESPN <span aria-hidden>↗</span>
      </span>
    </span>
  </a>
);

export function DashboardHighlights() {
  const [clips, setClips] = useState<EspnVideoHighlight[] | null>(null);

  useEffect(() => {
    let alive = true;
    fetchEspnVideoHighlights()
      .then((list) => {
        if (alive) setClips(list.slice(0, MAX_CLIPS));
      })
      .catch(() => {
        // The client already swallows per-league failures; a rejection means
        // nothing answered at all. Keep the section honest, not empty-looking.
        if (alive) setClips([]);
      });
    return () => {
      alive = false;
    };
  }, []);

  return (
    <section id="highlights" aria-labelledby="dashboard-highlights-heading" className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <div className="mb-4 flex items-end justify-between gap-3">
        <div>
          <p className="section-title text-xs text-accent">From the ESPN desks</p>
          <h2 id="dashboard-highlights-heading" className="mt-1 text-xl font-semibold text-foreground">
            Match highlights
          </h2>
          <p className="mt-1 text-xs text-text-tertiary">
            Latest published clips across the covered leagues — they open on ESPN.
          </p>
        </div>
        <Link
          to="/highlights"
          className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-accent hover:underline"
        >
          All highlights <span aria-hidden>→</span>
        </Link>
      </div>

      {clips === null ? (
        <div className="flex gap-3 overflow-x-auto pb-2 sm:grid sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div
              key={i}
              data-testid="highlight-skeleton"
              className="w-72 shrink-0 animate-pulse rounded-xl border border-border bg-surface sm:w-auto"
            >
              <div className="h-40 rounded-t-xl bg-white/5" />
              <div className="space-y-2 p-4">
                <div className="h-3 w-1/3 rounded bg-white/10" />
                <div className="h-4 w-5/6 rounded bg-white/10" />
              </div>
            </div>
          ))}
        </div>
      ) : clips.length === 0 ? (
        <div className="rounded-xl border border-border bg-surface px-5 py-6 text-sm text-text-secondary">
          No clips right now — highlights usually land a few minutes after the final whistle.
          Nothing is invented here, so an empty desk shows as empty.
        </div>
      ) : (
        <div className="flex snap-x gap-3 overflow-x-auto pb-2 sm:grid sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
          {clips.map((clip) => (
            <HighlightCard key={clip.id} clip={clip} />
          ))}
        </div>
      )}
    </section>
  );
}

export default DashboardHighlights;
