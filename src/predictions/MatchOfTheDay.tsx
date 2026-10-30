"use client";

/**
 * The featured pick on `/sure-bets`.
 *
 * This card used to be a fixed mock: an "Inter Milan vs Juventus" fixture with
 * invented points tallies, invented xG, invented goals and clean sheets, a
 * hardcoded "Odds Boost Applied 1.35 → 1.40" and a "LIVE ON TV" badge — none of
 * which came from any feed. It rendered for every visitor who had at least one
 * upcoming tip, so a real visitor was shown a match that may not exist, at odds
 * no bookmaker had quoted. That is the same class of problem the rest of this
 * board was cleaned of, and it is the most prominent card on the page.
 *
 * It now features a *real* tip — the board's highest-confidence upcoming pick —
 * and every value on it is carried across from that tip:
 *
 *   • teams, league, kick-off, selection, price and confidence: the tip itself;
 *   • form pills and the per-side tallies: the `homeForm` / `awayForm` and
 *     `homeFormStats` / `awayFormStats` that ESPN's schedule supplied;
 *   • crests: the crest URLs on the tip, with team initials when a crest is
 *     missing (a neutral badge, never a guessed club colour).
 *
 * Anything a feed did not supply is omitted rather than filled in. There is no
 * "boost" block any more: this app does not run a price-boost programme, and a
 * struck-through price next to a better one claims that it does.
 */
import { FadeIn } from "@/components/goaledge/animations";
import { Radio, Ticket, Eye, Target, Flame } from "lucide-react";
import type { FormResult, FormStats, Tip } from "@/types/goaledge";
import { MatchCountdown } from "./MatchCountdown";
import { abbrOf } from "@/app/components/predictions/oddsBoard";

/**
 * The pick to feature: the highest-confidence upcoming tip.
 *
 * Ties keep feed order, which is soonest kick-off first, so two picks on the
 * same confidence show the one that starts earlier. Returns null when there is
 * nothing upcoming — the section then renders nothing at all rather than a
 * placeholder card.
 */
export function featuredTip(tips: Tip[]): Tip | null {
  let best: Tip | null = null;
  for (const tip of tips) {
    if (tip.status !== "upcoming") continue;
    if (!tip.homeTeam || !tip.awayTeam) continue;
    if (!best || tip.confidence > best.confidence) best = tip;
  }
  return best;
}

const FORM_CLASSES: Record<FormResult, string> = {
  W: "bg-emerald-500",
  L: "bg-red-500",
  D: "bg-amber-500",
};

/** One side's recent results, oldest first. Renders nothing without form. */
function FormPills({ form }: { form?: FormResult[] }) {
  if (!form || form.length === 0) return null;
  return (
    <div className="mt-2 flex justify-center gap-1">
      {form.map((result, i) => (
        <span
          key={`${result}-${i}`}
          className={`flex h-5 w-5 items-center justify-center rounded text-[9px] font-bold text-white ${FORM_CLASSES[result]}`}
          title={result === "W" ? "Win" : result === "L" ? "Loss" : "Draw"}
        >
          {result}
        </span>
      ))}
    </div>
  );
}

/** "3W · 1D · 1L" over the games the form pills show, or null without stats. */
function recordLabel(stats?: FormStats | null): string | null {
  if (!stats || stats.played === 0) return null;
  return `${stats.won}W · ${stats.drawn}D · ${stats.lost}L`;
}

/** A crest, or team initials on a neutral badge when no crest is published. */
function TeamBadge({ name, crest }: { name: string; crest?: string }) {
  if (crest) {
    return <img src={crest} alt="" className="mx-auto h-16 w-16 object-contain" />;
  }
  return (
    <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-slate-600 to-slate-800 text-xl font-black text-white shadow-lg">
      {abbrOf(name)}
    </div>
  );
}

/** A stat pair, shown only when the feed carries it for both sides. */
interface StatRow {
  label: string;
  home: number;
  away: number;
}

/**
 * Scoreline-style comparisons built from the two `FormStats`.
 *
 * Only fields ESPN actually reports are used — wins, goals and clean sheets.
 * xG was in the mock and is deliberately gone: this feed does not publish it,
 * and a made-up xG on a betting card is worse than no xG.
 */
export function formStatRows(home?: FormStats | null, away?: FormStats | null): StatRow[] {
  if (!home || !away || home.played === 0 || away.played === 0) return [];
  return [
    { label: "Wins", home: home.won, away: away.won },
    { label: "Goals scored", home: home.goalsFor, away: away.goalsFor },
    { label: "Clean sheets", home: home.cleanSheets, away: away.cleanSheets },
  ];
}

export function MatchOfTheDay({
  tips,
  onAddToSlip,
  onView,
  inSlip = false,
}: {
  tips: Tip[];
  onAddToSlip: (tip: Tip) => void;
  /** Open the real detail drawer. Omitted when the board does not pass one. */
  onView?: (tip: Tip) => void;
  /** Whether the featured pick is already on the bet slip. */
  inSlip?: boolean;
}) {
  const featured = featuredTip(tips);
  if (!featured) return null;

  const stats = formStatRows(featured.homeFormStats, featured.awayFormStats);
  const homeRecord = recordLabel(featured.homeFormStats);
  const awayRecord = recordLabel(featured.awayFormStats);
  const h2h = featured.headToHeadRecord;

  return (
    <section className="relative border-b border-slate-200 bg-white px-4 py-16 sm:px-6 dark:border-slate-800 dark:bg-slate-900/50">
      <div className="mx-auto max-w-4xl">
        <FadeIn>
          <div className="mb-6 text-center">
            <span className="section-badge inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400">
              <Radio className="h-3.5 w-3.5" /> Featured Match
            </span>
            <h2 className="section-heading mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
              Match of the Day
            </h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              The board&apos;s highest-confidence upcoming pick.
            </p>
          </div>
        </FadeIn>

        <FadeIn delay={0.1}>
          <div className="spotlight-card overflow-hidden rounded-3xl border-2 border-emerald-200 bg-gradient-to-br from-white via-emerald-50/30 to-white p-1 dark:border-emerald-800/60 dark:from-slate-800 dark:via-emerald-950/20 dark:to-slate-800">
            <div className="overflow-hidden rounded-[20px]">
              {/* Competition + market. Both are on the tip; the old "LIVE ON TV"
                  badge was not — this app has no broadcast data for it. */}
              <div className="relative bg-gradient-to-r from-emerald-600 to-teal-600 px-6 py-5 text-white">
                <div
                  className="absolute inset-0 bg-[url('data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iNDAiIGhlaWdodD0iNDAiIHZpZXdCb3g9IjAgMCA0MCA0MCIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj48Y2lyY2xlIGN4PSIyMCIgY3k9IjIwIiByPSIxIiBmaWxsPSJyZ2JhKDI1NSwyNTUsMjU1LDAuMDUpIi8+PC9zdmc+')] opacity-50"
                  aria-hidden="true"
                />
                <div className="relative flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm text-emerald-100">
                    <span className="min-w-0 truncate">
                      {featured.flag ? `${featured.flag} ` : ""}
                      {featured.league}
                      {featured.country ? ` · ${featured.country}` : ""}
                      {" · "}
                      {featured.matchTime}
                    </span>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <span className="rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-bold backdrop-blur-sm">
                      {featured.predictionType}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-0.5 text-[11px] font-extrabold backdrop-blur-sm">
                      <Flame className="h-3 w-3" /> Top pick · {featured.confidence}%
                    </span>
                  </div>
                </div>
              </div>

              {/* Teams */}
              <div className="bg-white px-6 py-8 dark:bg-slate-900">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1 text-center">
                    <TeamBadge name={featured.homeTeam} crest={featured.homeTeamCrest} />
                    <p className="mt-3 break-words text-lg font-bold text-slate-900 dark:text-white">
                      {featured.homeTeam}
                    </p>
                    {homeRecord && <p className="text-xs text-slate-400">{homeRecord}</p>}
                    <FormPills form={featured.homeForm} />
                  </div>
                  <div className="flex shrink-0 flex-col items-center gap-2 px-2 sm:px-6">
                    <div className="rounded-xl bg-slate-100 px-3 py-2 dark:bg-slate-800">
                      <p className="text-xs font-medium text-slate-600 dark:text-slate-400">vs</p>
                    </div>
                    <MatchCountdown matchTime={featured.matchTime} />
                  </div>
                  <div className="min-w-0 flex-1 text-center">
                    <TeamBadge name={featured.awayTeam} crest={featured.awayTeamCrest} />
                    <p className="mt-3 break-words text-lg font-bold text-slate-900 dark:text-white">
                      {featured.awayTeam}
                    </p>
                    {awayRecord && <p className="text-xs text-slate-400">{awayRecord}</p>}
                    <FormPills form={featured.awayForm} />
                  </div>
                </div>

                {/* Head-to-head, only when the two sides have actually met. */}
                {h2h && h2h.games > 0 && (
                  <p className="mt-6 text-center text-[11px] text-slate-400 dark:text-slate-500">
                    Head to head in {h2h.games} meeting{h2h.games === 1 ? "" : "s"}:{" "}
                    {featured.homeTeam} {h2h.homeWins} · {h2h.draws} draw
                    {h2h.draws === 1 ? "" : "s"} · {featured.awayTeam} {h2h.awayWins}
                  </p>
                )}

                {/* Recent-totals comparison, built from the feed's own form stats. */}
                {stats.length > 0 && (
                  <div className="mt-8 grid grid-cols-1 gap-3 sm:grid-cols-3">
                    {stats.map((stat) => (
                      <div
                        key={stat.label}
                        className="rounded-xl border border-slate-100 bg-slate-50/50 p-3 text-center dark:border-slate-800 dark:bg-slate-800/50"
                      >
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                          {stat.label}
                        </p>
                        <div className="mt-1.5 flex items-center justify-center gap-2">
                          <span
                            className={`text-sm font-bold ${
                              stat.home > stat.away
                                ? "text-emerald-600 dark:text-emerald-400"
                                : "text-slate-700 dark:text-slate-300"
                            }`}
                          >
                            {stat.home}
                          </span>
                          <span className="text-xs text-slate-300 dark:text-slate-600">-</span>
                          <span
                            className={`text-sm font-bold ${
                              stat.away > stat.home
                                ? "text-emerald-600 dark:text-emerald-400"
                                : "text-slate-700 dark:text-slate-300"
                            }`}
                          >
                            {stat.away}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* The pick itself: selection, published price, stated confidence. */}
                <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-900/50 dark:bg-emerald-950/30">
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                      <Target className="h-3.5 w-3.5" /> Our prediction
                    </p>
                    <p className="mt-0.5 break-words text-base font-bold text-slate-900 dark:text-white">
                      {featured.prediction}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {featured.confidence}% · {featured.confidenceLabel}
                      {featured.tipster ? ` · ${featured.tipster}` : ""}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-[10px] uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                      Price
                    </p>
                    <p className="text-2xl font-extrabold tabular-nums text-emerald-600 dark:text-emerald-400">
                      {featured.odds}
                    </p>
                  </div>
                </div>

                {/* Actions — both operate on the featured tip, not a guess. */}
                <div className="mt-4 flex flex-wrap gap-3">
                  <button
                    onClick={() => onAddToSlip(featured)}
                    className={`inline-flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold shadow-sm transition-all hover:-translate-y-0.5 active:translate-y-0 ${
                      inSlip
                        ? "bg-emerald-50 text-emerald-700 shadow-none ring-1 ring-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400 dark:ring-emerald-900"
                        : "bg-emerald-600 text-white shadow-emerald-600/20 hover:bg-emerald-500 hover:shadow-emerald-500/30"
                    }`}
                  >
                    <Ticket className="h-4 w-4" /> {inSlip ? "On your slip" : "Add to Bet Slip"}
                  </button>
                  {onView && (
                    <button
                      onClick={() => onView(featured)}
                      className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-700 transition-all hover:border-emerald-300 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-emerald-600"
                    >
                      <Eye className="h-4 w-4" /> Full Analysis
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </FadeIn>
      </div>
      {/* contrast-audit-ignore: decorative section-divider wave (SVG fill, not text) */}
      <div className="pointer-events-none absolute bottom-0 left-0 right-0 -mb-px overflow-hidden leading-none">
        <svg
          viewBox="0 0 1200 40"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="h-8 w-full text-slate-50 dark:text-slate-900/60"
          preserveAspectRatio="none"
        >
          <path d="M0 40V20C200 0 400 40 600 20C800 0 1000 40 1200 20V40H0Z" fill="currentColor" />
        </svg>
      </div>
    </section>
  );
}
