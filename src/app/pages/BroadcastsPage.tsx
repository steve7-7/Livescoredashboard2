import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import {
  AlertTriangle,
  Clock,
  ExternalLink,
  Languages,
  Loader2,
  Play,
  Radio,
  RefreshCw,
  Signal,
  Sparkles,
  Star,
  Tv,
  X,
} from 'lucide-react';
import { PageContainer } from '../components/ui/PageContainer';
import { Card } from '../components/ui/card';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { relativeUpdated } from '../services/freshness';
import { formatKickoffLabel } from '../services/matchTime';
import {
  formatViewers,
  type SportSrcMatch,
  type SportSrcSource,
} from '../services/sportSrcStreams';
import { useSportSrcSources, useSportSrcStreams } from '../hooks/useSportSrcStreams';

/**
 * Broadcasts — the independent stream provider's own page.
 *
 * Kept separate from the Watch page on purpose. The two answer different
 * questions and return different shapes:
 *
 *   • Watch lists matches that are LIVE right now, with one link per match.
 *   • This lists matches that HAVE a broadcast, each with a dozen-plus feeds in
 *     different languages, and every feed is an embed page rather than an HLS
 *     file. There is no score, no minute and no live status in the payload, so
 *     nothing here pretends to be a scoreboard.
 *
 * Sharing a page would mean one of the two had to lie about what it knows.
 */

/** Below this the feed list is a list, not something worth a badge. */
const SOURCE_BADGE_THRESHOLD = 1;

function TeamBadge({ name, src }: { name: string; src?: string }) {
  const [broken, setBroken] = useState(false);
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');

  if (!src || broken) {
    return (
      <span
        aria-hidden="true"
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-raised text-[10px] font-bold text-text-secondary ring-1 ring-border"
      >
        {initials || '?'}
      </span>
    );
  }

  return (
    <img
      src={src}
      alt=""
      aria-hidden="true"
      loading="lazy"
      decoding="async"
      onError={() => setBroken(true)}
      className="h-9 w-9 shrink-0 rounded-full bg-surface-raised object-contain p-0.5 ring-1 ring-border"
    />
  );
}

function MatchCard({
  match,
  selected,
  onSelect,
}: {
  match: SportSrcMatch;
  selected: boolean;
  onSelect: () => void;
}) {
  const kickoff = match.startsAt ? new Date(match.startsAt).toISOString() : undefined;
  const when = formatKickoffLabel(kickoff);

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={
        'w-full rounded-xl border p-3 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ' +
        (selected
          ? 'border-accent bg-surface-raised'
          : 'border-border bg-surface hover:border-accent/60 hover:bg-surface-raised')
      }
    >
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-text-secondary">
          <Clock className="h-3 w-3" aria-hidden="true" />
          {when ?? 'Kick-off TBC'}
        </span>
        {match.popular && (
          <Badge className="gap-1 border border-amber-500/30 bg-amber-500/10 px-1.5 py-0 text-[10px] text-amber-200">
            <Star className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
            Popular
          </Badge>
        )}
      </div>

      <div className="mt-2.5 flex items-center gap-3">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <TeamBadge name={match.homeTeam} src={match.homeBadge} />
          <span className="truncate text-sm font-semibold text-foreground">{match.homeTeam}</span>
        </div>
        <span className="shrink-0 text-[10px] font-bold uppercase tracking-widest text-text-tertiary">
          vs
        </span>
        <div className="flex min-w-0 flex-1 items-center justify-end gap-2 text-right">
          <span className="truncate text-sm font-semibold text-foreground">{match.awayTeam}</span>
          <TeamBadge name={match.awayTeam} src={match.awayBadge} />
        </div>
      </div>
    </button>
  );
}

function SourceList({
  sources,
  active,
  onPick,
}: {
  sources: SportSrcSource[];
  active: SportSrcSource | null;
  onPick: (source: SportSrcSource) => void;
}) {
  return (
    <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2" aria-label="Available feeds">
      {sources.map((source) => {
        const isActive = active?.embedUrl === source.embedUrl;
        return (
          <li key={source.embedUrl}>
            <button
              type="button"
              onClick={() => onPick(source)}
              aria-pressed={isActive}
              className={
                'flex w-full items-center gap-2 rounded-lg border px-3 py-2 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ' +
                (isActive
                  ? 'border-accent bg-surface-raised'
                  : 'border-border bg-surface hover:border-accent/60 hover:bg-surface-raised')
              }
            >
              <Languages className="h-3.5 w-3.5 shrink-0 text-text-tertiary" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-semibold text-foreground">
                  {source.language}
                </span>
                <span className="block text-[10px] text-text-secondary">
                  Feed {source.streamNo} · {formatViewers(source.viewers)} watching
                </span>
              </span>
              <Badge
                className={
                  'shrink-0 px-1.5 py-0 text-[9px] font-bold ' +
                  (source.hd
                    ? 'border border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                    : 'border border-border bg-surface-raised text-text-secondary')
                }
              >
                {source.hd ? 'HD' : 'SD'}
              </Badge>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export function BroadcastsPage() {
  const { categories, category, setCategory, matches, loading, error, updatedAt, refetch } =
    useSportSrcStreams();
  const [selected, setSelected] = useState<SportSrcMatch | null>(null);
  const [activeFeed, setActiveFeed] = useState<SportSrcSource | null>(null);
  const { sources, loading: feedsLoading, error: feedsError, refetch: retryFeeds } =
    useSportSrcSources(selected);

  const activeCategory = useMemo(
    () => categories.find((entry) => entry.id === category)?.name ?? category,
    [categories, category],
  );

  function chooseMatch(match: SportSrcMatch) {
    setSelected((prev) => (prev?.id === match.id ? prev : match));
    // A different fixture must never inherit the previous one's player.
    setActiveFeed(null);
  }

  function chooseCategory(next: string) {
    setCategory(next);
    setSelected(null);
    setActiveFeed(null);
  }

  return (
    <PageContainer className="py-8 sm:py-10">
      <header className="mb-6">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <Radio className="h-6 w-6 text-accent" aria-hidden="true" />
          <h1 className="text-2xl font-bold text-foreground sm:text-3xl">Broadcasts</h1>
          <Badge className="border border-border bg-surface-raised text-text-secondary">
            <Tv className="mr-1 h-3 w-3" aria-hidden="true" />
            Independent provider
          </Badge>
        </div>
        <p className="max-w-3xl text-sm text-text-secondary sm:text-base">
          Every fixture that has a live broadcast attached, with all of its feeds — language
          variants, HD and SD. Pick a match, then pick a feed.
        </p>
      </header>

      {/* Honest disclosure: this page embeds third-party players. */}
      <div
        className="mb-6 flex flex-wrap items-start gap-3 rounded-lg border border-sky-500/30 bg-sky-500/10 p-3 text-sm text-sky-100"
        role="note"
      >
        <Sparkles className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <p className="flex-1">
          Feeds are hosted by an external provider and open in their player, which carries its own
          advertising. Scores and match facts stay on the{' '}
          <Link className="font-semibold underline underline-offset-2" to="/streams">
            live streams
          </Link>{' '}
          page — this page only lists what is being broadcast.
        </p>
      </div>

      {/* Sport chips */}
      <div className="mb-6" aria-label="Choose a sport">
        <div className="flex flex-wrap gap-2">
          {categories.map((entry) => {
            const isActive = entry.id === category;
            return (
              <button
                key={entry.id}
                type="button"
                onClick={() => chooseCategory(entry.id)}
                aria-pressed={isActive}
                className={
                  'min-h-9 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ' +
                  (isActive
                    ? 'border-accent bg-accent text-background'
                    : 'border-border bg-surface text-text-secondary hover:bg-surface-raised hover:text-foreground')
                }
              >
                {entry.name}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
        {/* Listing */}
        <section aria-label={`${activeCategory} broadcasts`}>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-text-secondary">
              {activeCategory} · {matches.length} {matches.length === 1 ? 'match' : 'matches'}
            </h2>
            <div className="flex items-center gap-2">
              {updatedAt && (
                <span className="text-[11px] text-text-tertiary">
                  Updated {relativeUpdated(updatedAt)}
                </span>
              )}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={refetch}
                className="h-7 gap-1.5 px-2 text-xs"
              >
                <RefreshCw className="h-3 w-3" aria-hidden="true" />
                Refresh
              </Button>
            </div>
          </div>

          {loading && matches.length === 0 && (
            <Card className="flex items-center justify-center gap-3 border-border bg-surface p-10 text-text-secondary">
              <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
              <span role="status">Loading broadcasts…</span>
            </Card>
          )}

          {error && !loading && (
            <Card className="border-amber-500/30 bg-amber-500/10 p-5 text-sm text-amber-100">
              <div className="flex items-start gap-3">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <div className="flex-1">
                  <p role="status">{error}</p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={refetch}
                    className="mt-3 border-amber-400/40 text-amber-100 hover:bg-amber-500/20"
                  >
                    <RefreshCw className="mr-1.5 h-3 w-3" aria-hidden="true" />
                    Try again
                  </Button>
                </div>
              </div>
            </Card>
          )}

          {!loading && !error && matches.length === 0 && (
            <Card className="border-border bg-surface p-8 text-center">
              <Radio className="mx-auto mb-3 h-8 w-8 text-text-tertiary" aria-hidden="true" />
              <p className="font-semibold text-foreground">No broadcasts listed</p>
              <p className="mt-1 text-sm text-text-secondary">
                The provider has no {activeCategory.toLowerCase()} fixtures with a stream right now.
              </p>
            </Card>
          )}

          {matches.length > 0 && (
            <div className="space-y-2">
              {matches.map((match) => (
                <MatchCard
                  key={match.id}
                  match={match}
                  selected={selected?.id === match.id}
                  onSelect={() => chooseMatch(match)}
                />
              ))}
            </div>
          )}
        </section>

        {/* Player / feeds */}
        <section aria-label="Feeds for the selected match" className="lg:sticky lg:top-4 lg:self-start">
          {!selected ? (
            <Card className="border-border bg-surface p-8 text-center">
              <Play className="mx-auto mb-3 h-8 w-8 text-text-tertiary" aria-hidden="true" />
              <p className="font-semibold text-foreground">Select a fixture</p>
              <p className="mt-1 text-sm text-text-secondary">
                Its feeds and player appear here without leaving the page.
              </p>
            </Card>
          ) : (
            <Card className="overflow-hidden border-border bg-surface">
              <div className="flex items-start justify-between gap-3 border-b border-border p-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-foreground">{selected.title}</p>
                  <p className="text-[11px] text-text-secondary">
                    {selected.startsAt
                      ? formatKickoffLabel(new Date(selected.startsAt).toISOString())
                      : 'Kick-off time not published'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelected(null);
                    setActiveFeed(null);
                  }}
                  aria-label="Close the selected match"
                  className="rounded-md p-1 text-text-secondary hover:bg-surface-raised hover:text-foreground"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <div className="border-b border-border bg-background p-0">
                {activeFeed ? (
                  <div className="relative aspect-video w-full bg-black">
                    {/*
                      The provider's own integration note: render their player in
                      an iframe with standard permissions and DO NOT add the
                      `sandbox` attribute — it breaks the player's scripts and
                      anti-bot checks. Referrer policy is likewise left at the
                      browser default because their edge inspects it.
                    */}
                    <iframe
                      key={activeFeed.embedUrl}
                      src={activeFeed.embedUrl}
                      title={`${selected.title} — ${activeFeed.language}`}
                      className="absolute inset-0 h-full w-full"
                      allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
                      allowFullScreen
                    />
                  </div>
                ) : (
                  <div className="flex aspect-video w-full flex-col items-center justify-center gap-2 bg-background-deep text-center">
                    <Tv className="h-8 w-8 text-text-tertiary" aria-hidden="true" />
                    <p className="text-xs text-text-secondary">
                      {feedsLoading
                        ? 'Loading feeds…'
                        : sources.length > 0
                          ? 'Choose a feed below to start watching'
                          : 'No feeds to show yet'}
                    </p>
                  </div>
                )}
              </div>

              <div className="p-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-text-secondary">
                    <Signal className="h-3 w-3" aria-hidden="true" />
                    {sources.length > 0
                      ? `${sources.length} ${sources.length === 1 ? 'feed' : 'feeds'}`
                      : 'Feeds'}
                    {sources.length > SOURCE_BADGE_THRESHOLD && activeFeed
                      ? ` · watching ${activeFeed.language}`
                      : ''}
                  </p>
                  {activeFeed ? (
                    <a
                      href={activeFeed.embedUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-accent hover:underline"
                    >
                      Open in new tab
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-text-tertiary">
                      Open in new tab
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </span>
                  )}
                </div>

                {feedsLoading && sources.length === 0 && (
                  <p className="flex items-center gap-2 py-3 text-sm text-text-secondary">
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span role="status">Loading feeds…</span>
                  </p>
                )}

                {feedsError && !feedsLoading && (
                  <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-100">
                    <p role="status">{feedsError}</p>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={retryFeeds}
                      className="mt-2 border-amber-400/40 text-amber-100 hover:bg-amber-500/20"
                    >
                      <RefreshCw className="mr-1.5 h-3 w-3" aria-hidden="true" />
                      Retry feeds
                    </Button>
                  </div>
                )}

                {sources.length > 0 && (
                  <SourceList sources={sources} active={activeFeed} onPick={setActiveFeed} />
                )}

                <p className="mt-3 text-[11px] leading-relaxed text-text-tertiary">
                  Streams are supplied and hosted by a third party. ScoreHub does not host, control
                  or verify their availability, and their player may show advertising.
                </p>
              </div>
            </Card>
          )}
        </section>
      </div>
    </PageContainer>
  );
}

export default BroadcastsPage;
