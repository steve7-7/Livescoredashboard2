// One broadcast, on its own page — `/broadcasts/:source/:sport/:id`.
//
// The listing answers "what is on"; this answers "play me that one". It is a
// page rather than a panel so a broadcast can be linked to, shared, reloaded
// and bookmarked. The URL carries everything the detail call needs (see
// services/broadcastLinks), which is what lets a cold link render without a
// listing to look itself up in.
//
// Three honesty rules, carried over from the panel this replaced:
//
//   • Never claim a feed before the provider has answered. Before that it says
//     "Preparing…" with the button disabled; a play button that does nothing is
//     worse than an honest wait.
//   • A 404 is not a network error. The provider prunes fixtures from its
//     catalogue once they end, so an old link genuinely stops existing — that
//     gets its own explanation, not "check your connection".
//   • The page only repeats what the provider said. No invented score, no
//     invented kick-off time, no invented feed count.

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import {
  AlertTriangle,
  ArrowLeft,
  CalendarOff,
  ExternalLink,
  Loader2,
  MapPin,
  Play,
  RefreshCw,
  Signal,
  Users,
} from 'lucide-react';
import { PageContainer } from '../components/ui/PageContainer';
import { Card } from '../components/ui/card';
import { Button } from '../components/ui/button';
import { FeedList } from '../components/broadcasts/FeedList';
import { MatchArtwork } from '../components/broadcasts/MatchArtwork';
import { formatKickoffLabel } from '../services/matchTime';
import { broadcastPath, readBroadcastRoute } from '../services/broadcastLinks';
import type { SportSrcFeed, SportSrcMatch } from '../services/sportSrcStreams';
import { useBroadcastDetail } from '../hooks/useBroadcasts';
import { sportCategoryIcon } from '../data/sportCategoryIcons';
import { setPageMeta } from '@/utils/seoMeta';
import { absoluteUrl } from '@/utils/siteUrl';

const BACK_TO_LISTING = (
  <Link
    to="/broadcasts"
    className="inline-flex items-center gap-1.5 text-xs font-semibold text-text-secondary transition-colors hover:text-foreground"
  >
    <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
    All broadcasts
  </Link>
);

/** Live / kick-off / ended — the same vocabulary the listing cards use. */
function StatusChip({ match }: { match: SportSrcMatch }) {
  if (match.status === 'live') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-red-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-red-300 ring-1 ring-red-500/30">
        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-400" aria-hidden="true" />
        {match.statusDetail ?? 'Live'}
      </span>
    );
  }

  if (match.status === 'finished') {
    return (
      <span className="rounded-full border border-border bg-surface-raised px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-text-secondary">
        Ended
      </span>
    );
  }

  const when = formatKickoffLabel(
    match.startsAt ? new Date(match.startsAt).toISOString() : undefined,
  );

  return (
    <span className="rounded-full border border-border bg-surface-raised px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-text-secondary">
      {when ?? 'Kick-off TBC'}
    </span>
  );
}

/** A dead end that is not an error: it explains itself and offers a way on. */
function Notice({
  icon,
  title,
  body,
  children,
}: {
  icon: ReactNode;
  title: string;
  body: string;
  children?: ReactNode;
}) {
  return (
    <Card className="border-border bg-surface p-8 text-center">
      <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full border border-border bg-surface-raised text-text-secondary">
        {icon}
      </div>
      <p className="text-base font-bold text-foreground">{title}</p>
      <p className="mx-auto mt-1 max-w-md text-sm text-text-secondary">{body}</p>
      {children && <div className="mt-4 flex flex-wrap items-center justify-center gap-2">{children}</div>}
    </Card>
  );
}

export function BroadcastMatchPage() {
  const { source = '', sport = '', id = '' } = useParams();
  const location = useLocation();
  const route = useMemo(() => readBroadcastRoute({ source, sport, id }), [source, sport, id]);

  // The hook reloads when this object changes, so it is memoised on the route
  // rather than rebuilt every render — otherwise every render would be a request.
  const target = useMemo(
    () => (route ? { id: route.id, source: route.source, sport: route.sport } : null),
    [route],
  );

  const { detail, loading, error, status, refetch } = useBroadcastDetail(target);
  const playbackKey = JSON.stringify([source, sport, id]);
  const [selection, setSelection] = useState<{key: string; feed: SportSrcFeed} | null>(null);
  const activeFeed = selection?.key === playbackKey ? selection.feed : null;
  const setActiveFeed = (feed: SportSrcFeed | null) => setSelection(feed ? {key: playbackKey, feed} : null);
  const autoStarted = useRef<string | null>(null);
  const intent = location.state?.broadcastPlayback;
  const autoRequested = ((route?.source === 'v1' && route.sport !== 'football') ||
    (route?.source === 'v2' && route.sport === 'football')) &&
    intent?.source === route.source && intent?.sport === route.sport && intent?.id === route.id;

  useEffect(() => {
    // Only a matching card click may select a player. No grid/cold-link autoplay,
    // guessed embed parameters, upstream routing changes or stale-detail reuse.
    if (!autoRequested || loading || error || autoStarted.current === playbackKey || !route ||
        detail?.match?.id !== route.id || detail.match.sport !== route.sport || detail.match.source !== route.source) return;
    const first = detail.feeds[0];
    if (!first) return;
    autoStarted.current = playbackKey;
    setSelection({key: playbackKey, feed: first});
  }, [autoRequested, playbackKey, detail, loading, error, route]);

  const match = detail?.match ?? null;
  const feeds = detail?.feeds ?? [];
  const title = match?.title ?? 'Broadcast';
  const gone = status === 404;
  const waiting = loading && !detail;

  useEffect(() => {
    if (!route) {
      setPageMeta('broadcasts', {
        title: 'Broadcast not found | ScoreHub',
        description:
          'This broadcast link is incomplete. Browse every fixture with a live broadcast on ScoreHub instead.',
        canonicalUrl: absoluteUrl('/broadcasts'),
        robots: 'noindex, follow',
      });
      return;
    }

    if (gone) {
      setPageMeta('broadcasts', {
        title: 'Broadcast no longer available | ScoreHub',
        description:
          'This fixture has been dropped by the broadcast provider. Browse what is being broadcast right now on ScoreHub.',
        canonicalUrl: absoluteUrl('/broadcasts'),
        robots: 'noindex, follow',
      });
      return;
    }

    if (!match) return;

    setPageMeta('broadcasts', {
      title: `${match.title} live stream and feeds | ScoreHub`,
      description:
        feeds.length > 0
          ? `Watch ${match.title}${
              match.league.name && match.league.name !== 'Broadcasts'
                ? ` in the ${match.league.name}`
                : ''
            }: ${feeds.length} ${feeds.length === 1 ? 'feed' : 'feeds'} with language and HD options, plus the venue and referee.`
          : `${match.title}: feeds, venue and referee. The provider has not announced a feed for this broadcast yet.`,
      canonicalUrl: absoluteUrl(broadcastPath(match)),
    });
  }, [route, gone, match, feeds.length]);

  /** Start the first announced feed — the artwork's one obvious way in. */
  function playFirstFeed() {
    const first = feeds[0];
    if (first) setActiveFeed(first);
  }

  return (
    <PageContainer className="py-8 sm:py-10">
      {BACK_TO_LISTING}

      {!route ? (
        <div className="mt-4">
          <Notice
            icon={<AlertTriangle className="h-5 w-5" aria-hidden="true" />}
            title="That broadcast link is not valid"
            body="A broadcast page needs the API, the sport and the match id. One of them is missing or malformed, so there is nothing to play."
          >
            <Button type="button" onClick={() => window.history.back()} variant="outline" size="sm">
              Go back
            </Button>
          </Notice>
        </div>
      ) : gone ? (
        <div className="mt-4">
          <Notice
            icon={<CalendarOff className="h-5 w-5" aria-hidden="true" />}
            title="This broadcast is no longer available"
            body="The provider drops a fixture from its catalogue once it has finished, so old broadcast links stop working rather than play something else. If the match is on now, it is on the broadcasts page."
          >
            <Button type="button" variant="outline" size="sm" onClick={refetch}>
              <RefreshCw className="mr-1.5 h-3 w-3" aria-hidden="true" />
              Check again
            </Button>
            <Link
              to="/broadcasts"
              className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-border bg-surface px-3 text-xs font-semibold text-text-secondary transition-colors hover:text-foreground"
            >
              Browse what is on now
            </Link>
          </Notice>
        </div>
      ) : (
        <>
          <div className="mx-auto w-full max-w-5xl">
            <header className="mb-5 mt-3">
              <h1 className="text-2xl font-bold text-foreground sm:text-3xl">{title}</h1>
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-text-secondary">
                {match && <StatusChip match={match} />}
                {match?.league.name && match.league.name !== 'Broadcasts' && (
                  <span className="font-semibold text-foreground">{match.league.name}</span>
                )}
                {match?.league.round && <span>{match.league.round}</span>}
                {match?.startsAt && (
                  <span>{formatKickoffLabel(new Date(match.startsAt).toISOString())}</span>
                )}
                {!match && !waiting && !error && (
                  <span className="uppercase tracking-wider">
                    <span aria-hidden="true" className="mr-1 normal-case">
                      {sportCategoryIcon(route.sport)}
                    </span>
                    {route.sport.replace(/-/g, ' ')}
                  </span>
                )}
              </div>
            </header>

          {!detail && waiting && (
            <Card className="border-border bg-surface p-10 text-center" role="status">
              <Loader2 className="mx-auto h-6 w-6 animate-spin text-text-tertiary" aria-hidden="true" />
              <p className="mt-3 text-sm text-text-secondary">Loading this broadcast…</p>
            </Card>
          )}

          {!detail && error && !loading && (
            <Notice
              icon={<AlertTriangle className="h-5 w-5" aria-hidden="true" />}
              title="The feeds could not be loaded"
              body={error}
            >
              <Button type="button" variant="outline" size="sm" onClick={refetch}>
                <RefreshCw className="mr-1.5 h-3 w-3" aria-hidden="true" />
                Try again
              </Button>
            </Notice>
          )}

          {/* Player, then its feeds, in one column: a 16:9 player and a sidebar
              of match facts do not both fit above the fold. */}
          {detail && (
            <Card className="overflow-hidden border-border bg-surface">
                <div className="border-b border-border bg-background">
                  {activeFeed ? (
                    <div className="relative aspect-video w-full bg-black">
                      {/*
                        The provider's own integration note: render their player
                        in an iframe with standard permissions and DO NOT add the
                        `sandbox` attribute — it breaks the player's scripts and
                        anti-bot checks. The referrer policy is left at the
                        browser default because their edge inspects it.
                      */}
                      <iframe
                        key={activeFeed.embedUrl}
                        src={activeFeed.embedUrl}
                        title={`${title} — ${activeFeed.language}`}
                        className="absolute inset-0 h-full w-full"
                        allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
                        allowFullScreen
                      />
                    </div>
                  ) : match ? (
                    <MatchArtwork match={match} variant="hero">
                      <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-gradient-to-t from-black/70 via-black/20 to-transparent px-4 text-center">
                        <button
                          type="button"
                          onClick={playFirstFeed}
                          disabled={feeds.length === 0}
                          className={
                            'inline-flex min-h-11 items-center gap-2 rounded-full px-5 py-2 text-sm font-bold transition-transform focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ' +
                            (feeds.length > 0
                              ? 'bg-accent text-background hover:scale-105'
                              : 'cursor-not-allowed bg-white/15 text-white/60')
                          }
                        >
                          <Play className="h-4 w-4" aria-hidden="true" />
                          {feeds.length > 0 ? 'Watch now' : 'Preparing…'}
                        </button>
                        <p className="text-xs font-medium text-white/85">
                          {feeds.length > 0
                            ? `${feeds.length} ${feeds.length === 1 ? 'feed' : 'feeds'} ready · ${feeds[0].language}${feeds[0].hd ? ' HD' : ''}`
                            : 'No feeds announced yet'}
                        </p>
                      </div>
                    </MatchArtwork>
                  ) : (
                    /* Feeds without a fixture row: still playable, honestly bare. */
                    <div className="flex aspect-video w-full flex-col items-center justify-center gap-3 bg-surface-raised px-4 text-center">
                      <button
                        type="button"
                        onClick={playFirstFeed}
                        disabled={feeds.length === 0}
                        className={
                          'inline-flex min-h-11 items-center gap-2 rounded-full px-5 py-2 text-sm font-bold transition-transform focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ' +
                          (feeds.length > 0
                            ? 'bg-accent text-background hover:scale-105'
                            : 'cursor-not-allowed bg-white/15 text-white/60')
                        }
                      >
                        <Play className="h-4 w-4" aria-hidden="true" />
                        {feeds.length > 0 ? 'Watch now' : 'Preparing…'}
                      </button>
                      <p className="text-xs font-medium text-text-secondary">
                        {feeds.length > 0
                          ? `${feeds.length} ${feeds.length === 1 ? 'feed' : 'feeds'} ready`
                          : 'No feeds announced yet'}
                      </p>
                    </div>
                  )}
                </div>

                {activeFeed && autoRequested && (
                  <p className="px-3 pt-3 text-xs text-text-secondary">If video or sound does not start, press Play inside the provider player. You can also choose another feed below.</p>
                )}
                <div className="p-3">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-text-secondary">
                      <Signal className="h-3 w-3" aria-hidden="true" />
                      {feeds.length > 0
                        ? `${feeds.length} ${feeds.length === 1 ? 'feed' : 'feeds'}`
                        : 'Feeds'}
                      {activeFeed ? ` · watching ${activeFeed.language}` : ''}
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

                  {(detail.venue || detail.referee) && (
                    <p className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-text-tertiary">
                      {detail.venue?.stadium && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3 w-3" aria-hidden="true" />
                          {detail.venue.stadium}
                          {detail.venue.city ? `, ${detail.venue.city}` : ''}
                        </span>
                      )}
                      {detail.referee && (
                        <span className="inline-flex items-center gap-1">
                          <Users className="h-3 w-3" aria-hidden="true" />
                          {detail.referee}
                        </span>
                      )}
                    </p>
                  )}

                  {feeds.length > 0 && (
                    <FeedList feeds={feeds} active={activeFeed} onPick={setActiveFeed} />
                  )}

                  {error && feeds.length === 0 && (
                    <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-100">
                      <p role="status">{error}</p>
                    </div>
                  )}

                  <p className="mt-3 text-[11px] leading-relaxed text-text-tertiary">
                    Streams are supplied and hosted by a third party. ScoreHub does not host,
                    control or verify their availability, and their player may show advertising.
                  </p>
                </div>
              </Card>
          )}
          </div>
        </>
      )}
    </PageContainer>
  );
}

export default BroadcastMatchPage;
