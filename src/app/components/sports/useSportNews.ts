import { useState, useEffect, useCallback, useRef } from 'react';
import { NewsArticle, newsArticles as fallbackNews, Sport } from '@/app/data/sportsData';
import { fetchEspnNews, ESPN_NEWS_LEAGUES_BY_SPORT } from '@/app/services/espnNews';
import type { LeagueTest } from '@/app/hooks/useSportPageMatches';

const POLL_INTERVAL = 300_000; // Refresh every 5 minutes.

type SportKey = Exclude<Sport, 'all'>;

/** Seed categories are sport-level ('NFL', 'NBA', 'Soccer', …). */
function seedSportOf(article: NewsArticle): SportKey | null {
  // Seeds that carry an explicit sport group (the /sports-news chooser's
  // tagging) win over category sniffing — it's the same key the chips use.
  if (article.sport) return article.sport as SportKey;
  switch ((article.category || '').toLowerCase()) {
    case 'nfl':
      return 'football';
    case 'nba':
      return 'basketball';
    case 'soccer':
      return 'soccer';
    case 'mlb':
      return 'baseball';
    case 'tennis':
      return 'tennis';
    case 'nhl':
      return 'hockey';
    default:
      return null;
  }
}

export function seedNewsForSport(sport: SportKey): NewsArticle[] {
  return fallbackNews.filter((article) => seedSportOf(article) === sport);
}

/**
 * One sport's headlines for the sport pages.
 *
 * The sport's seed articles paint instantly; ESPN's per-sport news feeds
 * replace them when they resolve (refreshed every 5 minutes). Competition
 * pages (NFL, Premier League, …) narrow the live list to their league, but
 * never to an empty section: when nothing is tagged for the league, the whole
 * sport's live list stands in, and only a total outage falls back to seeds.
 * Every app sport — tennis included — has an ESPN news feed behind its
 * section. `updatedAt` carries the moment the live feed last answered, which
 * the rail turns into an “Updated 2 min ago” line (null on seeds).
 */
export interface SportNewsOptions {
  /**
   * Competition pages that must not show another competition's stories even
   * when their own feed is thin (`/nba-scores` is headed “NBA News” — a WNBA
   * story under it would be wrong). Default: fall back to the whole sport
   * rather than risk an empty section.
   */
  strictLeague?: boolean;
}

export function useSportNews(
  sport: SportKey,
  leagueTest?: LeagueTest,
  options: SportNewsOptions = {},
) {
  const [articles, setArticles] = useState<NewsArticle[]>(() => seedNewsForSport(sport));
  const [source, setSource] = useState<string>('loading');
  const [loading, setLoading] = useState(true);
  /**
   * When the live feed last answered. Null while the rail is showing seeds —
   * demo stories must never be dated as if they had just come off the wire.
   */
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const unavailableUntilRef = useRef(0);

  const fetchNews = useCallback(async () => {
    const seeds = seedNewsForSport(sport);
    const leagues = ESPN_NEWS_LEAGUES_BY_SPORT[sport];

    // No feed for this sport, or the feed recently failed hard: serve seeds
    // without spending a request.
    if (leagues.length === 0 || Date.now() < unavailableUntilRef.current) {
      setArticles(seeds);
      setSource('fallback-demo');
      setUpdatedAt(null);
      setLoading(false);
      return;
    }

    // Cancel any in-flight request (e.g. user left and came back).
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    try {
      const { articles: live } = await fetchEspnNews(controller.signal, leagues);

      if (controller.signal.aborted) return;

      if (live.length > 0) {
        const scoped = leagueTest ? live.filter((a) => leagueTest(a.league ?? a.category)) : live;
        // Strict pages keep their competition even when that leaves nothing;
        // the section renders nothing rather than mislabelled stories.
        setArticles(scoped.length > 0 || options.strictLeague ? scoped : live);
        setSource('espn-live');
        setUpdatedAt(Date.now());
      } else {
        setArticles(seeds);
        setSource('fallback-demo');
        setUpdatedAt(null);
        // ESPN returned nothing — back off briefly.
        unavailableUntilRef.current = Date.now() + 60_000;
      }
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        console.warn('ESPN sport news unavailable; using demo news.', err);
      }
      if (!controller.signal.aborted) {
        setArticles(seeds);
        setSource('fallback-demo');
        setUpdatedAt(null);
        unavailableUntilRef.current = Date.now() + POLL_INTERVAL;
      }
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [sport, leagueTest, options.strictLeague]);

  useEffect(() => {
    fetchNews();
    intervalRef.current = setInterval(fetchNews, POLL_INTERVAL);
    return () => {
      abortRef.current?.abort();
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [fetchNews]);

  return { articles, source, loading, updatedAt, refresh: fetchNews };
}
