import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Card } from '@/app/components/ui/card';
import { Badge } from '@/app/components/ui/badge';
import { Button } from '@/app/components/ui/button';
import {
  Film,
  Loader2,
  Play,
  RefreshCw,
  X,
  Clock,
  Trophy,
  AlertCircle,
  Calendar,
  Share2,
  Check,
} from 'lucide-react';
import { projectId, publicAnonKey } from '/utils/supabase/info';
import { absoluteUrl } from '@/utils/siteUrl';
import { setPageMeta } from '@/utils/seoMeta';
import {
  fetchEspnClipVideos,
  fetchEspnVideoHighlights,
  type EspnVideoHighlight,
} from '@/app/services/espnVideos';
import {
  fetchEspnFinishedMatches,
  fetchMatchEspnVideos,
  fetchMatchHighlightVideos,
  isDirectMediaUrl,
  mergeFinishedMatches,
  youtubeSearchUrl,
  type FinishedMatch,
  type HighlightVideo,
} from '@/app/services/matchHighlights';

interface HighlightsPayload {
  success: boolean;
  matches: FinishedMatch[];
  error?: string;
  note?: string;
}

/**
 * What the shared player modal shows: the video's title, one line of context
 * (scoreline for match cards, league/teams for ESPN rail clips) and the
 * playable video. Keeping the modal agnostic lets the ESPN rail reuse it
 * without a FinishedMatch.
 */
interface PlayerSelection {
  title: string;
  subtitle: string;
  video: HighlightVideo;
  /**
   * Every playable clip for this fixture (or clip record). With more than
   * one entry the player renders a switchable filmstrip under the video and
   * auto-advances when a clip ends.
   */
  queue?: HighlightVideo[];
  /** Deep link that re-opens this exact clip on the highlights page. */
  shareUrl?: string;
}

function matchSubtitle(m: FinishedMatch): string {
  return `${m.homeTeam} ${m.homeScore ?? ''} - ${m.awayScore ?? ''} ${m.awayTeam} · ${m.league}`;
}

/** Videos actually watchable in the player (direct media or iframe-able). */
function playableVideos(videos: HighlightVideo[]): HighlightVideo[] {
  return videos.filter((v) => v.url && (isDirectMediaUrl(v.url) || isEmbeddable(v.url)));
}

/** Shareable URL re-opening this exact clip for a fixture on the page. */
function clipShareUrl(m: FinishedMatch, v: HighlightVideo): string {
  return `${window.location.origin}/highlights?match=${encodeURIComponent(m.id)}&clip=${encodeURIComponent(v.url)}`;
}

const FALLBACK: FinishedMatch[] = [
  {
    id: 'demo-1',
    homeTeam: 'Arsenal',
    awayTeam: 'Chelsea',
    league: 'Premier League',
    homeScore: 2,
    awayScore: 1,
    videos: [
      { title: 'Full Match Highlights', url: '', duration: '6:12', category: 'match-highlights' },
      { title: "All Goals", url: '', duration: '2:08', category: 'goal' },
    ],
  },
  {
    id: 'demo-2',
    homeTeam: 'Manchester City',
    awayTeam: 'Liverpool',
    league: 'Premier League',
    homeScore: 3,
    awayScore: 2,
    videos: [{ title: 'Extended Highlights', url: '', duration: '10:45', category: 'match-highlights' }],
  },
  {
    id: 'demo-3',
    homeTeam: 'Real Madrid',
    awayTeam: 'Barcelona',
    league: 'La Liga',
    homeScore: 2,
    awayScore: 2,
    videos: [{ title: 'El Clásico — Full Highlights', url: '', duration: '8:30', category: 'match-highlights' }],
  },
];

function isEmbeddable(url: string): boolean {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, '');
    if (u.protocol !== 'https:') return false;
    // YouTube search/channel pages refuse to be iframed (X-Frame-Options).
    // Only the actual players (watch/shorts/embed) may go in the iframe.
    if (host.endsWith('youtube.com')) {
      return u.pathname === '/watch' || u.pathname.startsWith('/shorts/') || u.pathname.startsWith('/embed/');
    }
    return (
      host.endsWith('youtu.be') ||
      host.endsWith('dailymotion.com') ||
      host.endsWith('streamable.com') ||
      host.endsWith('streamff.com') ||
      host.endsWith('highlightly.net') ||
      host.endsWith('footballia.eu')
    );
  } catch {
    return false;
  }
}

function toEmbedUrl(url: string): string {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, '');
    if (host === 'youtube.com' && u.pathname === '/watch') {
      return `https://www.youtube.com/embed/${u.searchParams.get('v') ?? ''}`;
    }
    if (host === 'youtube.com' && u.pathname.startsWith('/shorts/')) {
      return `https://www.youtube.com/embed/${u.pathname.split('/')[2]}`;
    }
    if (host === 'youtu.be') {
      return `https://www.youtube.com/embed/${u.pathname.slice(1)}`;
    }
    if (host.endsWith('dailymotion.com') && u.pathname.startsWith('/video/')) {
      return `https://www.dailymotion.com/embed/video/${u.pathname.split('/')[2]}`;
    }
    return url;
  } catch {
    return url;
  }
}

function groupByLeague(matches: FinishedMatch[]): Array<{ league: string; items: FinishedMatch[] }> {
  const map = new Map<string, FinishedMatch[]>();
  for (const m of matches) {
    const key = m.league || 'Football';
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push(m);
  }
  return Array.from(map.entries())
    .map(([league, items]) => ({ league, items }))
    .sort((a, b) => b.items.length - a.items.length);
}

function formatFinishedAt(raw?: string): string {
  if (!raw) return 'Recently finished';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return 'Recently finished';
  return d.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function HighlightsPage() {
  const [matches, setMatches] = useState<FinishedMatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [demo, setDemo] = useState(false);
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [selected, setSelected] = useState<PlayerSelection | null>(null);
  const [activeFilter, setActiveFilter] = useState<'all' | 'with-video'>('all');
  /** ESPN rail clip currently being resolved to a playable file. */
  const [resolvingClip, setResolvingClip] = useState<string | null>(null);
  // Shareable deep links: /highlights?match={id}&clip={video-url} re-opens
  // the page with that exact clip already playing (copied from the player).
  const [searchParams] = useSearchParams();
  const deepMatchId = searchParams.get('match');
  const deepClipUrl = searchParams.get('clip');

  // ESPN latest-video rail — pulled from ESPN's public video news across top leagues.
  const [espnVideos, setEspnVideos] = useState<EspnVideoHighlight[]>([]);
  const [espnLoading, setEspnLoading] = useState(true);
  const [espnError, setEspnError] = useState<string | null>(null);

  const loadEspnVideos = async () => {
    setEspnLoading(true);
    setEspnError(null);
    try {
      const vids = await fetchEspnVideoHighlights();
      setEspnVideos(vids);
    } catch (e) {
      setEspnVideos([]);
      setEspnError(e instanceof Error ? e.message : 'Unable to load ESPN clips.');
    } finally {
      setEspnLoading(false);
    }
  };

  const load = async () => {
    setLoading(true);
    setError(null);
    // The provider supplies playable videos; ESPN supplies the long tail of
    // finished scores. Either source failing still leaves the other.
    let providerList: FinishedMatch[] = [];
    let providerNote = '';
    let providerError: string | null = null;
    try {
      const res = await fetch(
        `https://${projectId}.supabase.co/functions/v1/make-server-ed1dd9fb/highlights/finished`,
        { headers: { Authorization: `Bearer ${publicAnonKey}` } },
      );
      const text = await res.text();
      let payload: HighlightsPayload;
      try {
        payload = text ? JSON.parse(text) : { success: false, matches: [] };
      } catch {
        throw new Error('Highlights endpoint returned an invalid response.');
      }

      if (!payload.success) {
        throw new Error(payload.error ?? 'Failed to load highlights.');
      }

      providerList = payload.matches ?? [];
      providerNote = payload.note ?? '';
    } catch (e) {
      providerError = e instanceof Error ? e.message : 'Unable to load highlights.';
    }

    let espnFinals: FinishedMatch[] = [];
    try {
      espnFinals = await fetchEspnFinishedMatches();
    } catch {
      espnFinals = [];
    }

    // Video-less provider cards stay hidden when playable ones exist (previous
    // behavior); they still get to match ESPN finals when nothing playable
    // came back.
    const providerWithVideos = providerList.filter((m) => m.videos.some((v) => v.url));
    const providerKept = providerWithVideos.length > 0 ? providerWithVideos : providerList;
    const merged = mergeFinishedMatches(providerKept, espnFinals);
    if (merged.length === 0) {
      // Nothing live from either source — demo examples so the page never
      // renders as an empty shell.
      setMatches(FALLBACK);
      setDemo(true);
      setError(providerError);
    } else {
      setMatches(merged);
      setDemo(providerList.length > 0 && espnFinals.length === 0 ? Boolean(providerNote) : false);
      setError(null);
    }
    setLoading(false);
  };

  // Play a card's video — or, for video-less cards (ESPN finals, not-yet-
  // published), resolve highlights on demand and open the same player.
  // Provider edge first, then the match's own ESPN summary clips (ESPN-hosted
  // MP4/HLS), then a YouTube-search modal so the card is never a dead end.
  // The search fallback is NOT attached to the match's videos — it isn't a
  // real clip, so the "with video" stats/filter must stay honest.
  const resolveAndPlay = async (m: FinishedMatch) => {
    const direct = m.videos.find((v) => v.url);
    if (direct) {
      const queue = playableVideos(m.videos);
      setSelected({
        title: direct.title,
        subtitle: matchSubtitle(m),
        video: direct,
        queue: queue.length > 1 ? queue : undefined,
        shareUrl: clipShareUrl(m, direct),
      });
      return;
    }
    if (resolvingId) return;
    setResolvingId(m.id);
    try {
      let videos = await fetchMatchHighlightVideos(m);
      if (videos.length === 0) videos = await fetchMatchEspnVideos(m);
      if (videos.length > 0) {
        const updated = { ...m, videos };
        setMatches((prev) => prev.map((x) => (x.id === m.id ? updated : x)));
        const queue = playableVideos(videos);
        setSelected({
          title: videos[0].title,
          subtitle: matchSubtitle(updated),
          video: videos[0],
          queue: queue.length > 1 ? queue : undefined,
          shareUrl: queue.some((v) => v.url === videos[0].url) ? clipShareUrl(updated, videos[0]) : undefined,
        });
      } else {
        setSelected({
          title: 'Search highlights on YouTube',
          subtitle: matchSubtitle(m),
          video: { title: 'Search highlights on YouTube', url: youtubeSearchUrl(m), category: 'search' },
        });
      }
    } finally {
      setResolvingId((cur) => (cur === m.id ? null : cur));
    }
  };

  /**
   * Play a card from the ESPN "Latest video clips" rail: resolve the clip's
   * playable file lazily (ESPN clip-record API — cached, shared in-flight)
   * and open the same player modal the match cards use. When ESPN has not
   * published a media file yet, the player offers the clip page in a new tab
   * so the play button is never a dead end.
   */
  const playEspnClip = async (clip: EspnVideoHighlight) => {
    if (resolvingClip) return;
    setResolvingClip(clip.id);
    const subtitle = `${clip.leagueLabel}${
      clip.teamLabels.length > 0 ? ` · ${clip.teamLabels.join(' vs ')}` : ''
    }`;
    try {
      const videos = await fetchEspnClipVideos(clip);
      const playable = videos.find((v) => v.url);
      const queue = playableVideos(videos);
      setSelected(
        playable
          ? {
              title: clip.title,
              subtitle,
              video: playable,
              queue: queue.length > 1 ? queue : undefined,
            }
          : {
              title: clip.title,
              subtitle,
              video: { title: clip.title, url: clip.link, category: 'clip' },
            },
      );
    } finally {
      setResolvingClip((cur) => (cur === clip.id ? null : cur));
    }
  };

  useEffect(() => {
    load();
    loadEspnVideos();
    setPageMeta('highlights', {
      title: 'Football Highlights & Match Recaps | ScoreHub',
      description:
        'Watch goals, full-time recaps and key moments from recently finished matches across the Premier League, La Liga and more.',
      canonicalUrl: absoluteUrl('/highlights'),
    });
  }, []);

  // Deep link #1 — URL params (?match={id}&clip={video-url}), written by the
  // player's "Copy clip link" button. Re-opens the exact clip when present,
  // otherwise the fixture's first video.
  useEffect(() => {
    if (loading || matches.length === 0 || !deepMatchId) return;
    const match = matches.find((m) => m.id === deepMatchId);
    if (!match) return;
    const videos = playableVideos(match.videos);
    const requested = deepClipUrl ? videos.find((v) => v.url === deepClipUrl) : undefined;
    const video = requested ?? videos.find((v) => v.url);
    requestAnimationFrame(() => {
      const grid = document.getElementById('highlights-grid');
      if (grid && typeof grid.scrollIntoView === 'function') {
        grid.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      if (video) {
        setSelected({
          title: video.title,
          subtitle: matchSubtitle(match),
          video,
          queue: videos.length > 1 ? videos : undefined,
          shareUrl: clipShareUrl(match, video),
        });
      } else {
        void resolveAndPlay(match);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once per load
  }, [loading, matches.length]);

  // Deep-link #2 — "Watch Highlights" button on the Match Detail page stashes
  // the fixture in sessionStorage before navigating here. Read it once, find
  // the matching finished card, and auto-open its first video.
  useEffect(() => {
    if (loading || matches.length === 0) return;
    let raw: string | null = null;
    try {
      raw = sessionStorage.getItem('highlights:open-fixture');
      if (raw) sessionStorage.removeItem('highlights:open-fixture');
    } catch {
      return;
    }
    if (!raw) return;
    let fixture: { homeTeam?: string; awayTeam?: string; league?: string } | null = null;
    try { fixture = JSON.parse(raw); } catch { return; }
    if (!fixture?.homeTeam || !fixture?.awayTeam) return;

    const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, ' ').replace(/\s+/g, ' ').trim();
    const home = norm(fixture.homeTeam);
    const away = norm(fixture.awayTeam);
    const match = matches.find((m) => {
      const mh = norm(m.homeTeam);
      const ma = norm(m.awayTeam);
      return (mh.includes(home) || home.includes(mh) || mh.startsWith(home.slice(0, 4))) &&
             (ma.includes(away) || away.includes(ma) || ma.startsWith(away.slice(0, 4)));
    });
    if (match) {
      const v = match.videos.find((x) => x.url);
      if (v) {
        // Defer to next frame so the grid is mounted.
        requestAnimationFrame(() => {
          const grid = document.getElementById('highlights-grid');
          if (grid && typeof grid.scrollIntoView === 'function') {
            grid.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }
          const videos = playableVideos(match.videos);
          setSelected({
            title: v.title,
            subtitle: matchSubtitle(match),
            video: v,
            queue: videos.length > 1 ? videos : undefined,
            shareUrl: clipShareUrl(match, v),
          });
        });
      } else {
        // Video-less card (ESPN final or not-yet-published) — resolve on demand.
        void resolveAndPlay(match);
      }
    }
  }, [loading, matches]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setSelected(null);
    }
    if (selected) window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selected]);

  const groups = useMemo(() => {
    const filtered = activeFilter === 'with-video'
      ? matches.filter((m) => m.videos.some((v) => v.url))
      : matches;
    return groupByLeague(filtered);
  }, [matches, activeFilter]);

  const totalVideos = matches.reduce((n, m) => n + m.videos.length, 0);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-12 lg:py-14">
      {/* Hero */}
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="mb-2 inline-flex items-center gap-2 rounded-full bg-emerald-500/20 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-emerald-300 ring-1 ring-emerald-500/30">
            <Film className="h-3.5 w-3.5" />
            Match Highlights
          </div>
          <h1 className="text-4xl font-black text-white tracking-tight sm:text-5xl">
            Finished Matches
          </h1>
          <p className="mt-2 max-w-2xl text-white sm:text-lg">
            Recaps, goals and key moments from recently concluded fixtures across every league we
            cover. Highlights appear within minutes of full time.
          </p>
        </div>
        <Button
          variant="outline"
          onClick={load}
          disabled={loading}
          className="border-border text-gray-200 hover:bg-surface-raised"
        >
          <RefreshCw className={`mr-2 h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
      </div>

      {/* Stats strip */}
      <div className="mb-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatPill icon={Trophy} label="Finished today" value={matches.length} />
        <StatPill icon={Play} label="Highlight clips" value={totalVideos} />
        <StatPill
          icon={Film}
          label="With video"
          value={matches.filter((m) => m.videos.some((v) => v.url)).length}
        />
        <StatPill
          icon={AlertCircle}
          label={demo ? 'Preview' : 'Live feed'}
          value={demo ? 'Demo' : 'Online'}
          tone={demo ? 'amber' : 'emerald'}
        />
      </div>

      {demo && error && (
        <div className="mb-6 flex items-start gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-semibold">Couldn't reach the highlights service.</p>
            <p className="text-amber-200/80">{error} Showing example cards below.</p>
          </div>
        </div>
      )}

      {demo && !error && (
        <div className="mb-6 flex items-start gap-3 rounded-lg border border-blue-500/30 bg-blue-500/10 p-3 text-sm text-blue-200">
          <Film className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            Highlights for recent finished matches will appear here as soon as the provider
            publishes them. Until then you're looking at sample cards.
          </p>
        </div>
      )}

      {/* ESPN latest-video rail */}
      <section aria-labelledby="espn-videos-heading" className="mb-10">
        <div className="mb-4 flex items-end justify-between gap-3">
          <div>
            <div className="mb-1 inline-flex items-center gap-2 rounded-full bg-red-500/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-widest text-red-300 ring-1 ring-red-500/30">
              Live · ESPN
            </div>
            <h2 id="espn-videos-heading" className="text-xl font-bold text-white">
              Latest video clips
            </h2>
            <p className="text-sm text-white">
              Highlights and reaction pulled live from ESPN across Europe, MLS, Liga MX and Brasileirão.
            </p>
          </div>
          <Button
            variant="outline"
            onClick={loadEspnVideos}
            disabled={espnLoading}
            className="border-border text-gray-200 hover:bg-surface-raised"
          >
            <RefreshCw className={`mr-2 h-4 w-4 ${espnLoading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>

        {espnLoading && espnVideos.length === 0 ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="animate-pulse rounded-xl border border-border bg-surface p-0">
                <div className="h-40 rounded-t-xl bg-white/5" />
                <div className="space-y-2 p-4">
                  <div className="h-3 w-1/3 rounded bg-white/10" />
                  <div className="h-4 w-5/6 rounded bg-white/10" />
                  <div className="h-3 w-1/2 rounded bg-white/10" />
                </div>
              </div>
            ))}
          </div>
        ) : espnError && espnVideos.length === 0 ? (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-200">
            Couldn't reach ESPN video feed: {espnError}
          </div>
        ) : espnVideos.length === 0 ? (
          <div className="rounded-xl border border-border bg-surface p-6 text-sm text-white">
            No ESPN clips available right now.
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {espnVideos.map((v) => (
              <EspnVideoCard key={v.id} video={v} resolving={resolvingClip === v.id} onPlay={playEspnClip} />
            ))}
          </div>
        )}
      </section>

      {/* Filter tabs */}
      <div className="mb-6 inline-flex rounded-lg border border-border bg-surface p-1">
        <FilterTab active={activeFilter === 'with-video'} onClick={() => setActiveFilter('with-video')}>
          With video
        </FilterTab>
        <FilterTab active={activeFilter === 'all'} onClick={() => setActiveFilter('all')}>
          All finished
        </FilterTab>
      </div>

      {loading ? (
        <div className="flex min-h-[50vh] flex-col items-center justify-center">
          <Loader2 className="h-12 w-12 animate-spin text-accent" />
          <p className="mt-4 text-white">Loading finished matches and highlights…</p>
        </div>
      ) : groups.length === 0 ? (
        <Card className="border-border bg-surface p-12 text-center">
          <Film className="mx-auto mb-4 h-12 w-12 text-white" />
          <h3 className="text-xl font-semibold text-white">No highlights right now</h3>
          <p className="mt-2 text-white">
            Highlights are usually published a few minutes after the final whistle. Check back
            shortly.
          </p>
        </Card>
      ) : (
        <div id="highlights-grid" className="space-y-10">
          {groups.map(({ league, items }) => (
            <section key={league}>
              <div className="mb-4 flex items-center gap-3">
                <span className="h-1 w-6 rounded-full bg-accent" />
                <h2 className="section-title text-xl text-white">{league}</h2>
                <span className="text-xs font-semibold uppercase tracking-wider text-white">
                  {items.length} {items.length === 1 ? 'match' : 'matches'}
                </span>
              </div>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {items.map((m) => (
                  <HighlightCard
                    key={`${m.id}-${m.homeTeam}-${m.awayTeam}`}
                    match={m}
                    resolving={resolvingId === m.id}
                    onPlay={(video) => {
                      const queue = playableVideos(m.videos);
                      setSelected({
                        title: video.title,
                        subtitle: matchSubtitle(m),
                        video,
                        queue: queue.length > 1 ? queue : undefined,
                        shareUrl: clipShareUrl(m, video),
                      });
                    }}
                    onResolve={() => resolveAndPlay(m)}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      {selected && (
        <VideoPlayerModal
          state={selected}
          onClose={() => setSelected(null)}
          onSelect={(video) =>
            setSelected((cur) =>
              cur ? { ...cur, title: video.title, video } : cur,
            )
          }
        />
      )}
    </div>
  );
}

function StatPill({
  icon: Icon,
  label,
  value,
  tone = 'default',
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: number | string;
  tone?: 'default' | 'emerald' | 'amber';
}) {
  const toneClasses =
    tone === 'emerald'
      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
      : tone === 'amber'
        ? 'border-amber-500/30 bg-amber-500/10 text-amber-200'
        : 'border-border bg-surface text-white';
  return (
    <div className={`flex items-center gap-3 rounded-xl border p-4 ${toneClasses}`}>
      <Icon className="h-5 w-5 opacity-80" />
      <div>
        <div className="text-lg font-bold leading-none">{value}</div>
        <div className="mt-1 text-[11px] font-semibold uppercase tracking-wider opacity-70">
          {label}
        </div>
      </div>
    </div>
  );
}

function FilterTab({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={`rounded-md px-4 py-1.5 text-sm font-semibold transition ${
        active ? 'bg-accent text-background' : 'text-white hover:text-white'
      }`}
    >
      {children}
    </button>
  );
}

function HighlightCard({
  match,
  resolving,
  onPlay,
  onResolve,
}: {
  match: FinishedMatch;
  resolving?: boolean;
  onPlay: (v: HighlightVideo) => void;
  onResolve: () => void;
}) {
  const primary = match.videos.find((v) => v.url) ?? match.videos[0];
  const hasVideo = Boolean(primary?.url);
  const canResolve = !hasVideo && !resolving;
  const clickable = hasVideo || canResolve;
  const score =
    match.homeScore != null && match.awayScore != null
      ? `${match.homeScore} - ${match.awayScore}`
      : 'FT';

  // Hover preview: direct-media cards silently preview their own video while
  // the pointer settles on the thumbnail (same pattern as the homepage
  // highlight cards). Touch, embed-only and reduced-motion never preload.
  const previewable = hasVideo && primary ? isDirectMediaUrl(primary.url) : false;
  const [hovered, setHovered] = useState(false);
  const [previewActive, setPreviewActive] = useState(false);
  const [previewFailed, setPreviewFailed] = useState(false);
  const previewRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (!hovered || !previewable || previewActive || previewFailed) return;
    const timer = window.setTimeout(() => setPreviewActive(true), 250);
    return () => window.clearTimeout(timer);
  }, [hovered, previewable, previewActive, previewFailed]);

  useEffect(() => {
    const videoEl = previewRef.current;
    if (!previewActive || !videoEl) return;
    const playback = videoEl.play();
    playback?.catch((error: unknown) => {
      // Leaving the card interrupts play before it starts — not a failure.
      if ((error as { name?: string })?.name !== 'AbortError') setPreviewFailed(true);
    });
    return () => {
      videoEl.pause();
      try {
        videoEl.currentTime = 0;
      } catch {
        /* some browsers can't seek before metadata loads */
      }
    };
  }, [previewActive]);

  return (
    <Card className="group overflow-hidden border-border bg-surface transition hover:border-accent/30 hover:bg-surface-raised">
      {/* Thumbnail */}
      <button
        type="button"
        onPointerEnter={(event) => {
          if (event.pointerType !== 'mouse' && event.pointerType !== 'pen') return;
          if (
            typeof window.matchMedia === 'function' &&
            window.matchMedia('(prefers-reduced-motion: reduce)').matches
          )
            return;
          setHovered(true);
        }}
        onPointerLeave={() => setHovered(false)}
        onClick={() => {
          if (primary && hasVideo) onPlay(primary);
          else if (canResolve) onResolve();
        }}
        disabled={!clickable}
        aria-label={
          hasVideo && primary
            ? `Play ${primary.title} for ${match.homeTeam} versus ${match.awayTeam}`
            : resolving
              ? `Finding highlights for ${match.homeTeam} versus ${match.awayTeam}`
              : `Find highlights for ${match.homeTeam} versus ${match.awayTeam}`
        }
        className="relative block aspect-video w-full overflow-hidden bg-gradient-to-br from-slate-800 to-slate-950 text-left disabled:cursor-not-allowed"
      >
        {primary?.thumbnail ? (
          <img decoding="async"
            src={primary.thumbnail}
            alt=""
            className="h-full w-full object-cover transition group-hover:scale-105"
            loading="lazy"
          />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center">
            <span className="section-title text-3xl text-white/20 sm:text-4xl">FT</span>
          </div>
        )}
        {hovered && previewActive && !previewFailed && primary && (
          <video
            ref={previewRef}
            data-testid={`card-hover-preview-${match.id}`}
            src={primary.url}
            muted
            loop
            playsInline
            autoPlay
            preload="none"
            aria-hidden="true"
            onError={() => setPreviewFailed(true)}
            className="pointer-events-none absolute inset-0 h-full w-full object-cover"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
        <div className="absolute left-3 top-3 flex gap-2">
          <Badge className="bg-black/60 text-white ring-1 ring-white/20 backdrop-blur">
            {match.league}
          </Badge>
          {hasVideo ? (
            <Badge className="bg-emerald-500/90 text-white">
              <Play className="mr-1 h-3 w-3 fill-current" />
              Highlights
            </Badge>
          ) : resolving ? (
            <Badge className="bg-emerald-500/90 text-white">
              <Loader2 className="mr-1 h-3 w-3 animate-spin" />
              Finding…
            </Badge>
          ) : (
            <Badge className="bg-emerald-500/90 text-white">
              <Play className="mr-1 h-3 w-3 fill-current" />
              Find highlights
            </Badge>
          )}
        </div>
        {primary?.duration && (
          <span className="absolute bottom-3 right-3 rounded bg-black/80 px-1.5 py-0.5 text-[11px] font-mono font-semibold text-white">
            {primary.duration}
          </span>
        )}
        {clickable && (
          <div className="absolute inset-0 flex items-center justify-center opacity-0 transition group-hover:opacity-100">
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-accent text-background shadow-2xl ring-4 ring-accent/30">
              {resolving ? (
                <Loader2 className="h-6 w-6 animate-spin" />
              ) : (
                <Play className="h-6 w-6 translate-x-0.5 fill-current" />
              )}
            </span>
          </div>
        )}
      </button>

      {/* Body */}
      <div className="p-4">
        <div className="mb-3 flex items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-bold text-white">
              {match.homeTeam} <span className="text-white">vs</span> {match.awayTeam}
            </div>
            <div className="mt-1 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-white">
              <Calendar className="h-3 w-3" />
              {formatFinishedAt(match.finishedAt)}
            </div>
          </div>
          <div className="section-title text-2xl text-white tabular-nums">{score}</div>
        </div>

        {hasVideo ? (
          <div className="space-y-1.5">
            {match.videos
              .filter((v) => v.url)
              .slice(0, 3)
              .map((v, i) => (
              <button
                key={`${v.title}-${i}`}
                onClick={() => v.url && onPlay(v)}
                disabled={!v.url}
                className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm transition hover:bg-white/5 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <Play className={`h-3.5 w-3.5 flex-shrink-0 ${v.url ? 'text-emerald-400' : 'text-white'}`} />
                <span className={`flex-1 truncate ${v.url ? 'text-gray-200' : 'text-white'}`}>
                  {v.title}
                </span>
                {v.duration && (
                  <span className="font-mono text-[11px] text-white">
                    <Clock className="mr-0.5 inline h-3 w-3" />
                    {v.duration}
                  </span>
                )}
              </button>
            ))}
          </div>
        ) : (
          <button
            type="button"
            onClick={onResolve}
            disabled={resolving}
            className="flex w-full items-center justify-center gap-2 rounded-md bg-emerald-500/10 px-2 py-2 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/20 disabled:opacity-60"
          >
            {resolving ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Play className="h-3.5 w-3.5 fill-current" />
            )}
            {resolving ? 'Finding highlights…' : 'Find match highlights'}
          </button>
        )}
      </div>
    </Card>
  );
}

function VideoPlayerModal({
  state,
  onClose,
  onSelect,
}: {
  state: PlayerSelection;
  onClose: () => void;
  /** Filmstrip action: swap the player onto another clip of the same fixture. */
  onSelect: (video: HighlightVideo) => void;
}) {
  const { title, subtitle, video } = state;
  const directMedia = isDirectMediaUrl(video.url);
  const embeddable = !directMedia && isEmbeddable(video.url);
  const embedUrl = embeddable ? toEmbedUrl(video.url) : '';
  const [copied, setCopied] = useState(false);

  // Clip playlist: every playable video the caller collected for this
  // fixture. Hidden for single-clip and search-fallback selections.
  const queue = (state.queue ?? []).filter((v) => v.url);
  const showStrip = queue.length > 1 && video.category !== 'search';
  const activeIndex = queue.findIndex((v) => v.url === video.url);
  const playNext = () => {
    if (activeIndex >= 0 && activeIndex < queue.length - 1) onSelect(queue[activeIndex + 1]);
  };

  const copyShare = async () => {
    if (!state.shareUrl) return;
    try {
      await navigator.clipboard.writeText(state.shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard unavailable (permissions) — the button simply does nothing */
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${title} — ${subtitle}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-5xl overflow-hidden rounded-2xl border border-border bg-surface shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4 border-b border-border p-4">
          <div className="min-w-0">
            <h2 className="truncate text-lg font-bold text-white">{title}</h2>
            <p className="truncate text-sm text-white">{subtitle}</p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {state.shareUrl && (
              <button
                onClick={copyShare}
                aria-label={copied ? 'Clip link copied' : 'Copy clip link'}
                className="rounded-lg p-2 text-white hover:bg-white/10 hover:text-white"
              >
                {copied ? <Check className="h-5 w-5 text-emerald-400" /> : <Share2 className="h-5 w-5" />}
              </button>
            )}
            <button
              onClick={onClose}
              aria-label="Close highlights player"
              className="rounded-lg p-2 text-white hover:bg-white/10 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>
        <div className="aspect-video w-full bg-black">
          {directMedia ? (
            <video
              key={video.url}
              className="h-full w-full"
              src={video.url}
              controls
              autoPlay
              playsInline
              poster={video.thumbnail}
              onEnded={playNext}
            >
              Your browser can't play this video.{' '}
              <a href={video.url} target="_blank" rel="noreferrer noopener">
                Open it directly instead.
              </a>
            </video>
          ) : embeddable ? (
            <iframe
              src={embedUrl}
              title={video.title}
              className="h-full w-full"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
            />
          ) : video.url ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center">
              <Film className="h-12 w-12 text-white" />
              <p className="text-white">
                {video.category === 'search'
                  ? 'No embeddable clip yet — search the fixture on YouTube instead.'
                  : "This clip can't be embedded here."}
              </p>
              <a
                href={video.url}
                target="_blank"
                rel="noreferrer noopener"
                className="rounded-md bg-accent px-4 py-2 text-sm font-semibold text-background hover:bg-accent/90"
              >
                {video.category === 'search' ? 'Search on YouTube' : 'Open in new tab'}
              </a>
            </div>
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center">
              <Film className="h-12 w-12 text-white" />
              <p className="text-white">Demo clip — no video URL available.</p>
              <p className="text-sm text-white">
                Real highlight embeds will render here once the upstream publishes them.
              </p>
            </div>
          )}
        </div>
        {showStrip && (
          <div className="border-t border-border" aria-label="More clips for this match">
            <div className="flex items-center gap-2 px-3 pt-2 text-[10px] font-bold uppercase tracking-wider text-white">
              More clips{activeIndex >= 0 && ` · ${activeIndex + 1} of ${queue.length}`}
            </div>
            <div className="flex gap-2 overflow-x-auto p-3">
              {queue.map((v, i) => (
                <button
                  key={v.url}
                  type="button"
                  onClick={() => onSelect(v)}
                  aria-pressed={i === activeIndex}
                  aria-label={`Play clip: ${v.title}`}
                  className={`relative w-36 shrink-0 overflow-hidden rounded-lg border text-left transition ${
                    i === activeIndex
                      ? 'border-accent ring-1 ring-accent'
                      : 'border-border hover:border-accent/60'
                  }`}
                >
                  {v.thumbnail ? (
                    <img
                      src={v.thumbnail}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      className="h-20 w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-20 w-full items-center justify-center bg-black/50">
                      <Film className="h-6 w-6 text-white/40" />
                    </div>
                  )}
                  <span className="block p-1.5">
                    <span className="block truncate text-[11px] font-semibold text-white">{v.title}</span>
                    {v.duration && (
                      <span className="block text-[10px] text-white/60">{v.duration}</span>
                    )}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function timeAgo(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const diffMin = Math.floor((Date.now() - d.getTime()) / 60000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const h = Math.floor(diffMin / 60);
  if (h < 24) return `${h}h ago`;
  const days = Math.floor(h / 24);
  if (days < 7) return `${days}d ago`;
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function EspnVideoCard({
  video,
  resolving,
  onPlay,
}: {
  video: EspnVideoHighlight;
  resolving: boolean;
  onPlay: (v: EspnVideoHighlight) => void;
}) {
  return (
    <div className="group overflow-hidden rounded-xl border border-border bg-surface transition-colors hover:border-accent/40 hover:bg-surface-raised">
      {/* Play button — resolves the clip's media lazily and opens the shared
          player; the "Watch on ESPN" link below keeps direct navigation. */}
      <button
        type="button"
        onClick={() => onPlay(video)}
        disabled={resolving}
        aria-label={resolving ? `Loading ${video.title}` : `Play ${video.title}`}
        className="relative block h-44 w-full overflow-hidden bg-gradient-to-br from-accent/20 to-accent-deep/20 text-left disabled:cursor-wait"
      >
        {video.image ? (
          <img
            src={video.image}
            alt=""
            loading="lazy"
            decoding="async"
            width="800"
            height="480"
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
            onError={(e) => {
              e.currentTarget.src =
                'https://images.unsplash.com/photo-1522778119026-d647f0596c20?w=800';
            }}
          />
        ) : (
          <div className="h-full w-full bg-gradient-to-br from-accent/20 to-accent-deep/20" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-background via-background/30 to-transparent" />
        <span className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-full bg-black/70 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white/90 backdrop-blur">
          <Play className="h-3 w-3" /> ESPN
        </span>
        {video.publishedAt && (
          <span className="absolute right-3 top-3 rounded-full bg-black/70 px-2 py-0.5 text-[10px] font-semibold text-white/80 backdrop-blur">
            <Clock className="mr-1 inline h-3 w-3 align-[-2px]" />
            {timeAgo(video.publishedAt)}
          </span>
        )}
        {resolving ? (
          <span className="absolute inset-0 flex items-center justify-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-black/70 ring-4 ring-white/10 backdrop-blur">
              <Loader2 className="h-5 w-5 animate-spin text-white" />
            </span>
          </span>
        ) : (
          <span className="absolute inset-0 flex items-center justify-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-accent/90 text-background shadow-2xl ring-4 ring-accent/30 transition-transform duration-200 group-hover:scale-110">
              <Play className="h-5 w-5 translate-x-0.5 fill-current" />
            </span>
          </span>
        )}
      </button>
      <div className="p-4">
        <div className="mb-2 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          <span className="text-red-400">{video.leagueLabel}</span>
          {video.teamLabels.length > 0 && (
            <>
              <span aria-hidden="true">•</span>
              <span className="truncate">{video.teamLabels.slice(0, 2).join(' vs ')}</span>
            </>
          )}
        </div>
        <h3 className="text-base font-bold leading-snug text-foreground group-hover:text-accent">
          {video.title}
        </h3>
        {video.description && video.description !== video.title && (
          <p className="mt-2 line-clamp-2 text-sm text-text-secondary">{video.description}</p>
        )}
        <div className="mt-3 flex items-center justify-between border-t border-border pt-3 text-xs text-muted-foreground">
          <a
            href={video.link}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-accent hover:underline"
          >
            Watch on ESPN <span aria-hidden>↗</span>
          </a>
        </div>
      </div>
    </div>
  );
}
