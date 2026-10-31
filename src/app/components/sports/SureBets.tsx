import { useEffect, useState, useMemo, useRef } from "react";
import { useNavigate } from "react-router";
import { ChevronLeft, ChevronRight, Trophy, TrendingUp, Search, X, RefreshCw, Crown, Lock, Sparkles, CheckCircle2 } from "lucide-react";
import { useAuth } from "@/app/context/AuthContext";
import { motion } from "motion/react";
import { fetchSupabaseApi } from '@/app/services/supabaseApi';
import { getPredictions, type ApiPrediction } from '@/app/services/footballApi';
import { attachPredictionAssets, type PredictionAssets } from '@/app/services/espnPredictionAssets';
import { guessLeagueRef } from '@/app/services/espnLeagueMeta';
import { Crest } from '@/app/components/ui/Crest';
import PredictionTrustPanel from '@/app/components/PredictionTrustPanel';
import { SureBetsBoards } from '@/app/components/predictions/SureBetsBoards';
import JackpotBoard from '@/app/components/predictions/JackpotBoard';

const CACHE_DURATION = {
  LEAGUES: 24,
  PREDICTIONS: 8,
};

/**
 * Cache-key version. Bumped when the caching rules change so a page cached
 * under the old (buggier) rules — e.g. an empty page cached for 8 hours —
 * is ignored instead of being replayed.
 */
const CACHE_VERSION = "v2";

const cacheManager = {
  get<T>(key: string): T | null {
    const cached = localStorage.getItem(key);
    if (!cached) return null;

    try {
      const parsed = JSON.parse(cached) as { data: T; timestamp: number; duration: number };
      if (Date.now() - parsed.timestamp > parsed.duration * 60 * 60 * 1000) {
        localStorage.removeItem(key);
        return null;
      }

      return parsed.data;
    } catch {
      // Corrupted entry (partial write, quota error, schema change) — drop it.
      localStorage.removeItem(key);
      return null;
    }
  },
  getLastUpdated(key: string): Date | null {
    const cached = localStorage.getItem(key);
    if (!cached) return null;
    return new Date((JSON.parse(cached) as { timestamp: number }).timestamp);
  },
  set<T>(key: string, data: T, duration: number) {
    localStorage.setItem(key, JSON.stringify({ data, timestamp: Date.now(), duration }));
  },
};

const updateMetaTags = ({ title, description, keywords, url }: { title?: string; description?: string; keywords?: string; url?: string }) => {
  if (title) document.title = title;
  const metadata = { description, keywords, url };
  Object.entries(metadata).forEach(([name, content]) => {
    if (!content) return;
    const attribute = name === "url" ? "property" : "name";
    const key = name === "url" ? "og:url" : name;
    let meta = document.querySelector<HTMLMetaElement>(`meta[${attribute}="${key}"]`);
    if (!meta) {
      meta = document.createElement("meta");
      meta.setAttribute(attribute, key);
      document.head.appendChild(meta);
    }
    meta.content = content;
  });
};

const containerVariants = {
  hidden: {},
  show: {
    transition: {
      staggerChildren: 0.1,
    },
  },
};

const itemVariants = {
  hidden: {
    opacity: 0,
    y: 20,
  },
  show: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.4,
    },
  },
};

const headerVariants = {
  hidden: { opacity: 0, y: -30 },
  show: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.5 },
  },
};

interface Match {
  id: string;
  home_team: string;
  away_team: string;
  date: string;
  date_time: string;
  league: string;
  /** Human-readable league/competition name, when the feed provides one
   *  directly (the backup feed names competitions instead of using IDs). */
  league_name?: string;
  prediction: string;
  prediction_odd: number | null;
  prediction_probability: number;
  is_finished: boolean;
  result_score?: string;
  is_prediction_correct?: boolean;
}

interface Pagination {
  no_of_docs_total: number;
  no_of_docs_in_page: number;
  page: number;
}

interface ApiResponse {
  pagination: Pagination;
  matches: Match[];
}

function normalizeLeagueNames(result: unknown): Record<string, string> {
  if (!result || typeof result !== 'object') return {};
  const payload = result as { league?: unknown; data?: unknown };
  const nested = payload.data && typeof payload.data === 'object'
    ? payload.data as { league?: unknown }
    : null;
  const rows = Array.isArray(payload.league)
    ? payload.league
    : Array.isArray(nested?.league)
      ? nested.league
      : Array.isArray(payload.data)
        ? payload.data
        : [];
  const names: Record<string, string> = {};
  rows.forEach((row: unknown) => {
    if (!row || typeof row !== 'object') return;
    const item = row as Record<string, unknown>;
    const id = String(item.id ?? item.league_id ?? item.key ?? '').trim();
    const name = String(item.name ?? item.league_name ?? item.displayName ?? '').trim();
    if (id && name) names[id] = name;
  });
  return names;
}

function isLeagueIdentifier(value: string): boolean {
  return /^\d+$/.test(value) || /^[a-z]{2,6}\.\d+$/i.test(value);
}

function resolveLeagueName(match: Match, leagues: Record<string, string>): string {
  const providedName = String(match.league_name ?? '').trim();
  const leagueId = String(match.league ?? '').trim();
  const mappedName = leagues[leagueId] || leagues[providedName] || '';
  const candidate = [providedName, mappedName, leagueId]
    .find((value) => value && !isLeagueIdentifier(value));
  if (candidate) return guessLeagueRef(candidate)?.label || candidate;

  const knownRef = [providedName, mappedName, leagueId]
    .map((value) => value && guessLeagueRef(value))
    .find(Boolean);
  return knownRef?.label || (leagueId ? `League ${leagueId}` : 'Football');
}

function teamFallback(name: string): string {
  const initials = (name || '').trim().split(/\s+/).slice(0, 3).map((part) => part[0]).join('');
  return initials || '?';
}

const getPredictionLabel = (prediction: string) => {
  const labels: { [key: string]: string } = {
    "1": "Home Win",
    X: "Draw",
    "2": "Away Win",
  };
  return labels[prediction] || prediction;
};

const getPredictionColor = (prediction: string) => {
  if (prediction === "1") return "from-blue-600 to-blue-700";
  if (prediction === "X") return "from-purple-600 to-purple-700";
  if (prediction === "2") return "from-orange-600 to-orange-700";
  return "from-gray-600 to-gray-700";
};

const formatTime = (dateString: string) => {
  const date = new Date(dateString);
  const hours = date.getHours().toString().padStart(2, "0");
  const minutes = date.getMinutes().toString().padStart(2, "0");
  return `${hours}:${minutes}`;
};

const formatDate = (dateString: string) => {
  const date = new Date(dateString);
  return date.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
};

/**
 * Turns a thrown fetch error into something a human can act on. The Supabase
 * edge function forwards the upstream reason verbatim (missing secret, 429 from
 * RapidAPI, 502 …), so we keep it and only add the "what do I do about it" part.
 */
const describeError = (error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);

  if (/is not configured/i.test(message)) {
    return `${message}. Add that secret under Supabase → Edge Functions → rapidapi → Secrets, then redeploy the function.`;
  }
  if (/429|quota|rate limit|exceeded/i.test(message)) {
    return `${message}. The RapidAPI quota for this endpoint is used up — it resets on the next billing cycle unless you upgrade the plan.`;
  }
  if (/502|Upstream/i.test(message)) {
    return `${message}. The edge function could not reach RapidAPI (network/timeout), not a code problem.`;
  }
  return message;
};

/**
 * The upstream provider returns `{ pagination, matches }`, but we also tolerate
 * `{ data: { pagination, matches } }` and a bare array so a shape change degrades
 * to "fewer matches" instead of a blank page.
 */
const normalizePredictions = (result: unknown): ApiResponse | null => {
  if (!result) return null;

  // Annotate the union away: the bare-array branch has no `pagination`, and
  // `Partial<ApiResponse>` is what every branch actually guarantees.
  const payload: Partial<ApiResponse> = (() => {
    if (Array.isArray(result)) return { matches: result };
    const candidate = result as Partial<ApiResponse> & { data?: unknown };
    if (!candidate.matches && candidate.data) return candidate.data as Partial<ApiResponse>;
    return candidate;
  })();

  const matches = Array.isArray(payload?.matches) ? payload.matches : [];
  const pagination =
    payload?.pagination ??
    ({
      no_of_docs_total: matches.length,
      no_of_docs_in_page: matches.length,
      page: 1,
    } as Pagination);

  return { pagination, matches };
};

/** Derives 1 / X / 2 from a finished score such as "2-1". */
const scoreOutcome = (score: string): "1" | "X" | "2" | null => {
  const [home, away] = String(score ?? "")
    .split("-")
    .map((part) => parseInt(part, 10));
  if (Number.isNaN(home) || Number.isNaN(away)) return null;
  if (home > away) return "1";
  if (home === away) return "X";
  return "2";
};

/**
 * Backup feed. When the Sure Bets provider is unavailable (missing secret,
 * quota, …) we fall back to football-prediction-api — the same provider the
 * Predictions page uses — so the page shows real picks instead of an empty
 * grid. The reason for the failover is surfaced in the UI, never hidden.
 */
const mapFallbackPredictions = (rows: ApiPrediction[]): ApiResponse => {
  const matches: Match[] = rows.map((row, index) => {
    const prediction = String(row.prediction ?? row.pick ?? "").trim();

    const probabilities = row.probabilities as Record<string, number> | undefined;
    const probabilityRaw = probabilities?.[prediction];
    const probability =
      typeof probabilityRaw === "number" && Number.isFinite(probabilityRaw)
        ? Math.round(probabilityRaw <= 1 ? probabilityRaw * 100 : probabilityRaw)
        : 0;

    const odds = row.odds as Record<string, number> | number | undefined;
    const oddValue = typeof odds === "number" ? odds : odds?.[prediction];
    const odd = typeof oddValue === "number" && Number.isFinite(oddValue) ? oddValue : null;

    const status = String(row.status ?? "");
    const resultScore = String(row.result ?? "");
    const isFinished = /finished|ft|ended|complete/i.test(status) || Boolean(resultScore);
    const outcome = isFinished ? scoreOutcome(resultScore) : null;

    return {
      id: String(row.id ?? `fallback-${index}`),
      home_team: String(row.home_team ?? row.home_name ?? "Home"),
      away_team: String(row.away_team ?? row.away_name ?? "Away"),
      date: String(row.start_date ?? row.date ?? ""),
      date_time: String(row.start_date ?? row.date ?? ""),
      league: String(row.competition_cluster ?? row.competition_name ?? row.league ?? ""),
      league_name: String(row.competition_name ?? row.league ?? row.competition_cluster ?? ""),
      prediction,
      prediction_odd: odd,
      prediction_probability: probability,
      is_finished: isFinished,
      result_score: resultScore || undefined,
      is_prediction_correct: outcome ? outcome === prediction : undefined,
    };
  });

  return {
    pagination: { no_of_docs_total: matches.length, no_of_docs_in_page: matches.length, page: 1 },
    matches,
  };
};

export function SureBets() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const isPremium = user?.plan === "premium";
  const [data, setData] = useState<ApiResponse | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [leagues, setLeagues] = useState<{ [key: string]: string }>({});
  const [matchAssets, setMatchAssets] = useState<Record<string, PredictionAssets>>({});
  const [searchTerm, setSearchTerm] = useState("");
  const [filterPrediction, setFilterPrediction] = useState<string>("");
  const [filterStatus, setFilterStatus] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [cacheInfo, setCacheInfo] = useState<string>("");
  const [fallbackReason, setFallbackReason] = useState<string | null>(null);
  const leaguesRequestInFlightRef = useRef(false);
  const leaguesFailedRef = useRef(false);
  const predictionsRequestInFlightRef = useRef(false);

  const fetchLeagues = async () => {
    const cacheKey = "leagues";

    if (leaguesRequestInFlightRef.current || leaguesFailedRef.current) {
      return;
    }

    const cachedLeagues = cacheManager.get<{ [key: string]: string }>(cacheKey);
    if (cachedLeagues) {
      setLeagues(cachedLeagues);
      const lastUpdated = cacheManager.getLastUpdated(cacheKey);
      if (lastUpdated) {
        setCacheInfo(`Leagues cached from ${lastUpdated.toLocaleTimeString()}`);
      }
      return;
    }

    try {
      leaguesRequestInFlightRef.current = true;
      const result = await fetchSupabaseApi<unknown>('sureBetsLeagues');
      const leagueMap = normalizeLeagueNames(result);

      if (Object.keys(leagueMap).length > 0) {
        setLeagues(leagueMap);
        cacheManager.set(cacheKey, leagueMap, CACHE_DURATION.LEAGUES);
        setCacheInfo("Leagues loaded (cached for 24 hours)");
      }
    } catch (error) {
      // Non-fatal: the league lookup only translates league IDs into names.
      // It must never take the predictions list down with it — the cards fall
      // back to "League <id>" instead.
      leaguesFailedRef.current = true;
      setCacheInfo(`League names unavailable — ${describeError(error)}`);
    } finally {
      leaguesRequestInFlightRef.current = false;
    }
  };

  const loadFallbackPredictions = async (): Promise<ApiResponse | null> => {
    try {
      const { data: rows } = await getPredictions();
      if (!rows || rows.length === 0) return null;
      return mapFallbackPredictions(rows);
    } catch {
      return null;
    }
  };

  const fetchPredictions = async (page: number, forceRefresh: boolean = false) => {
    const cacheKey = `predictions_page_${CACHE_VERSION}_${page}`;

    if (predictionsRequestInFlightRef.current) {
      return;
    }

    if (!forceRefresh) {
      const cachedData = cacheManager.get<ApiResponse>(cacheKey);
      // An empty cached page is worse than no cache at all — refetch instead.
      if (cachedData && cachedData.matches.length > 0) {
        setData(cachedData);
        const lastUpdated = cacheManager.getLastUpdated(cacheKey);
        if (lastUpdated) {
          setLastUpdated(lastUpdated);
          setCacheInfo(`Data cached from ${lastUpdated.toLocaleTimeString()}`);
        }
        setLoading(false);
        return;
      }
    }

    setLoading(true);
    setError(null);
    try {
      predictionsRequestInFlightRef.current = true;
      const result = await fetchSupabaseApi<ApiResponse>('sureBetsPredictions', { page: String(page) });
      const normalized = normalizePredictions(result);
      setFallbackReason(null);

      setData(normalized);
      setLastUpdated(new Date());

      if (normalized && normalized.matches.length > 0) {
        // Never cache an empty page: a transient empty response would otherwise
        // be replayed from localStorage for the next 8 hours.
        cacheManager.set(cacheKey, normalized, CACHE_DURATION.PREDICTIONS);
        setCacheInfo(`Data cached for ${CACHE_DURATION.PREDICTIONS} hours`);
      } else {
        setCacheInfo("The API returned 0 matches for this page — nothing was cached.");
      }
    } catch (error) {
      const reason = describeError(error);

      // Fall back to the football-prediction-api feed before giving up, so a
      // broken Sure Bets provider degrades to real picks instead of nothing.
      const fallback = await loadFallbackPredictions();

      if (fallback && fallback.matches.length > 0) {
        setData(fallback);
        setLastUpdated(new Date());
        setFallbackReason(reason);
        setCacheInfo("Backup feed (football-prediction-api) — not cached.");
      } else {
        setError(reason);
      }
    } finally {
      predictionsRequestInFlightRef.current = false;
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLeagues();
    updateMetaTags({
      title: "Football Predictions | Live Match Predictions & Analytics",
      description: "Real-time football match predictions with odds, probability analysis, and prediction accuracy tracking across all major leagues.",
      keywords: "football predictions, soccer predictions, match predictions, football odds, prediction probability",
      url: window.location.href,
    });
  }, []);

  useEffect(() => {
    fetchPredictions(currentPage);
  }, [currentPage]);

  useEffect(() => {
    const matches = data?.matches ?? [];
    if (matches.length === 0) {
      setMatchAssets({});
      return;
    }

    let alive = true;
    const predictions = matches.map((match) => ({
      homeTeam: match.home_team,
      awayTeam: match.away_team,
      league: resolveLeagueName(match, leagues),
      homeLogo: '',
      awayLogo: '',
    }));
    void attachPredictionAssets(predictions)
      .then((enriched) => {
        if (!alive) return;
        setMatchAssets(Object.fromEntries(enriched.map((assets, index) => [matches[index].id, {
          homeLogo: assets.homeLogo,
          awayLogo: assets.awayLogo,
          leagueLogo: assets.leagueLogo,
          leagueFlag: assets.leagueFlag,
        }])));
      })
      .catch(() => {
        // Artwork is progressive enhancement; feed data remains usable if ESPN is down.
        if (alive) setMatchAssets({});
      });

    return () => { alive = false; };
  }, [data?.matches, leagues]);

  useEffect(() => {
    if (data?.pagination) {
      const matchCount = data.pagination.no_of_docs_total;
      updateMetaTags({
        description: `Explore ${matchCount} football match predictions with real-time odds and probability analysis. Get expert predictions for upcoming matches.`,
      });
    }
  }, [data?.pagination?.no_of_docs_total]);

  const totalPages = data && data.pagination
    ? Math.ceil(data.pagination.no_of_docs_total / data.pagination.no_of_docs_in_page)
    : 0;

  const filteredMatches = useMemo(() => {
    if (!data || !Array.isArray(data.matches)) return [];

    return data.matches.filter((match) => {
      const searchLower = searchTerm.toLowerCase();
      const homeTeam = String(match.home_team ?? "");
      const awayTeam = String(match.away_team ?? "");
      const leagueName = resolveLeagueName(match, leagues);
      const matchesSearch =
        !searchTerm ||
        homeTeam.toLowerCase().includes(searchLower) ||
        awayTeam.toLowerCase().includes(searchLower) ||
        leagueName.toLowerCase().includes(searchLower);

      const matchesPrediction = !filterPrediction || match.prediction === filterPrediction;

      const matchesStatus =
        !filterStatus ||
        (filterStatus === "finished" && match.is_finished) ||
        (filterStatus === "live" && !match.is_finished);

      return matchesSearch && matchesPrediction && matchesStatus;
    });
  }, [data, searchTerm, filterPrediction, filterStatus, leagues]);

  const displayMatches = Array.isArray(filteredMatches) ? filteredMatches : [];
  const hasMatches = displayMatches.length > 0;
  const hasActiveFilters = Boolean(searchTerm || filterPrediction || filterStatus);

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950">
      {/*
       * Not sticky: AppLayout already pins the global nav at `top-0 z-50`
       * (Header.tsx), and a second pinned bar at the same offset painted over
       * it on scroll. This header is a title + badge, so it scrolls away with
       * the page. `backdrop-blur` went with it — there is nothing scrolling
       * underneath to blur any more.
       */}
      <header className="border-b border-slate-800 bg-slate-950/80">
        <motion.div
          className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6"
          initial="hidden"
          animate="show"
          variants={headerVariants}
        >
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <motion.div
                className="p-2.5 bg-gradient-to-br from-cyan-500 to-blue-600 rounded-xl shadow-lg shadow-cyan-500/20"
                initial={{ opacity: 0, scale: 0 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ delay: 0.2, duration: 0.4 }}
              >
                <Trophy className="h-6 w-6 text-white" />
              </motion.div>
              <div>
                <div className="mb-1 flex items-center gap-2">
                  <h1 className="section-title text-3xl text-foreground">Sure Bets</h1>
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/30 bg-amber-400/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-300"><Crown className="h-3 w-3" /> Premium</span>
                </div>
                <p className="text-sm text-white">High-confidence match analysis, refreshed throughout the day.</p>
              </div>
            </div>
          </div>
        </motion.div>
      </header>

      {/*
       * The ported prediction board: twelve components from `src/predictions/`,
       * driven by this page's own feed (see SureBetsBoards). It owns its own
       * data load, so it renders independently of the list below.
       *
       * Deliberately OUTSIDE `<main>`. Those twelve arrived as full-page
       * sections: they draw their own bordered/greyed backgrounds and apply
       * their own `px-4 sm:px-6 lg:px-8` on a `max-w-7xl` container. Nested in
       * a padded `<main>` they were padded twice, capped narrower than the page
       * header, and their background strips stopped short of the screen edges —
       * which is why the tip-card grid never lined up with anything above it.
       */}
      <SureBetsBoards isPremiumUser={isPremium} />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="mb-8">
          <PredictionTrustPanel compact />
        </div>
        {/* The jackpot slate, the same section the predictions page carries:
            thirteen priced football fixtures numbered the way a jackpot slip
            is. Feed-driven, so it appears only when the site has prices. */}
        <div className="mb-8">
          <JackpotBoard />
        </div>
        {!isPremium && (
          <section className="relative mb-8 overflow-hidden rounded-2xl border border-cyan-400/20 bg-gradient-to-r from-cyan-500/10 via-slate-900 to-amber-500/10 p-5 shadow-lg shadow-cyan-500/5 sm:p-6">
            <div className="absolute -right-10 -top-12 h-36 w-36 rounded-full bg-cyan-400/10 blur-3xl" />
            <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex gap-4">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400 to-blue-600 text-white shadow-lg shadow-cyan-500/20"><Sparkles className="h-5 w-5" /></div>
                <div>
                  <p className="text-base font-bold text-white">Today’s upcoming picks are Premium</p>
                  <p className="mt-1 max-w-2xl text-sm leading-6 text-white">Review completed results for free. Upgrade to reveal upcoming match selections, odds, and confidence before kick-off.</p>
                  <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-xs text-white">
                    <span className="inline-flex items-center gap-1.5"><CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" /> Completed results stay visible</span>
                    <span className="inline-flex items-center gap-1.5"><Lock className="h-3.5 w-3.5 text-amber-400" /> Upcoming picks are protected</span>
                  </div>
                </div>
              </div>
              <button onClick={() => navigate('/premium')} className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-amber-300/30 bg-amber-400/10 px-4 py-2.5 text-sm font-bold text-amber-200 transition-colors hover:bg-amber-400/20"><Crown className="h-4 w-4" /> Go Premium</button>
            </div>
          </section>
        )}
        <div className="mb-8 space-y-4">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-5 w-5 text-white" />
            <input
              type="text"
              placeholder="Search by team name or league..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-4 py-3 bg-slate-800 border border-slate-700 rounded-lg text-white placeholder-white/80 focus:outline-none focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 transition-colors"
            />
            {searchTerm && (
              <button
                onClick={() => setSearchTerm("")}
                className="absolute right-3 top-1/2 transform -translate-y-1/2 text-white hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-semibold text-white mb-2">
                Prediction Type
              </label>
              <select
                value={filterPrediction}
                onChange={(e) => setFilterPrediction(e.target.value)}
                className="w-full px-4 py-2 bg-slate-800 border border-slate-700 rounded-lg text-white focus:outline-none focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 transition-colors"
              >
                <option value="">All Predictions</option>
                <option value="1">Home Win</option>
                <option value="X">Draw</option>
                <option value="2">Away Win</option>
              </select>
            </div>

            <div>
              <label className="block text-sm font-semibold text-white mb-2">
                Match Status
              </label>
              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="w-full px-4 py-2 bg-slate-800 border border-slate-700 rounded-lg text-white focus:outline-none focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 transition-colors"
              >
                <option value="">All Matches</option>
                <option value="live">Live/Upcoming</option>
                <option value="finished">Finished</option>
              </select>
            </div>
          </div>

          {(searchTerm || filterPrediction || filterStatus) && (
            <div className="flex flex-wrap gap-2 items-center">
              <span className="text-sm text-white">Active filters:</span>
              {searchTerm && (
                <span className="inline-flex items-center gap-2 px-3 py-1 bg-slate-700 rounded-full text-sm text-white">
                  Search: "{searchTerm}"
                  <button onClick={() => setSearchTerm("")} className="hover:text-cyan-400">
                    <X className="h-3 w-3" />
                  </button>
                </span>
              )}
              {filterPrediction && (
                <span className="inline-flex items-center gap-2 px-3 py-1 bg-slate-700 rounded-full text-sm text-white">
                  Prediction: {getPredictionLabel(filterPrediction)}
                  <button onClick={() => setFilterPrediction("")} className="hover:text-cyan-400">
                    <X className="h-3 w-3" />
                  </button>
                </span>
              )}
              {filterStatus && (
                <span className="inline-flex items-center gap-2 px-3 py-1 bg-slate-700 rounded-full text-sm text-white">
                  Status: {filterStatus === "finished" ? "Finished" : "Live"}
                  <button onClick={() => setFilterStatus("")} className="hover:text-cyan-400">
                    <X className="h-3 w-3" />
                  </button>
                </span>
              )}
            </div>
          )}
        </div>

        <motion.div
          className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-8"
          variants={containerVariants}
          initial="hidden"
          animate="show"
        >
          <motion.div variants={itemVariants} className="rounded-lg border border-border bg-slate-800/50 p-4">
            <div className="flex items-center gap-2 text-white text-sm mb-1">
              <TrendingUp className="h-4 w-4" />
              Total Predictions
            </div>
            <p className="text-3xl font-bold text-white">{data?.pagination?.no_of_docs_total || 0}</p>
          </motion.div>
          <motion.div variants={itemVariants} className="bg-slate-800/50 border border-slate-700 rounded-lg p-4">
            <div className="text-white text-sm mb-1">Page</div>
            <p className="text-3xl font-bold text-white">{currentPage} / {totalPages}</p>
          </motion.div>
          <motion.div variants={itemVariants} className="bg-slate-800/50 border border-slate-700 rounded-lg p-4">
            <div className="text-white text-sm mb-1">Matches Per Page</div>
            <p className="text-3xl font-bold text-white">{data?.pagination?.no_of_docs_in_page || 0}</p>
          </motion.div>
        </motion.div>

        <motion.div
          className="mb-8 p-4 bg-slate-800/30 border border-slate-700/50 rounded-lg flex items-center justify-between"
          variants={itemVariants}
          initial="hidden"
          animate="show"
        >
          <div>
            <p className="text-sm text-white">{cacheInfo || "Data loading..."}</p>
            <p className="text-xs text-white mt-1">API Quota: ~3 calls/day (100/month limit) • Smart caching enabled</p>
          </div>
          <motion.button
            onClick={() => fetchPredictions(currentPage, true)}
            disabled={loading}
            className="flex items-center gap-2 px-4 py-2 bg-cyan-500 hover:bg-cyan-600 disabled:bg-slate-600 text-white rounded-lg transition-colors"
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            <span className="text-sm">Refresh</span>
          </motion.button>
        </motion.div>

        {fallbackReason && hasMatches ? (
          <div className="mb-6 rounded-lg border border-amber-400/30 bg-amber-400/10 p-4">
            <p className="text-sm font-semibold text-amber-200">Showing the backup predictions feed</p>
            <p className="mt-1 text-xs text-amber-100/80">
              The Sure Bets provider is unavailable ({fallbackReason}). These picks come from the
              football-prediction-api feed instead.
            </p>
          </div>
        ) : null}

        {error && hasMatches ? (
          <div className="mb-6 rounded-lg border border-amber-400/30 bg-amber-400/10 p-4">
            <p className="text-sm font-semibold text-amber-200">Showing previously loaded picks</p>
            <p className="mt-1 text-xs text-amber-100/80">{error}</p>
          </div>
        ) : null}

        {loading ? (
          <div className="flex justify-center items-center py-20">
            <div className="text-center">
              <div className="inline-block">
                <svg className="animate-spin h-12 w-12 text-cyan-500" viewBox="0 0 50 50">
                  <circle className="opacity-30" cx="25" cy="25" r="20" stroke="currentColor" strokeWidth="5" fill="none" />
                  <circle className="text-cyan-500" cx="25" cy="25" r="20" stroke="currentColor" strokeWidth="5" fill="none" strokeDasharray="100" strokeDashoffset="75" />
                </svg>
              </div>
              <p className="mt-4 text-white">Loading predictions...</p>
            </div>
          </div>
        ) : error && !hasMatches ? (
          <div className="flex justify-center items-center py-20">
            <div className="text-center max-w-md">
              <div className="mb-4 p-4 bg-red-500/10 border border-red-500/30 rounded-lg">
                <p className="text-red-400 font-semibold mb-2">Error Loading Predictions</p>
                <p className="text-red-300 text-sm mb-4">{error}</p>
                {/exceeded|quota|429|rate limit/i.test(error) ? (
                  <div className="text-sm text-white space-y-2">
                    <p>Your API quota has been exceeded. Please:</p>
                    <ul className="list-disc list-inside text-left text-white">
                      <li>Upgrade your RapidAPI plan</li>
                      <li>Or contact support for assistance</li>
                    </ul>
                  </div>
                ) : null}
              </div>
              <button
                onClick={() => {
                  setError(null);
                  fetchPredictions(currentPage, true);
                }}
                className="px-4 py-2 bg-cyan-500 hover:bg-cyan-600 text-white rounded-lg transition-colors"
              >
                Try Again
              </button>
            </div>
          </div>
        ) : !hasMatches ? (
          <div className="flex justify-center items-center py-20">
            <div className="text-center">
              <p className="text-white text-lg">No matches found</p>
              <p className="text-white text-sm mt-2">
                {hasActiveFilters
                  ? "Try adjusting your search or filters."
                  : "The predictions API returned 0 matches for this page. It may be between match cycles — try another page, or hit Refresh."}
              </p>
            </div>
          </div>
        ) : (
          <>
            <div className="mb-4 text-white text-sm">
              Showing {displayMatches.length} of {data?.pagination?.no_of_docs_in_page || 0} matches on this page
            </div>

            <motion.div className="space-y-4" variants={containerVariants} initial="hidden" animate="show">
              {Array.isArray(displayMatches) && displayMatches.map((match) => {
                const isLocked = !isPremium && !match.is_finished;
                const leagueName = resolveLeagueName(match, leagues);
                const assets = matchAssets[match.id];
                return (
                <motion.div
                  key={match.id}
                  variants={itemVariants}
                  className={`bg-slate-800/30 border rounded-xl overflow-hidden transition-colors group ${isLocked ? "border-amber-400/20" : "border-slate-700/50 hover:border-slate-600"}`}
                  whileHover={{ y: -2 }}
                >
                  <div className="p-4 sm:p-6">
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="shrink-0 text-xs font-semibold uppercase text-white">{formatDate(match.date_time)}</span>
                        <span className="shrink-0 text-xs text-white">•</span>
                        <span className="inline-flex min-w-0 items-center gap-1.5 text-xs font-semibold text-cyan-400">
                          {assets?.leagueLogo ? (
                            <img
                              src={assets.leagueLogo}
                              alt=""
                              aria-hidden="true"
                              loading="lazy"
                              className="h-4 w-4 shrink-0 object-contain"
                              onError={(event) => { event.currentTarget.style.display = 'none'; }}
                            />
                          ) : null}
                          {assets?.leagueFlag ? (
                            <img
                              src={assets.leagueFlag}
                              alt={`${leagueName} country flag`}
                              loading="lazy"
                              className="h-3 w-4 shrink-0 rounded-[2px] object-cover"
                              onError={(event) => { event.currentTarget.style.display = 'none'; }}
                            />
                          ) : null}
                          <span className="truncate">{leagueName}</span>
                        </span>
                      </div>
                      {match.is_finished && (
                        <span className="text-xs font-bold text-white bg-slate-700/50 px-2 py-1 rounded">FINISHED</span>
                      )}
                    </div>

                    <div className="mb-4 grid grid-cols-12 items-center gap-3 sm:gap-4">
                      <div className="col-span-5 min-w-0 sm:col-span-4">
                        <div className="flex min-w-0 items-center gap-2">
                          <Crest src={assets?.homeLogo} alt={`${match.home_team} crest`} fallback={teamFallback(match.home_team)} size={32} />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-white">{match.home_team}</p>
                            <p className="mt-1 text-xs text-white">Home</p>
                          </div>
                        </div>
                      </div>

                      <div className="col-span-2 sm:col-span-4">
                        <div className="text-center">
                          {match.is_finished ? (
                            <div>
                              <p className="text-base font-bold text-white sm:text-lg">{match.result_score}</p>
                              <p className="mt-1 text-xs text-white">
                                {match.is_prediction_correct ? (
                                  // `text-success-DEFAULT` was a Tailwind v3 config key; under the v4
                                  // @theme system the token is `--color-accent-success`, so the old
                                  // class compiled to nothing and this rendered colourless.
                                  <span className="font-semibold text-accent-success">✓ Correct</span>
                                ) : (
                                  <span className="font-semibold text-red-400">✗ Wrong</span>
                                )}
                              </p>
                            </div>
                          ) : (
                            <p className="text-xs font-semibold uppercase text-white">{formatTime(match.date_time)}</p>
                          )}
                        </div>
                      </div>

                      <div className="col-span-5 min-w-0 text-right sm:col-span-4">
                        <div className="flex min-w-0 items-center justify-end gap-2">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-white">{match.away_team}</p>
                            <p className="mt-1 text-xs text-white">Away</p>
                          </div>
                          <Crest src={assets?.awayLogo} alt={`${match.away_team} crest`} fallback={teamFallback(match.away_team)} size={32} />
                        </div>
                      </div>
                    </div>

                    {isLocked ? (
                      <div className="rounded-lg border border-amber-300/20 bg-gradient-to-r from-amber-400/10 to-orange-500/10 p-4">
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                          <div className="flex items-center gap-3">
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-amber-400/15 text-amber-300"><Lock className="h-4 w-4" /></div>
                            <div>
                              <p className="text-sm font-bold text-white">Upcoming pick locked</p>
                              <p className="mt-0.5 text-xs text-white">Selection, odds, and confidence unlock before kick-off.</p>
                            </div>
                          </div>
                          <button onClick={() => navigate('/premium')} className="inline-flex items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-amber-400 to-orange-500 px-3.5 py-2 text-xs font-bold text-white transition-transform hover:scale-[1.02]"><Crown className="h-3.5 w-3.5" /> Reveal pick</button>
                        </div>
                      </div>
                    ) : (
                      <div className={`bg-gradient-to-r ${getPredictionColor(match.prediction)} rounded-lg p-4 flex items-center justify-between`}>
                        <div>
                          <p className="text-xs font-semibold text-white/80 uppercase">Prediction</p>
                          <p className="text-lg font-bold text-white">{getPredictionLabel(match.prediction)}</p>
                        </div>
                        <div className="text-right">
                          <div className="text-white/90 text-center mb-1">
                            {match.prediction_odd ? (
                              <>
                                <p className="text-xs font-semibold text-white/80 uppercase">Odds</p>
                                <p className="text-2xl font-bold text-white">{match.prediction_odd.toFixed(2)}</p>
                              </>
                            ) : (
                              <p className="text-xs font-semibold text-white/80 uppercase">N/A</p>
                            )}
                          </div>
                          <p className="text-xs text-white/70">{match.prediction_probability}% probability</p>
                        </div>
                      </div>
                    )}
                  </div>
                </motion.div>
                );
              })}
            </motion.div>

            <motion.div className="flex items-center justify-center gap-4 mt-12" variants={itemVariants} initial="hidden" animate="show">
              <button
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={currentPage === 1}
                className="flex items-center gap-2 px-4 py-2 bg-slate-800 border border-slate-700 rounded-lg text-white hover:bg-slate-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                <ChevronLeft className="h-4 w-4" />
                <span className="hidden sm:inline">Previous</span>
              </button>

              <div className="flex items-center gap-2">
                {(() => {
                  const pageNumbers = [];
                  let startPage = Math.max(1, currentPage - 2);
                  const endPage = Math.min(totalPages, startPage + 4);

                  if (endPage - startPage < 4) {
                    startPage = Math.max(1, endPage - 4);
                  }

                  for (let i = startPage; i <= endPage; i++) {
                    pageNumbers.push(i);
                  }

                  return pageNumbers.map((pageNum) => (
                    <button
                      key={`page-${pageNum}`}
                      onClick={() => setCurrentPage(pageNum)}
                      className={`w-10 h-10 rounded-lg font-semibold transition-colors ${
                        pageNum === currentPage
                          ? "bg-cyan-500 text-white"
                          : "bg-slate-800 border border-slate-700 text-white hover:bg-slate-700"
                      }`}
                    >
                      {pageNum}
                    </button>
                  ));
                })()}
              </div>

              <button
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                disabled={currentPage === totalPages}
                className="flex items-center gap-2 px-4 py-2 bg-slate-800 border border-slate-700 rounded-lg text-white hover:bg-slate-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                <span className="hidden sm:inline">Next</span>
                <ChevronRight className="h-4 w-4" />
              </button>
            </motion.div>
          </>
        )}
      </main>
    </div>
  );
}

export default SureBets;
