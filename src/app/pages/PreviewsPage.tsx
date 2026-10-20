// Previews & Reports hub — the week's biggest upcoming ties plus the latest
// finished matches, ranked by combined league position. All ranking/parsing
// logic lives in services/previewsHub (pure + unit-tested); this page only
// orchestrates the load and renders the three slates: big matches, reports
// and remaining upcoming fixtures. Cards deep-link into the Match Centre
// (`/match/:id`, where the id is the ESPN event id the feed resolves on).

import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { AlertCircle, CalendarClock, FileText, Flag, Loader2, RefreshCw, Star, Youtube } from 'lucide-react';
import { PageContainer } from '@/app/components/ui/PageContainer';
import { SectionHeading } from '@/app/components/ui/SectionHeading';
import { Crest } from '@/app/components/ui/Crest';
import { setPageMeta } from '@/utils/seoMeta';
import { absoluteUrl } from '@/utils/siteUrl';
import {
  hubCoverage,
  hubKickoff,
  hubYmd,
  loadPreviewsHub,
  matchHighlightUrl,
  ord,
  type HubMatch,
  type HubResult,
} from '@/app/services/previewsHub';

type HubState =
  | { phase: 'loading' }
  | { phase: 'error' }
  | { phase: 'ready'; result: HubResult };

function HubCard({ m, kind }: { m: HubMatch; kind: 'preview' | 'report' }) {
  const isReport = kind === 'report';
  // Upcoming ties open the match preview; reports and sample fixtures keep
  // their existing Match Centre link.
  const ymd = hubYmd(m.date);
  const href =
    isReport || m.id.startsWith('demo-')
      ? `/match/${encodeURIComponent(m.id)}`
      : `/previews/${encodeURIComponent(m.slug)}/${encodeURIComponent(m.id)}${ymd ? `?date=${ymd}` : ''}`;
  const posLine = m.hPos && m.aPos ? `${ord(m.hPos)} vs ${ord(m.aPos)}` : '';
  return (
    <article className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-4 transition-colors hover:border-accent/40">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="rounded-md bg-accent/10 px-2 py-0.5 font-bold uppercase tracking-wide text-accent">{m.code}</span>
        {(m.country || m.leagueName) && (
          <span className="max-w-[16rem] truncate text-text-secondary">
            {[m.country, m.leagueName].filter(Boolean).join(' · ')}
          </span>
        )}
        {m.date && (
          <span className="flex items-center gap-1 text-text-secondary">
            <CalendarClock aria-hidden="true" className="h-3.5 w-3.5" />
            <time dateTime={m.date}>{hubKickoff(m.date)}</time>
          </span>
        )}
        {!isReport && m.big && (
          <span className="flex items-center gap-1 rounded-full border border-accent/30 bg-accent/15 px-2 py-0.5 font-semibold text-accent">
            <Star aria-hidden="true" className="h-3 w-3" /> Big match
          </span>
        )}
      </div>

      <div className="flex min-w-0 items-center gap-2.5 text-sm font-semibold text-foreground">
        <Crest src={m.home.logo || undefined} alt={m.home.name} fallback={m.home.code} size={26} />
        <span className="min-w-0 truncate">{m.home.name}</span>
        <span className="shrink-0 text-xs font-normal uppercase text-text-secondary">vs</span>
        <span className="min-w-0 truncate">{m.away.name}</span>
        <Crest src={m.away.logo || undefined} alt={m.away.name} fallback={m.away.code} size={26} />
      </div>

      <div className="text-xs text-text-secondary">
        {isReport ? (
          <span className="font-bold text-foreground">
            FT {m.hs ?? 0}–{m.as ?? 0}
          </span>
        ) : (
          <>
            {posLine}
            {posLine && m.venue ? ' · ' : ''}
            {m.venue}
          </>
        )}
      </div>

      <div className="mt-auto flex flex-wrap items-center gap-4 pt-1">
        <Link
          to={href}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-accent hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
        >
          <FileText aria-hidden="true" className="h-4 w-4" />
          {isReport ? 'Read report' : 'Read preview'}
        </Link>
        {isReport && (
          <a
            href={matchHighlightUrl(m.home.name, m.away.name, m.code)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-red-400 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
          >
            <Youtube aria-hidden="true" className="h-4 w-4" /> Highlights
          </a>
        )}
      </div>
    </article>
  );
}

function EmptyNote({ children }: { children: string }) {
  return <p className="rounded-xl border border-border bg-surface px-4 py-6 text-center text-sm text-text-secondary">{children}</p>;
}

function CardSkeleton() {
  return (
    <div className="animate-pulse rounded-xl border border-white/5 bg-surface p-4">
      <div className="mb-3 h-3 w-1/3 rounded bg-white/10" />
      <div className="mb-2 h-4 w-3/4 rounded bg-white/10" />
      <div className="h-3 w-1/2 rounded bg-white/5" />
    </div>
  );
}

export function PreviewsPage() {
  const [state, setState] = useState<HubState>({ phase: 'loading' });
  const [attempt, setAttempt] = useState(0);
  // Static: the hub's competition list is a module constant, not feed data, so
  // the header can state real coverage instead of "top leagues".
  const coverage = hubCoverage();

  useEffect(() => {
    setPageMeta('previews', { canonicalUrl: absoluteUrl('/previews') });
  }, []);

  useEffect(() => {
    let cancelled = false;
    setState({ phase: 'loading' });
    loadPreviewsHub()
      .then((result) => {
        if (!cancelled) setState({ phase: 'ready', result });
      })
      .catch(() => {
        if (!cancelled) setState({ phase: 'error' });
      });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const retry = () => setAttempt((n) => n + 1);

  return (
    <PageContainer>
      <header className="mb-8">
        <h1 className="section-title text-3xl text-foreground sm:text-4xl">Previews &amp; Reports</h1>
        <p className="mt-3 max-w-3xl text-text-secondary">
          The week&apos;s biggest upcoming ties and the latest full-time results across{' '}
          {coverage.competitions} soccer competitions in {coverage.countries} countries and regions,
          ranked by combined league position.
        </p>
      </header>

      {state.phase === 'loading' && (
        <div role="status" aria-label="Loading previews and reports" className="space-y-10">
          <div className="flex items-center gap-2 text-sm text-text-secondary">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading fixtures and league tables…
          </div>
          {[6, 6, 8].map((count, i) => (
            <div key={i} className="grid gap-4 md:grid-cols-2">
              {Array.from({ length: count > 6 ? 4 : count }).map((_, j) => (
                <CardSkeleton key={j} />
              ))}
            </div>
          ))}
        </div>
      )}

      {state.phase === 'error' && (
        <div className="rounded-xl border border-border bg-surface p-8 text-center">
          <AlertCircle className="mx-auto mb-3 h-8 w-8 text-accent" />
          <p className="font-semibold text-foreground">Could not load previews and reports</p>
          <p className="mt-1 text-sm text-text-secondary">The fixtures feed is unreachable right now. Try again in a moment.</p>
          <button
            type="button"
            onClick={retry}
            className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-lg border border-border px-4 text-sm font-semibold text-accent hover:bg-surface-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
          >
            <RefreshCw className="h-4 w-4" /> Retry
          </button>
        </div>
      )}

      {state.phase === 'ready' && (
        <div className="space-y-10">
          {state.result.source === 'demo' && (
            <p className="rounded-xl border border-accent/30 bg-accent/10 px-4 py-3 text-sm text-accent">
              Live fixtures are unavailable right now — showing sample matches so you can still explore the hub.
            </p>
          )}

          <section aria-label="This week's big matches">
            <SectionHeading
              title="This week's big matches"
              subtitle="Upcoming ties between sides in the top of their tables."
              icon={<Star className="h-5 w-5" />}
            />
            {state.result.big.length ? (
              <div className="grid gap-4 md:grid-cols-2">
                {state.result.big.map((m) => (
                  <HubCard key={`${m.slug}:${m.id}`} m={m} kind="preview" />
                ))}
              </div>
            ) : (
              <EmptyNote>No big matches scheduled right now.</EmptyNote>
            )}
          </section>

          <section aria-label="Latest match reports">
            <SectionHeading
              title="Latest match reports"
              subtitle="Recently finished matches, best ties first."
              icon={<Flag className="h-5 w-5" />}
            />
            {state.result.reports.length ? (
              <div className="grid gap-4 md:grid-cols-2">
                {state.result.reports.map((m) => (
                  <HubCard key={`${m.slug}:${m.id}`} m={m} kind="report" />
                ))}
              </div>
            ) : (
              <EmptyNote>No finished matches yet.</EmptyNote>
            )}
          </section>

          <section aria-label="More upcoming fixtures">
            <SectionHeading
              title="More upcoming fixtures"
              subtitle="The rest of the upcoming slate across covered leagues."
              icon={<CalendarClock className="h-5 w-5" />}
            />
            {state.result.rest.length ? (
              <div className="grid gap-4 md:grid-cols-2">
                {state.result.rest.map((m) => (
                  <HubCard key={`${m.slug}:${m.id}`} m={m} kind="preview" />
                ))}
              </div>
            ) : (
              <EmptyNote>No more upcoming fixtures right now.</EmptyNote>
            )}
          </section>
        </div>
      )}
    </PageContainer>
  );
}

export default PreviewsPage;
