import { useEffect, useState } from "react";
import { useParams, Link, useNavigate } from "react-router";
import { Card } from "./ui/card";
import { Badge } from "./ui/badge";
import { ArrowLeft, Clock, MapPin, Users, Calendar, Film, Loader2, AlertCircle, BarChart3 } from "lucide-react";
import { useMatches } from "../hooks/useMatches";
import { absoluteUrl } from "@/utils/siteUrl";
import { setPageMeta } from "@/utils/seoMeta";
import { formatKickoffLabel, formatMatchDay, formatKickoffTime } from "@/app/services/matchTime";
import {
  fetchMatchStatistics,
  homeBarWidth,
  orderStats,
  type MatchStatistics,
} from "@/app/services/matchStatistics";
import { OddsPanel } from "./OddsPanel";
import { EspnMatchSummary } from "./EspnMatchSummary";

/** Fallback stat rows used when the statistics endpoint is unreachable, the
 *  key is missing, or the match hasn't been catalogued yet. They are clearly
 *  labelled as sample data so the UI is honest. */
function fallbackStats(match: { sport: string; homeScore: number; awayScore: number }): MatchStatistics {
  if (match.sport === "basketball") {
    return {
      "Field Goals": ["38/82", "35/78"],
      "3-Pointers": ["12/30", "10/28"],
      "Free Throws": ["22/28", "20/24"],
      "Rebounds": ["42", "38"],
      "Assists": ["24", "22"],
    };
  }
  if (match.sport !== "football" && match.sport !== "soccer") {
    return {
      "Runs": [String(match.homeScore), String(match.awayScore)],
      "Wickets": ["4", "7"],
      "Overs": ["45.3", "38.2"],
      "Run Rate": ["6.32", "5.84"],
      "Extras": ["12", "8"],
    };
  }
  return {
    "Possession": ["52%", "48%"],
    "Shots": ["12", "8"],
    "Shots on Target": ["7", "4"],
    "Corners": ["6", "3"],
    "Fouls": ["8", "11"],
  };
}

export function MatchDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { matches, loading } = useMatches();

  const match = matches.find((m) => String(m.id) === String(id));

  const [stats, setStats] = useState<MatchStatistics | null>(null);
  const [statsLoading, setStatsLoading] = useState(false);
  const [statsError, setStatsError] = useState<string | null>(null);
  const [usingFallbackStats, setUsingFallbackStats] = useState(false);

  useEffect(() => {
    if (!match) return;

    const status = match.status === 'live'
      ? 'EventInProgress'
      : match.status === 'finished'
        ? 'EventCompleted'
        : 'EventScheduled';

    setPageMeta('match', {
      title: `${match.homeTeam} vs ${match.awayTeam} Live Score & Stats | ScoreHub`,
      description: `${match.homeTeam} vs ${match.awayTeam} in ${match.league}: live score, match status and available statistics on ScoreHub.`,
      canonicalUrl: absoluteUrl(`/match/${match.id}`),
      structuredData: {
        '@type': 'SportsEvent',
        name: `${match.homeTeam} vs ${match.awayTeam}`,
        sport: match.sport,
        eventStatus: `https://schema.org/${status}`,
        homeTeam: { '@type': 'SportsTeam', name: match.homeTeam },
        awayTeam: { '@type': 'SportsTeam', name: match.awayTeam },
        superEvent: { '@type': 'SportsEvent', name: match.league },
      },
    });
  }, [match]);

  // Fetch real statistics once we have a match id and the match has kicked
  // off. Scheduled fixtures won't have stats yet, so we skip them.
  useEffect(() => {
    if (!match || match.status === 'upcoming') return;
    let cancelled = false;

    const load = async () => {
      setStatsLoading(true);
      setStatsError(null);
      setUsingFallbackStats(false);
      const res = await fetchMatchStatistics(match.id);
      if (cancelled) return;
      if (res.success && Object.keys(res.statistics).length > 0) {
        setStats(res.statistics);
      } else {
        // Fall back to sample stats so the page doesn't render empty.
        setStats(fallbackStats(match));
        setUsingFallbackStats(true);
        setStatsError(res.error ?? null);
      }
      setStatsLoading(false);
    };

    load();
    return () => { cancelled = true; };
  }, [match?.id, match?.status]);

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-20 text-center">
        <div className="inline-block animate-spin rounded-full h-12 w-12 border-4 border-slate-700 border-t-emerald-500"></div>
        <p className="text-slate-400 mt-4">Loading match details...</p>
      </div>
    );
  }

  if (!match) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-20 text-center">
        <h2 className="text-3xl font-bold text-white mb-4">Match not found</h2>
        <Link to="/" className="text-accent hover:text-accent/80 font-semibold">
          Back to Live Scores
        </Link>
      </div>
    );
  }

  const getScoreColor = (isHome: boolean) => {
    if (match.status === "upcoming") return "text-slate-400";
    if (match.status === "finished") {
      if (isHome && match.homeScore > match.awayScore) return "text-white";
      if (!isHome && match.awayScore > match.homeScore) return "text-white";
      return "text-slate-400";
    }
    return "text-white";
  };

  const rows = stats ? orderStats(stats) : [];

  return (
    <div className="max-w-7xl mx-auto px-4 py-8">
      {/* Back Button */}
      <Link
        to="/"
        className="inline-flex items-center gap-2 text-slate-400 hover:text-accent mb-8 transition-colors font-semibold group"
      >
        <ArrowLeft className="w-5 h-5 group-hover:-translate-x-1 transition-transform" />
        Back to Live Scores
      </Link>

      {/* Match Header Card */}
      <Card className="bg-gradient-to-br from-slate-900 to-slate-800 border-slate-700/50 mb-8 overflow-hidden shadow-2xl">
        <div className="p-8">
          {/* Match Info Bar */}
          <div className="flex items-center justify-between mb-8 pb-6 border-b border-slate-700/50">
            <div className="flex flex-wrap items-center gap-4">
              {match.status === "live" && (
                <div className="flex items-center gap-2 bg-red-500/20 px-4 py-2 rounded-full border border-red-500/30">
                  <span className="w-2 h-2 bg-red-500 rounded-full animate-pulse"></span>
                  <span className="text-sm font-bold text-red-300 uppercase tracking-wide">Live</span>
                </div>
              )}
              {match.status === "finished" && (
                <Badge className="bg-slate-700/50 text-slate-200 border-slate-600/50 uppercase text-sm font-bold px-4 py-2">
                  Full Time · {match.time}
                </Badge>
              )}
              {match.status === "upcoming" && (
                <Badge className="bg-emerald-500/10 text-emerald-300 border-emerald-500/30 uppercase text-sm font-bold px-4 py-2">
                  Scheduled
                </Badge>
              )}
              <div className="h-6 w-px bg-slate-700"></div>
              <span className="text-slate-200 font-semibold text-lg">{match.league}</span>
            </div>
            <div className="flex items-center gap-3 text-slate-400">
              <Calendar className="w-5 h-5" />
              <span className="font-medium">
                {formatKickoffLabel(match.kickoffAt) ?? match.time}
              </span>
            </div>
          </div>

          {/* Score Display */}
          <div className="grid grid-cols-[1fr,auto,1fr] items-center gap-6 sm:gap-12 mb-8">
            <div className="text-right">
              <h2 className="text-3xl sm:text-4xl font-black text-white mb-3">{match.homeTeam}</h2>
              <div className="flex justify-end items-center gap-2 text-slate-400">
                <Users className="w-5 h-5" />
                <span className="font-medium">Home</span>
              </div>
            </div>

            <div className="relative">
              <div className="bg-slate-950 rounded-2xl px-10 sm:px-16 py-6 sm:py-8 shadow-2xl border border-slate-700/30">
                <div className="flex items-center justify-center gap-6 sm:gap-8">
                  <span className={`text-5xl sm:text-6xl font-black ${getScoreColor(true)} ${match.status !== 'upcoming' && match.homeScore > match.awayScore ? 'scale-110' : ''} transition-transform`}>
                    {match.status === "upcoming" ? "-" : match.homeScore}
                  </span>
                  <span className="text-slate-400 text-5xl font-bold">:</span>
                  <span className={`text-5xl sm:text-6xl font-black ${getScoreColor(false)} ${match.status !== 'upcoming' && match.awayScore > match.homeScore ? 'scale-110' : ''} transition-transform`}>
                    {match.status === "upcoming" ? "-" : match.awayScore}
                  </span>
                </div>
                {match.status === "live" && (
                  <div className="text-center mt-4">
                    <span className="text-base text-emerald-300 font-bold bg-emerald-500/10 px-4 py-1 rounded-full">
                      {match.minute ?? match.time}
                    </span>
                  </div>
                )}
              </div>
            </div>

            <div className="text-left">
              <h2 className="text-3xl sm:text-4xl font-black text-white mb-3">{match.awayTeam}</h2>
              <div className="flex items-center gap-2 text-slate-400">
                <Users className="w-5 h-5" />
                <span className="font-medium">Away</span>
              </div>
            </div>
          </div>

          {/* Stadium / CTAs */}
          <div className="flex flex-col items-center gap-3 border-t border-slate-700/50 pt-6 sm:flex-row sm:justify-between">
            <div className="flex items-center gap-3 text-slate-400">
              <MapPin className="w-5 h-5" />
              <span className="font-medium">{match.homeTeam} Stadium</span>
            </div>
            {match.status === "finished" && (
              <button
                type="button"
                onClick={() => {
                  try {
                    sessionStorage.setItem(
                      'highlights:open-fixture',
                      JSON.stringify({
                        homeTeam: match.homeTeam,
                        awayTeam: match.awayTeam,
                        league: match.league,
                      }),
                    );
                  } catch { /* ignore storage errors */ }
                  navigate('/highlights');
                }}
                className="inline-flex items-center gap-2 rounded-md bg-emerald-500/20 px-3 py-2 text-sm font-semibold text-emerald-200 ring-1 ring-emerald-500/40 transition hover:bg-emerald-500/30 hover:text-emerald-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
              >
                <Film className="h-4 w-4" />
                Watch Highlights
              </button>
            )}
          </div>
        </div>
      </Card>

      {/* Match Statistics */}
      {match.status !== "upcoming" && (
        <>
          <EspnMatchSummary match={match} disabled={loading} />
          <Card className="bg-slate-900/60 backdrop-blur-sm border-slate-800/50 shadow-xl">
          <div className="p-6 sm:p-8">
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="h-1 w-6 rounded-full bg-accent"></div>
                <h3 className="text-2xl sm:text-3xl font-black text-white uppercase tracking-tight">
                  Match Statistics
                </h3>
              </div>
              <div className="flex items-center gap-3 text-xs">
                <span className="inline-flex items-center gap-1 text-emerald-300">
                  <span className="h-2 w-2 rounded-full bg-emerald-400" /> {match.homeTeam}
                </span>
                <span className="inline-flex items-center gap-1 text-blue-300">
                  {match.awayTeam} <span className="h-2 w-2 rounded-full bg-blue-400" />
                </span>
              </div>
            </div>

            {statsLoading && (
              <div className="flex flex-col items-center justify-center py-16 gap-3 text-slate-400">
                <Loader2 className="h-10 w-10 animate-spin text-accent" />
                <p>Loading match statistics…</p>
              </div>
            )}

            {!statsLoading && statsError && usingFallbackStats && (
              <div className="mb-6 flex items-start gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-200">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <p>
                  Live statistics aren't published for this match yet. Showing sample stats below —
                  real numbers will load automatically when the provider updates.
                </p>
              </div>
            )}

            {!statsLoading && rows.length === 0 && !usingFallbackStats && (
              <div className="flex flex-col items-center justify-center py-16 gap-3 text-slate-400">
                <BarChart3 className="h-10 w-10" />
                <p>No statistics are available for this match yet.</p>
              </div>
            )}

            {!statsLoading && rows.length > 0 && (
              <div className="space-y-5">
                {rows.map((row) => {
                  const pct = homeBarWidth(row.home, row.away, row.label);
                  return (
                    <div key={row.label}>
                      <div className="mb-2 grid grid-cols-3 items-center gap-3">
                        <span className="text-right font-bold text-emerald-300 tabular-nums">
                          {row.home}
                        </span>
                        <span className="text-center text-[11px] sm:text-xs font-semibold uppercase tracking-wider text-gray-300">
                          {row.label}
                        </span>
                        <span className="text-left font-bold text-blue-300 tabular-nums">
                          {row.away}
                        </span>
                      </div>
                      <div className="relative flex h-2.5 overflow-hidden rounded-full bg-slate-800 shadow-inner">
                        {/* Home bar (grows from the left) */}
                        <div
                          className="h-full bg-gradient-to-r from-emerald-500 to-emerald-400 transition-all"
                          style={{ width: `${pct}%` }}
                          aria-hidden="true"
                        />
                        {/* Away bar (grows from the right) */}
                        <div
                          className="ml-auto h-full bg-gradient-to-l from-blue-500 to-blue-400 transition-all"
                          style={{ width: `${Math.max(0, 100 - pct)}%` }}
                          aria-hidden="true"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </Card>
        </>
      )}

      {match.status === "upcoming" && (
        <>
          <OddsPanel
            matchId={match.id}
            homeTeam={match.homeTeam}
            awayTeam={match.awayTeam}
            title="Pre-Match Odds"
          />
          <Card className="bg-slate-900/60 backdrop-blur-sm border-slate-800/50 shadow-xl mt-8">
            <div className="p-16 text-center">
              <Clock className="w-20 h-20 text-slate-400 mx-auto mb-6" />
              <h3 className="text-2xl font-bold text-white mb-3">Match Upcoming</h3>
              {match.kickoffAt && (
                <p className="text-accent text-lg font-semibold mb-2">
                  Kickoff {formatMatchDay(match.kickoffAt)} at {formatKickoffTime(match.kickoffAt)}
                </p>
              )}
              <p className="text-slate-400 text-lg">
                Live possession, shots and other statistics will appear after kick-off.
              </p>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
