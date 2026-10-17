// Match preview — `/previews/:league/:eventId` (optional `?date=yyyymmdd`).
//
// An original, auto-generated preview for one fixture: league position and
// recent form for both sides, a comparison table, the odds, and a stats-based
// verdict. All text and the lean come from services/matchPreview (pure and
// unit-tested); this page only loads the data and renders it. Fixtures that
// have already started get a result view that links to the Match Centre.

import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { AlertCircle, ArrowLeft, CalendarClock, Loader2, Newspaper, RefreshCw, Zap } from 'lucide-react';
import { PageContainer } from '@/app/components/ui/PageContainer';
import { Crest } from '@/app/components/ui/Crest';
import { PreviewShareSection } from '@/app/components/share/PreviewShareSection';
import { setPageMeta } from '@/utils/seoMeta';
import { absoluteUrl } from '@/utils/siteUrl';
import { hubKickoff } from '@/app/services/previewsHub';
import {
  countdownText,
  formPoints,
  loadMatchPreview,
  type FormGame,
  type MatchPreviewLoad,
  type MatchPreviewOdds,
  type PreviewEvent,
  type PreviewModel,
  type PreviewSide,
} from '@/app/services/matchPreview';

type PageState = { phase: 'loading' } | { phase: 'sample' } | { phase: 'ready'; load: MatchPreviewLoad };

const DASH = '–';

function longKickoff(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString(undefined, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function shortGameDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString(undefined, { day: 'numeric', month: 'short' });
}

function price(v: number | null): string {
  return v == null ? DASH : v.toFixed(2);
}

/* ------------------------------------------------------------------ */
/* Pieces                                                              */
/* ------------------------------------------------------------------ */

function FormChips({ form }: { form: FormGame[] }) {
  if (!form.length) return <p className="text-sm text-text-secondary">No recent results on record.</p>;
  const last5 = form.slice(0, 5);
  const tone: Record<FormGame['res'], string> = {
    W: 'bg-emerald-500/20 text-emerald-300',
    D: 'bg-white/10 text-text-secondary',
    L: 'bg-red-500/20 text-red-300',
  };
  return (
    <>
      <div className="mb-3 flex flex-wrap gap-1.5">
        {last5.map((g, i) => (
          <span
            key={`${g.date}-${i}`}
            title={`${shortGameDate(g.date)} · ${g.ha === 'H' ? 'Home' : 'Away'} vs ${g.oppName} ${g.gf}–${g.ga}`}
            className={`inline-flex h-7 w-7 items-center justify-center rounded-md text-xs font-bold ${tone[g.res]}`}
          >
            {g.res}
          </span>
        ))}
      </div>
      <ul className="space-y-1 text-sm text-text-secondary">
        {last5.map((g, i) => (
          <li key={`${g.date}-${i}`}>
            {shortGameDate(g.date)} · {g.ha} · <b className="text-foreground">{g.gf}–{g.ga}</b> vs {g.opp}
          </li>
        ))}
      </ul>
    </>
  );
}

function FormColumn({ side }: { side: PreviewSide }) {
  return (
    <div className="rounded-xl border border-border bg-surface p-4">
      <h3 className="mb-3 flex items-center gap-2 text-base font-semibold text-foreground">
        <Crest src={side.logo || undefined} alt="" fallback={side.code} size={22} />
        {side.name}
        <span className="text-sm font-normal text-text-secondary">· last five</span>
      </h3>
      <FormChips form={side.form} />
    </div>
  );
}

function CompareTable({ home, away }: { home: PreviewSide; away: PreviewSide }) {
  const wdl = (s: PreviewSide) => (s.played ? `${s.won}–${s.drawn}–${s.lost}` : DASH);
  const rows: Array<[string, string, string]> = [
    ['Position', home.pos ? `${home.pos}` : DASH, away.pos ? `${away.pos}` : DASH],
    ['Played', home.played ? `${home.played}` : DASH, away.played ? `${away.played}` : DASH],
    ['W–D–L', wdl(home), wdl(away)],
    ['Goals for', home.played ? `${home.gf}` : DASH, away.played ? `${away.gf}` : DASH],
    ['Goals against', home.played ? `${home.ga}` : DASH, away.played ? `${away.ga}` : DASH],
    ['Form points (last 5)', `${formPoints(home.form)}`, `${formPoints(away.form)}`],
  ];
  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-surface">
      <table className="w-full text-sm">
        <caption className="sr-only">Season comparison</caption>
        <thead>
          <tr className="border-b border-border text-text-secondary">
            <th scope="col" className="px-4 py-2 text-left font-semibold">{home.code}</th>
            <th scope="col" className="px-4 py-2 font-normal" />
            <th scope="col" className="px-4 py-2 text-right font-semibold">{away.code}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, hv, av]) => (
            <tr key={label} className="border-b border-border/50 last:border-0">
              <td className="px-4 py-2 font-semibold text-foreground">{hv}</td>
              <td className="px-4 py-2 text-center text-text-secondary">{label}</td>
              <td className="px-4 py-2 text-right font-semibold text-foreground">{av}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function OddsPills({ odds }: { odds: MatchPreviewOdds | null }) {
  if (!odds) return null;
  const pills: string[] = [];
  if (odds.home != null && odds.draw != null && odds.away != null) {
    pills.push(`1X2 ${price(odds.home)} · ${price(odds.draw)} · ${price(odds.away)}`);
  } else if (odds.details) {
    pills.push(odds.details);
  }
  if (odds.over_under != null) {
    const ou = odds.over_odds && odds.under_odds ? `O/U ${odds.over_under} ↑${price(odds.over_odds)} ↓${price(odds.under_odds)}` : `O/U ${odds.over_under}`;
    pills.push(ou);
  }
  if (odds.bttsYes != null && odds.bttsNo != null) {
    pills.push(`BTTS ${price(odds.bttsYes)} / ${price(odds.bttsNo)}`);
  }
  if (!pills.length) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {pills.map((p) => (
        <span key={p} className="rounded-full border border-border bg-card px-3 py-1 text-xs font-semibold text-text-secondary">
          {p}
        </span>
      ))}
      <span className="self-center text-xs text-text-secondary">via {odds.provider}</span>
    </div>
  );
}

function PreviewView({ model, event, leagueName, id, path }: { model: PreviewModel; event: PreviewEvent; leagueName: string; id: string; path: string }) {
  const { home, away, verdict } = model;
  const locationLine = [model.venue, model.city].filter(Boolean).join(', ');
  const confidenceLine =
    verdict.confidence === 'No data' ? '' : `${verdict.confidence} confidence`;
  return (
    <article>
      <div className="mb-4 flex flex-wrap items-center gap-2 text-xs">
        <span className="rounded-md bg-accent/10 px-2 py-0.5 font-bold uppercase tracking-wide text-accent">{leagueName}</span>
        <span className="rounded-md border border-border px-2 py-0.5 font-semibold uppercase tracking-wide text-text-secondary">Preview</span>
      </div>

      <h1 className="section-title text-3xl text-foreground sm:text-4xl">{model.headline}</h1>
      <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-text-secondary">
        <CalendarClock aria-hidden="true" className="h-4 w-4" />
        <time dateTime={event.date}>{longKickoff(event.date)}</time>
        <span aria-hidden="true">·</span>
        <span>{countdownText(event.date, Date.now())}</span>
        {locationLine && (
          <>
            <span aria-hidden="true">·</span>
            <span>{locationLine}</span>
          </>
        )}
      </p>

      <div className="mt-5 flex flex-wrap gap-2">
        <Link
          to={`/match/${encodeURIComponent(id)}`}
          className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border bg-card px-4 text-sm font-semibold text-foreground hover:bg-surface-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <Zap aria-hidden="true" className="h-4 w-4" /> Match Centre
        </Link>
        <Link
          to="/previews"
          className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border bg-card px-4 text-sm font-semibold text-foreground hover:bg-surface-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <Newspaper aria-hidden="true" className="h-4 w-4" /> All previews
        </Link>
      </div>

      <p className="mt-8 text-lg leading-relaxed text-foreground">{model.standfirst}</p>
      <div className="mt-4 space-y-4 text-base leading-relaxed text-text-secondary">
        {model.paragraphs.map((p, i) => (
          <p key={i}>{p}</p>
        ))}
      </div>

      <div className="mt-8 grid gap-4 md:grid-cols-2">
        <FormColumn side={home} />
        <FormColumn side={away} />
      </div>

      <div className="mt-8">
        <CompareTable home={home} away={away} />
      </div>

      <section aria-label="Verdict" className="mt-8 rounded-xl border border-accent/30 bg-accent/5 p-5">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-accent">
          Our lean{confidenceLine ? ` · ${confidenceLine}` : ''}
        </h2>
        <p className="mt-2 text-2xl font-bold text-foreground">{verdict.pick}</p>
        <p className="mt-2 text-sm text-text-secondary">{verdict.reason}</p>
        {model.odds && (
          <div className="mt-4">
            <OddsPills odds={model.odds} />
          </div>
        )}
      </section>

      <p className="mt-8 text-xs leading-relaxed text-text-secondary">
        Generated by ScoreHub from fixtures, league tables and recent results. The lean is a stats-based view for fun, not betting advice. Data: ESPN.
      </p>
      <p className="mt-2 text-xs text-text-secondary">
        Fancy a go yourself?{' '}
        <Link to="/predictions" className="font-semibold text-accent hover:underline">
          Make your prediction →
        </Link>
      </p>

      <PreviewShareSection
        path={path}
        leagueName={leagueName}
        home={{ name: home.name, code: home.code }}
        away={{ name: away.name, code: away.code }}
        kickoffLabel={hubKickoff(event.date)}
        pick={verdict.pick}
        headline={model.headline}
      />
    </article>
  );
}

function ResultView({ event, leagueName, id }: { event: PreviewEvent; leagueName: string; id: string }) {
  const live = event.state === 'in';
  const scoreline = `${event.homeScore || DASH} – ${event.awayScore || DASH}`;
  return (
    <article>
      <span className="rounded-md bg-accent/10 px-2 py-0.5 text-xs font-bold uppercase tracking-wide text-accent">{leagueName}</span>
      <h1 className="section-title mt-4 text-3xl text-foreground sm:text-4xl">
        {event.home.name} {scoreline} {event.away.name}
      </h1>
      <p className="mt-3 text-text-secondary">
        {live
          ? 'This match is underway. Previews are only written for fixtures that have not started yet.'
          : 'This match has finished. Previews are only written for fixtures that have not started yet.'}
      </p>
      <div className="mt-6 flex flex-wrap gap-2">
        <Link
          to={`/match/${encodeURIComponent(id)}`}
          className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-semibold text-background hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <Zap aria-hidden="true" className="h-4 w-4" /> {live ? 'Follow in Match Centre' : 'Open Match Centre'}
        </Link>
        <Link
          to="/previews"
          className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border bg-card px-4 text-sm font-semibold text-foreground hover:bg-surface-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <Newspaper aria-hidden="true" className="h-4 w-4" /> All previews
        </Link>
      </div>
    </article>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export function MatchPreviewPage() {
  const { league = '', eventId = '' } = useParams();
  const [searchParams] = useSearchParams();
  const rawDate = searchParams.get('date') ?? '';
  const dateYmd = /^\d{8}$/.test(rawDate) ? rawDate : '';
  // Sample fixtures from the hub's offline fallback have no ESPN event to read.
  const isSample = eventId.startsWith('demo-');

  const [state, setState] = useState<PageState>({ phase: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (isSample) {
      setState({ phase: 'sample' });
      return;
    }
    let cancelled = false;
    setState({ phase: 'loading' });
    loadMatchPreview(league, eventId, dateYmd)
      .then((load) => {
        if (!cancelled) setState({ phase: 'ready', load });
      })
      .catch(() => {
        if (!cancelled) setState({ phase: 'ready', load: { kind: 'missing' } });
      });
    return () => {
      cancelled = true;
    };
  }, [league, eventId, dateYmd, isSample, attempt]);

  const ready = state.phase === 'ready' && state.load.kind === 'preview' ? state.load : null;
  const path = `/previews/${encodeURIComponent(league)}/${encodeURIComponent(eventId)}`;

  useEffect(() => {
    if (!ready) {
      setPageMeta('previews', {
        title: 'Match Preview | ScoreHub',
        description: 'Form, league position, odds and a stats-based lean for one upcoming fixture on ScoreHub.',
        canonicalUrl: absoluteUrl(path),
      });
      return;
    }
    const { model, event } = ready;
    const home = model.home.name;
    const away = model.away.name;
    const description = `${model.standfirst} ${model.paragraphs[0] ? model.paragraphs[0].slice(0, 120) : ''} Kickoff ${longKickoff(event.date)}${model.venue ? ` at ${model.venue}` : ''}. Form, stats and prediction.`;
    setPageMeta('previews', {
      title: `${home} vs ${away} Preview - ${ready.leagueName} Prediction & Form | ScoreHub`,
      description,
      keywords: [home, away, ready.leagueName, 'preview', 'prediction', 'form', 'ScoreHub'].join(', '),
      canonicalUrl: absoluteUrl(path),
      ogImage: model.home.logo || model.away.logo || undefined,
      structuredData: {
        '@type': 'SportsEvent',
        name: `${home} vs ${away}`,
        description: model.standfirst,
        startDate: event.date,
        location: { '@type': 'Place', name: model.venue || 'TBD' },
        homeTeam: { '@type': 'SportsTeam', name: home },
        awayTeam: { '@type': 'SportsTeam', name: away },
        sport: 'Soccer',
        eventStatus: 'https://schema.org/EventScheduled',
        url: absoluteUrl(path),
      },
    });
  }, [ready, path]);

  return (
    <PageContainer>
      <nav aria-label="Breadcrumb" className="mb-6">
        <Link to="/previews" className="inline-flex items-center gap-1.5 text-sm font-semibold text-accent hover:underline">
          <ArrowLeft aria-hidden="true" className="h-4 w-4" /> All previews
        </Link>
      </nav>

      {state.phase === 'loading' && (
        <div role="status" aria-label="Loading match preview" className="flex items-center gap-2 text-sm text-text-secondary">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading fixture, form and league table…
        </div>
      )}

      {state.phase === 'sample' && (
        <p className="rounded-xl border border-accent/30 bg-accent/10 px-4 py-3 text-sm text-accent">
          This is a sample fixture from the offline preview list, so there is no live match to preview.{' '}
          <Link to="/previews" className="font-semibold underline">Back to previews</Link>.
        </p>
      )}

      {state.phase === 'ready' && state.load.kind === 'missing' && (
        <div className="rounded-xl border border-border bg-surface p-8 text-center">
          <AlertCircle className="mx-auto mb-3 h-8 w-8 text-accent" />
          <p className="font-semibold text-foreground">Could not load this match preview</p>
          <p className="mt-1 text-sm text-text-secondary">
            The fixture was not found in the live feed. It may have moved, or the feed is unreachable right now.
          </p>
          <button
            type="button"
            onClick={() => setAttempt((n) => n + 1)}
            className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-lg border border-border px-4 text-sm font-semibold text-accent hover:bg-surface-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
          >
            <RefreshCw className="h-4 w-4" /> Retry
          </button>
        </div>
      )}

      {state.phase === 'ready' && state.load.kind === 'result' && (
        <ResultView event={state.load.event} leagueName={state.load.leagueName} id={eventId} />
      )}

      {ready && (
        <PreviewView
          model={ready.model}
          event={ready.event}
          leagueName={ready.leagueName}
          id={eventId}
          path={path}
        />
      )}
    </PageContainer>
  );
}

export default MatchPreviewPage;
