import React from 'react';
import { Link } from 'react-router';
import { ArrowRight } from 'lucide-react';
import {
  SPORT_LANDINGS,
  articleReaderPath,
  type NewsArticle,
  type Sport,
} from '@/app/data/sportsData';
import { orderSportsWithPins, usePinnedSports } from '@/app/hooks/usePinnedSports';
import { useSportNews } from './useSportNews';

/**
 * "Around the sports" — one story card per sport, riding the same per-sport
 * ESPN news feeds (and seed fallback) as the sport pages. Column order
 * follows the shared pin preference, so pinning a tile also leads this rail;
 * a pin from the tiles reorders the rail live.
 *
 * Each card leads with its top story's own photo when the provider ships one
 * (ESPN articles carry `images[]`; the demo seeds carry their placeholders),
 * over an honest sport-tinted band when they don't — no fake stock imagery.
 * Below the lead sit two more plain headlines. Every headline opens in the
 * on-site reader, exactly like the sport pages do.
 */

const MAX_ROWS = 3;

function sourceBadge(source: string): { label: string; className: string } {
  if (source === 'espn-live') return { label: 'Live', className: 'text-accent-success' };
  if (source === 'fallback-demo') return { label: 'Demo', className: 'text-text-tertiary' };
  return { label: '·', className: 'text-text-tertiary' };
}

function initialsOf(label: string): string {
  return label.replace(/[^A-Za-z ]/g, '').split(' ')[0].slice(0, 3).toUpperCase();
}

/** The provider photo (or the tinted band beneath it) for a lead story. */
const LeadImage: React.FC<{ src?: string; label: string; color: string }> = ({
  src,
  label,
  color,
}) => (
  <span
    aria-hidden
    className="relative block aspect-video w-full overflow-hidden bg-surface"
    style={{ background: `linear-gradient(135deg, ${color}66, ${color}14)` }}
  >
    <span className="absolute inset-0 flex items-center justify-center text-3xl font-black uppercase tracking-tight text-white/25">
      {initialsOf(label)}
    </span>
    {src && (
      <img
        loading="lazy"
        decoding="async"
        src={src}
        alt=""
        className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        onError={(e) => {
          // A dead CDN link falls back to the band — never a broken-image glyph.
          e.currentTarget.style.display = 'none';
        }}
      />
    )}
  </span>
);

const SportNewsColumn: React.FC<{ sport: Exclude<Sport, 'all'> }> = ({ sport }) => {
  const { articles, source } = useSportNews(sport);
  const meta = SPORT_LANDINGS.find((e) => e.key === sport);
  const rows: NewsArticle[] = articles.slice(0, MAX_ROWS);
  const [lead, ...rest] = rows;
  const badge = sourceBadge(source);
  const color = meta?.color ?? '#64748B';
  const label = meta?.label ?? sport;

  return (
    <li
      data-testid={`news-col-${sport}`}
      className="flex w-72 shrink-0 snap-start flex-col overflow-hidden rounded-xl border border-border bg-card sm:w-80"
    >
      <div className="flex items-center gap-2 px-4 pb-3 pt-3.5">
        <span
          aria-hidden
          className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-[8px] font-black text-white"
          style={{ backgroundColor: color }}
        >
          {initialsOf(label)}
        </span>
        <span className="text-sm font-semibold text-foreground">{label}</span>
        <span
          className={`ml-auto shrink-0 text-[10px] font-bold uppercase tracking-wider ${badge.className}`}
        >
          {badge.label}
        </span>
      </div>

      {lead ? (
        <Link to={articleReaderPath(lead)} className="group block border-t border-border/60">
          <LeadImage src={lead.image || undefined} label={label} color={color} />
          <span className="block px-4 pb-1 pt-3">
            <span className="line-clamp-3 text-sm font-semibold leading-snug text-foreground transition-colors group-hover:text-accent">
              {lead.title}
            </span>
            <span className="mt-1 block truncate text-[11px] text-text-tertiary">
              {lead.league ?? lead.category} · {lead.time}
            </span>
          </span>
        </Link>
      ) : (
        <p className="border-t border-border/60 px-4 py-4 text-xs leading-5 text-text-tertiary">
          Headlines land as soon as the desk publishes.
        </p>
      )}

      {rest.length > 0 && (
        <ul className="mt-auto space-y-2.5 border-t border-border/60 px-4 py-3">
          {rest.map((a) => (
            <li key={`${sport}-${a.id}`}>
              <Link to={articleReaderPath(a)} className="group block">
                <p className="line-clamp-2 text-xs font-medium leading-snug text-text-secondary transition-colors group-hover:text-accent">
                  {a.title}
                </p>
                <p className="mt-0.5 truncate text-[10px] text-text-tertiary">
                  {a.league ?? a.category} · {a.time}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
};

export function SportNewsRail() {
  const [pinned] = usePinnedSports();
  const sports = orderSportsWithPins(pinned).map((e) => e.key);

  return (
    <section aria-labelledby="sport-news-rail-heading" className="mx-auto max-w-7xl px-4 pt-8 sm:px-6">
      <div className="mb-3 flex items-end justify-between gap-3">
        <div>
          <h2 id="sport-news-rail-heading" className="text-lg font-semibold text-foreground">
            Around the sports
          </h2>
          <p className="text-xs text-text-tertiary">
            The lead story per sport, with two more below — pinned sports lead this row too.
          </p>
        </div>
        <Link
          to="/sports-news"
          className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-accent hover:underline"
        >
          All sports news <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
      <ol
        data-testid="news-rail-list"
        className="flex snap-x gap-3 overflow-x-auto pb-2"
      >
        {sports.map((s) => (
          <SportNewsColumn key={s} sport={s} />
        ))}
      </ol>
    </section>
  );
}

export default SportNewsRail;
