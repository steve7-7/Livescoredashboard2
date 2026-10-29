"use client";

import { FadeIn } from "@/components/goaledge/animations";
import { ChartColumn } from "lucide-react";

/**
 * One day's settled record.
 *
 * `profit` is signed currency from a flat stake, or `null` when the day has no
 * settled picks — the bar still draws, it just carries no claim.
 */
export interface DailyPerformance {
  day: string;
  won: number;
  total: number;
  profit: number | null;
}

/**
 * Format a signed number as Kenyan shillings for the bar labels.
 * `null` renders an em dash: no data is not the same as zero profit.
 */
function formatProfit(profit: number | null): string {
  if (profit === null) return "—";
  const sign = profit >= 0 ? "+" : "-";
  return `${sign}Ksh ${Math.abs(Math.round(profit)).toLocaleString()}`;
}

/**
 * Seven-day accuracy chart.
 *
 * The ported version carried the week's results as a hardcoded literal — Mon 4/6
 * for "+Ksh 1,200", Thu 6/6 for "+Ksh 3,500", and so on. Those returns were
 * invented, and a live betting page asserting invented winnings is both
 * misleading and, in most markets, unlawful advertising.
 *
 * The bars are now built from the prediction feed's own settled results, so the
 * section shows this product's real record — including a bar with nothing behind
 * it rather than a fabricated one.
 */
export function WeeklyPerformance({ days = [] }: { days?: DailyPerformance[] }) {
  const hasData = days.some((d) => d.total > 0);

  return (
    <section className="border-b border-slate-200 bg-white px-4 py-16 sm:px-6 dark:border-slate-800 dark:bg-slate-900/50">
      <div className="mx-auto max-w-4xl">
        <FadeIn>
          <div className="mb-8 text-center">
            <span className="section-badge inline-flex items-center gap-1.5 rounded-full bg-violet-50 px-3 py-1 text-xs font-semibold text-violet-700 dark:bg-violet-950/30 dark:text-violet-400">
              <ChartColumn className="h-3.5 w-3.5" /> Performance
            </span>
            <h2 className="section-heading mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
              This week&apos;s performance
            </h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Daily accuracy over the last 7 days, from settled predictions.
            </p>
          </div>
        </FadeIn>

        {hasData ? (
          <FadeIn delay={0.15}>
            <div className="flex items-end justify-between gap-2 px-2 h-48 sm:gap-4">
              {days.map((d) => {
                const pct = d.total > 0 ? (d.won / d.total) * 100 : 0;
                const isProfit = (d.profit ?? 0) >= 0;
                return (
                  <div key={d.day} className="flex flex-1 flex-col items-center gap-2 group/bar">
                    <span className={`text-[10px] sm:text-xs font-bold tabular-nums ${d.profit === null ? "text-slate-400 dark:text-slate-500" : isProfit ? "text-emerald-600 dark:text-emerald-400" : "text-red-500 dark:text-red-400"}`}>
                      {formatProfit(d.profit)}
                    </span>
                    <div className="relative w-full max-w-[40px] rounded-t-lg bg-slate-100 dark:bg-slate-800" style={{ height: "140px" }}>
                      <div
                        className={`absolute bottom-0 left-0 right-0 rounded-t-lg transition-all duration-700 group-hover/bar:opacity-80 ${
                          d.total === 0
                            ? "bg-slate-200 dark:bg-slate-700"
                            : pct >= 80
                              ? "bg-gradient-to-t from-emerald-600 to-emerald-400"
                              : pct >= 50
                                ? "bg-gradient-to-t from-emerald-500 to-emerald-300"
                                : "bg-gradient-to-t from-red-400 to-red-300"
                        }`}
                        style={{ height: `${Math.max(d.total > 0 ? (pct / 100) * 140 : 6, 6)}px` }}
                      />
                      {d.total > 0 && (
                        <span className="absolute -top-5 left-1/2 -translate-x-1/2 text-[10px] font-bold text-slate-700 dark:text-slate-300 opacity-0 group-hover/bar:opacity-100 transition-opacity">
                          {d.won}/{d.total}
                        </span>
                      )}
                    </div>
                    <span className="text-[10px] sm:text-xs font-medium text-slate-500 dark:text-slate-400">{d.day}</span>
                  </div>
                );
              })}
            </div>
            <div className="mt-6 flex items-center justify-center gap-6 text-xs text-slate-500 dark:text-slate-400">
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-gradient-to-t from-emerald-600 to-emerald-400" /> 80%+</span>
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-gradient-to-t from-emerald-500 to-emerald-300" /> 50–79%</span>
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-gradient-to-t from-red-400 to-red-300" /> Below 50%</span>
            </div>
          </FadeIn>
        ) : (
          <FadeIn delay={0.15}>
            <p className="rounded-xl border border-slate-200 bg-slate-50 p-6 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900/40 dark:text-slate-400">
              No settled predictions in the last 7 days yet, so there is no
              accuracy record to chart. This section fills in as picks settle.
            </p>
          </FadeIn>
        )}
      </div>
    </section>
  );
}
