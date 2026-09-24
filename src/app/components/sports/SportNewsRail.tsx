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
 * "Around the sports" — one compact headline column per sport, riding the
 * same per-sport ESPN news feeds (and seed fallback) as the sport pages.
 * Column order follows the shared pin preference, so pinning a tile also
 * leads this rail; a pin from the tiles reorders the rail live.
 *
 * Deliberately narrow: three headlines per sport, no excerpts, horizontal
 * scroll instead of a second mile of vertical page. Every headline opens in
 * the on-site reader, exactly like the sport pages do.
 */

const MAX_ROWS = 3;

function sourceBadge(source: string): { label: string; className: string } {
  if (source === 'espn-live') return { label: 'Live', className: 'text-accent-success' };
  if (source === 'fallback-demo') return { label: 'Demo', className: 'text-text-tertiary' };
  return { label: '·', className: 'text-text-tertiary' };
}

const SportNewsColumn: React.FC<{ sport: Exclude<Sport, 'all'> }> = ({ sport }) => {
  const { articles, source } = useSportNews(sport);
  const meta = SPORT_LANDINGS.find((e) => e.key === sport);
  const rows: NewsArticle[] = articles.slice(0, MAX_ROWS);
  const badge = sourceBadge(source);

  return (
    <li
      data-testid={`news-col-${sport}`}
      className="flex w-72 shrink-0 snap-start flex-col rounded-xl border border-border bg-card p-4"
    >
      <div className="mb-3 flex items-center gap-2">
        <span
          aria-hidden
          className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-[8px] font-black text-white"
          style={{ backgroundColor: meta?.color ?? '#64748B' }}
        >
          {(meta?.label ?? sport).replace(/[^A-Za-z ]/g, '').split(' ')[0].slice(0, 3).toUpperCase()}
        </span>
        <span className="text-sm font-semibold text-foreground">{meta?.label ?? sport}</span>
        <span className={`ml-auto shrink-0 text-[10px] font-bold uppercase tracking-wider ${badge.className}`}>
          {badge.label}
        </span>
      </div>
      <ul className="space-y-2.5">
        {rows.map((a) => (
          <li key={`${sport}-${a.id}`}>
            <Link to={articleReaderPath(a)} className="group block">
              <p className="line-clamp-2 text-[13px] font-semibold leading-snug text-foreground transition-colors group-hover:text-accent">
                {a.title}
              </p>
              <p className="mt-0.5 truncate text-[11px] text-text-tertiary">
                {a.league ?? a.category} · {a.time}
              </p>
            </Link>
          </li>
        ))}
        {rows.length === 0 && (
          <li className="text-xs leading-5 text-text-tertiary">
            Headlines land as soon as the desk publishes.
          </li>
        )}
      </ul>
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
            Latest headlines per sport — pinned sports lead this row too.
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
