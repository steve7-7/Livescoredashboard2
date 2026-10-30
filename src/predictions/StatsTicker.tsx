"use client";

import {
  Target,
  TrendingUp,
  Users,
  Zap,
  ArrowRight,
} from "lucide-react";
import type { OddsFeedItem } from "@/types/goaledge";

/**
 * The four headline figures, supplied by the page.
 *
 * The ported version hardcoded these — "Total Predictions 1,247", "Win Rate
 * (30d) 53.2%", "Active Users 2,841", "Avg. Odds Hit 1.72", each with an
 * invented week-on-week trend. None of those numbers exist in this product, and
 * publishing them on a live betting page would misstate the service's record.
 *
 * Every value here is now computed from the prediction feed the page already
 * loads, and "Active Users" — which nothing in this app measures — is replaced
 * by leagues covered, which it does know. A figure with no real source renders
 * as an em dash rather than a guess.
 */
export interface StatsTickerValues {
  /** Published predictions currently in the feed. */
  totalPredictions: string;
  /** Win rate over settled picks in the last 30 days. */
  winRate30d: string;
  /** Distinct competitions represented in the feed. */
  leaguesCovered: string;
  /** Mean price of winning selections. */
  avgOdds: string;
}

export function StatsTicker({
  values,
  oddsFeed,
  leagues = [],
}: {
  values: StatsTickerValues;
  oddsFeed: OddsFeedItem[];
  /** Real competition names for the marquee; empty hides it. */
  leagues?: string[];
}) {
  const stats = [
    { label: "Published Predictions", value: values.totalPredictions, icon: <Target className="h-5 w-5" />, tooltip: "Predictions currently published in the feed" },
    { label: "Win rate (30d)", value: values.winRate30d, icon: <TrendingUp className="h-5 w-5" />, tooltip: "Share of settled picks that won in the last 30 days" },
    { label: "Leagues covered", value: values.leaguesCovered, icon: <Users className="h-5 w-5" />, tooltip: "Distinct competitions with published predictions" },
    { label: "Avg. winning odds", value: values.avgOdds, icon: <Zap className="h-5 w-5" />, tooltip: "Mean price of selections that won" },
  ];

  // The marquee repeats the list so the loop is seamless; two copies is enough
  // however many leagues the feed returns.
  const marquee = leagues.length > 0 ? [...leagues, ...leagues] : [];

  return (
    <>
      {/* ==================== STATS TICKER ==================== */}
      <section className="border-y border-slate-200 bg-white py-8 sm:py-10 dark:border-slate-800 dark:bg-slate-900/60">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 sm:gap-6">
            {stats.map((stat) => (
              <div key={stat.label} className="stat-card-bg group relative text-center rounded-2xl p-5 transition-all hover:shadow-md hover:shadow-emerald-500/5">
                <div className="mx-auto mb-2.5 flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 transition-all group-hover:scale-110 group-hover:shadow-md group-hover:shadow-emerald-500/10 dark:bg-emerald-900/30 dark:text-emerald-400">
                  {stat.icon}
                </div>
                <p className="text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-50">{stat.value}</p>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{stat.label}</p>
                {/* Tooltip on hover */}
                <div className="pointer-events-none absolute -top-10 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-lg bg-slate-800 px-3 py-1.5 text-[11px] font-medium text-white opacity-0 shadow-lg transition-opacity group-hover:opacity-100 dark:bg-slate-700">
                  {stat.tooltip}
                  <div className="absolute -bottom-1 left-1/2 h-2 w-2 -translate-x-1/2 rotate-45 bg-slate-800 dark:bg-slate-700" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ==================== LIVE ODDS FEED ==================== */}
      {oddsFeed.length > 0 && (
        <div className="border-b border-slate-200 bg-white px-4 py-2.5 sm:px-6 lg:px-8 dark:border-slate-800 dark:bg-slate-900/80">
          <div className="mx-auto max-w-7xl">
            <div className="flex items-center gap-2 overflow-x-auto scrollbar-none">
              <span className="shrink-0 flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                <span className="relative flex h-1.5 w-1.5">
                  <span className="live-pulse absolute inline-flex h-full w-full rounded-full bg-emerald-500" />
                  <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-500" />
                </span>
                Odds Live
              </span>
              <div className="mx-2 h-4 w-px shrink-0 bg-slate-200 dark:bg-slate-700" />
              {oddsFeed.slice(0, 5).map((item, i) => (
                <span key={`${item.matchId}-${item.timestamp}-${i}`} className={`shrink-0 inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium ${item.direction === "up" ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-900/20 dark:text-emerald-400" : "bg-red-50 text-red-700 dark:bg-red-900/20 dark:text-red-400"}`}>
                  <TrendingUp className={`h-3 w-3 ${item.direction === "down" ? "rotate-180" : ""}`} />
                  <span className="font-semibold">{item.homeTeam}</span>
                  <span className="odds-value tabular-nums">{item.oldOdds}</span>
                  <ArrowRight className="h-3 w-3 opacity-50" />
                  <span className="odds-value font-bold tabular-nums">{item.newOdds}</span>
                  <span className="text-[10px]">{item.bookmaker}</span>
                </span>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ==================== LEAGUE MARQUEE ==================== */}
      {marquee.length > 0 && (
        <div className="overflow-hidden border-b border-slate-200 bg-slate-50 py-3 dark:border-slate-800 dark:bg-slate-900/40">
          <div className="marquee-fade-left marquee-fade-right">
            <div className="marquee-track flex gap-8 animate-marquee">
              {marquee.map((league, i) => (
                <span key={`${league}-${i}`} className="flex shrink-0 items-center gap-2 text-sm font-medium text-slate-400 dark:text-slate-500">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  {league}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
