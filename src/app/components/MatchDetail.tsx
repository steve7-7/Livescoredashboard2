import { toDetailMatch } from "../services/matchNavigation";
import type { LiveMatch } from "../data/sportsData";
import { useEffect, useState } from "react";
import { useParams, Link, useNavigate, useLocation } from "react-router";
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
import { useEspnSummary } from "../hooks/useEspnSummary";
import { OddsPanel } from "./OddsPanel";
import { EspnMatchSummaryContent } from "./EspnMatchSummary";

export function MatchDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { matches, loading, error: feedError, useMockData: feedIsDemo, refetch } = useMatches({ pollIntervalMs: 30_000 });

  const location = useLocation();
  const selected = location.state?.selectedMatch as LiveMatch | undefined;
  // Only use the snapshot for this exact URL. Prefer current real feed data,
  // but never replace a selected real fixture with the fallback demo feed.
  const selectedMatch = selected && String(selected.id) === id
    && typeof selected.homeTeam === 'string' && typeof selected.awayTeam === 'string'
    ? toDetailMatch(selected) : undefined;
  const currentMatch = matches.find((m) => String(m.id) === String(id));
  const feedMatch = (!feedIsDemo && currentMatch) || selectedMatch || currentMatch;
  const useMockData = feedMatch === selectedMatch ? Boolean(location.state?.demo) : feedIsDemo;
  const summaryResult = useEspnSummary(feedMatch, { disabled: !feedMatch || useMockData });
  const summary = summaryResult.summary;
  const match = feedMatch && summary ? {
    ...feedMatch,
    homeScore: summary.home.score,
    awayScore: summary.away.score,
    status: summary.statusState === 'post' ? 'finished' as const
      : summary.statusState === 'in' ? 'live' as const
      : summary.statusState === 'pre' ? 'upcoming' as const : feedMatch.status,
    time: summary.statusDetail || summary.clock || feedMatch.time,
    minute: summary.clock || summary.statusDetail || feedMatch.minute,
  } : feedMatch;

  const [stats, setStats] = useState<MatchStatistics | null>(null);
  const [statsLoading, setStatsLoading] = useState(false);
  const [statsError, setStatsError] = useState<string | null>(null);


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
    setStats(null);
    setStatsError(null);
    setStatsLoading(false);
    if (!match || match.status === 'upcoming' || useMockData) return;
    let cancelled = false;

    let pending = false;
    const load = async () => {
      if (pending) return;
      pending = true;
      setStatsLoading(true);
      setStatsError(null);
      const res = await fetchMatchStatistics(match.id);
      if (cancelled) return;
      if (res.success && Object.keys(res.statistics).length > 0) {
        setStats(res.statistics);
      } else {
        setStats(null);
        setStatsError(res.error ? "Statistics are temporarily unavailable. Please try again later." : null);
      }
      setStatsLoading(false);
      pending = false;
    };

    load();
    const timer = match.status === 'live' ? setInterval(() => {
      if (document.visibilityState !== 'hidden') void load();
    }, 30_000) : undefined;
    return () => { cancelled = true; clearInterval(timer); };
  }, [match?.id, match?.status, useMockData]);

  if (loading && !match) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-20 text-center">
        <div className="inline-block animate-spin rounded-full h-12 w-12 border-4 border-slate-700 border-t-emerald-500"></div>
        <p className="text-white mt-4">Loading match details...</p>
      </div>
    );
  }

  if (!match) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-20 text-center">
        <h1 className="text-2xl sm:text-3xl font-bold text-white mb-4">Match details unavailable</h1>
        <p className="text-white mb-4">
          {feedError || useMockData
            ? "The match feed is temporarily unavailable. We cannot verify this fixture right now."
            : "This fixture is not in the current feed. Older matches and some competitions may not be covered."}
        </p>
        <button type="button" onClick={() => void refetch()} className="block mx-auto min-h-11 rounded-lg border border-border px-4 mb-4 text-white">Try again</button>
        <Link to="/" className="text-accent hover:text-accent/80 font-semibold">
          Back to Live Scores
        </Link>
      </div>
    );
  }

  const rows = stats ? orderStats(stats) : [];

  return (
    <div className="max-w-7xl mx-auto px-4 py-8">
      {/* Back Button */}
      <Link
        to="/"
        className="inline-flex min-h-11 items-center gap-2 text-white hover:text-accent mb-8 transition-colors font-semibold group"
      >
        <ArrowLeft className="w-5 h-5 group-hover:-translate-x-1 transition-transform" />
        Back to Live Scores
      </Link>

      {(useMockData || feedError) && (
        <p role="status" className="mb-4 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-200">
          {useMockData ? 'Demo match — scores are sample data, not live results.' : 'Live updates are temporarily unavailable. Showing the last loaded score.'}
        </p>
      )}
      {/* Match Header Card */}
      <Card className="bg-gradient-to-br from-slate-900 to-slate-800 border-slate-700/50 mb-8 overflow-hidden shadow-2xl">
        <div className="p-4 sm:p-6 lg:p-8">
          {/* Match Info Bar */}
          <div className="flex flex-col items-start gap-4 sm:flex-row sm:flex-wrap sm:justify-between mb-6 pb-6 border-b border-slate-700/50">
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
            <div className="flex items-center gap-3 text-white">
              <Calendar className="w-5 h-5" />
              <span className="font-medium">
                {formatKickoffLabel(match.kickoffAt) ?? match.time}
              </span>
            </div>
          </div>

          {/* Score Display */}
          <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-4 lg:gap-8 mb-8">
            <div className="min-w-0 text-center md:text-right">
              <h2 className="text-xl sm:text-2xl lg:text-3xl break-words font-black text-white mb-3">{match.homeTeam}</h2>
              <div className="flex justify-center md:justify-end items-center gap-2 text-white">
                <Users className="w-5 h-5" />
                <span className="font-medium">Home</span>
              </div>
            </div>

            <div className="relative min-w-0 w-full md:w-auto">
              <div className="bg-slate-950 rounded-2xl px-3 sm:px-5 lg:px-8 py-5 sm:py-6 shadow-2xl border border-slate-700/30">
                <div className="flex items-center justify-center gap-3 sm:gap-4">
                  <span className={`text-4xl sm:text-5xl font-black text-white ${match.status !== 'upcoming' && match.homeScore > match.awayScore ? 'scale-110' : ''} transition-transform`}>
                    {match.status === "upcoming" ? "-" : match.homeScore}
                  </span>
                  <span className="text-white text-3xl font-bold">:</span>
                  <span className={`text-4xl sm:text-5xl font-black text-white ${match.status !== 'upcoming' && match.awayScore > match.homeScore ? 'scale-110' : ''} transition-transform`}>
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

            <div className="min-w-0 text-center md:text-left">
              <h2 className="text-xl sm:text-2xl lg:text-3xl break-words font-black text-white mb-3">{match.awayTeam}</h2>
              <div className="flex justify-center md:justify-start items-center gap-2 text-white">
                <Users className="w-5 h-5" />
                <span className="font-medium">Away</span>
              </div>
            </div>
          </div>

          {/* Stadium / CTAs */}
          <div className="flex flex-col items-center gap-3 border-t border-slate-700/50 pt-6 sm:flex-row sm:justify-between">
            <div className="flex items-center gap-3 text-white">
              <MapPin className="w-5 h-5" />
              <span className="font-medium">{summary?.venue || 'Venue not available'}</span>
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
                className="inline-flex min-h-11 items-center gap-2 rounded-md bg-emerald-500/20 px-3 py-2 text-sm font-semibold text-emerald-200 ring-1 ring-emerald-500/40 transition hover:bg-emerald-500/30 hover:text-emerald-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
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
          <EspnMatchSummaryContent match={match} disabled={useMockData} result={summaryResult} />
          <Card className="bg-slate-900/60 backdrop-blur-sm border-slate-800/50 shadow-xl">
          <div className="p-4 sm:p-8">
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="h-1 w-6 rounded-full bg-accent"></div>
                <h3 className="text-xl sm:text-3xl font-black text-white uppercase tracking-tight">
                  Match Statistics
                </h3>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <span className="inline-flex items-center gap-1 text-emerald-300">
                  <span className="h-2 w-2 rounded-full bg-emerald-400" /> {match.homeTeam}
                </span>
                <span className="inline-flex items-center gap-1 text-blue-300">
                  {match.awayTeam} <span className="h-2 w-2 rounded-full bg-blue-400" />
                </span>
              </div>
            </div>

            {statsLoading && (
              <div className="flex flex-col items-center justify-center py-16 gap-3 text-white">
                <Loader2 className="h-10 w-10 animate-spin text-accent" />
                <p>Loading match statistics…</p>
              </div>
            )}

            {!statsLoading && statsError && (
              <div className="mb-6 flex items-start gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-200">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <p>
                  {statsError}
                </p>
              </div>
            )}

            {!statsLoading && rows.length === 0 && !statsError && (
              <div className="flex flex-col items-center justify-center py-16 gap-3 text-white">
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
                      <div className="mb-2 grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)_minmax(0,1fr)] items-center gap-2 break-words">
                        <span className="text-right font-bold text-emerald-300 tabular-nums">
                          {row.home}
                        </span>
                        <span className="text-center text-[11px] sm:text-xs font-semibold uppercase tracking-wider text-white">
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
            <div className="p-5 sm:p-10 lg:p-16 text-center">
              <Clock className="w-20 h-20 text-white mx-auto mb-6" />
              <h3 className="text-2xl font-bold text-white mb-3">Match Upcoming</h3>
              {match.kickoffAt && (
                <p className="text-accent text-lg font-semibold mb-2">
                  Kickoff {formatMatchDay(match.kickoffAt)} at {formatKickoffTime(match.kickoffAt)}
                </p>
              )}
              <p className="text-white text-lg">
                Available match statistics will appear after kick-off when published by the provider.
              </p>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
