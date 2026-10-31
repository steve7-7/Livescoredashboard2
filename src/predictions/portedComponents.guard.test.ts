/**
 * Guard for the twelve prediction components ported into `src/predictions/`.
 *
 * They arrived from another project with four imports that did not exist in
 * this repo — `@/types/goaledge`, `@/components/goaledge/animations`,
 * `@/components/goaledge/MatchCountdown` and `@/lib/generate-analysis` — so
 * `tsc` could not compile them and CI went red on `main`. They were also
 * fetching four endpoints from a backend this deployment does not run.
 *
 * This file pins the three things that made them work, because each one is
 * easy to undo by accident and none of them fails loudly:
 *
 *   1. every one of the twelve is actually wired into `/sure-bets`;
 *   2. none of them calls an `/api/…` endpoint (they would 404 — `vercel.json`
 *      deliberately excludes `api/` from the SPA catch-all);
 *   3. no fabricated figures come back — the stats and the weekly chart are
 *      computed from the feed, and a component that hardcodes a win rate or a
 *      shilling profit fails here.
 */
import { describe, expect, it } from 'vitest';

import board from '@/app/components/predictions/SureBetsBoards.tsx?raw';
import sureBetsPage from '@/app/components/sports/SureBets.tsx?raw';

/**
 * Every `.tsx` in `src/predictions/`, as source text.
 *
 * Imported with Vite's `?raw` loader rather than `node:fs`: the app's tsconfig
 * does not include Node's types, so a filesystem read fails `tsc`. The sibling
 * guard file is `.ts`, so the glob never includes itself.
 */
const sourcesRaw = import.meta.glob('./*.tsx', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const BOARD = 'SureBetsBoards.tsx';

/** The twelve components the brief asked for, by file name. */
const WIRED = [
  'MatchCountdown',
  'MatchOfTheDay',
  'OddsCompareModal',
  'QuickPredict',
  'ShareModal',
  'StatsTicker',
  'TipCard',
  'TipCardSkeleton',
  'TipDetailPanel',
  'TipResults',
  'TipsSection',
  'WeeklyPerformance',
] as const;

/**
 * Strip comments before scanning.
 *
 * The components legitimately *describe* the values that were removed — the
 * StatsTicker docstring names "Active Users 2,841" to explain why it is gone —
 * and scanning raw text flags the explanation instead of the code.
 */
function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
}

/** Only the production sources — sibling `.test.tsx` files are not shipped. */
const sources = Object.entries(sourcesRaw)
  .filter(([path]) => !path.endsWith('.test.tsx'))
  .map(([path, body]) => ({ name: path.replace(/^\.\//, ''), body: stripComments(body) }));

describe('ported prediction components', () => {
  it('ships exactly the twelve components the board expects', () => {
    const names = sources.map((s) => s.name.replace(/\.tsx$/, '')).sort();
    expect(names).toEqual([...WIRED].sort());
  });

  it('wires all twelve into the sure-bets board', () => {
    // Reached transitively counts: TipCard renders MatchCountdown, and
    // TipsSection renders TipCard and TipCardSkeleton. Only the two that are
    // exclusively used lower down are exempt from a direct import.
    const indirect = new Set(['MatchCountdown', 'TipCard', 'TipCardSkeleton']);
    const missing = WIRED.filter((name) => {
      if (indirect.has(name)) return false;
      return !new RegExp(`from '@/predictions/${name}'`).test(board);
    });
    expect(missing, `not mounted by ${BOARD}`).toEqual([]);
  });

  it('mounts the board on the sure-bets page', () => {
    expect(sureBetsPage).toContain('<SureBetsBoards');
  });

  it('never calls an /api/ endpoint', () => {
    // The catch-all in vercel.json is `/((?!api/|_vercel/|\.well-known/).*)`,
    // so anything under /api/ is passed to the platform and 404s here.
    const offenders = sources
      .filter(({ body }) => /fetch\(\s*[`"']\/api\//.test(body))
      .map((s) => s.name);
    expect(offenders, '/api/ requests would 404 in this deployment').toEqual([]);
  });

  it('does not hardcode headline figures or profits', () => {
    const fabricated = [
      /value:\s*"\d[\d,.]*"/, // StatsTicker's invented "1,247"
      /Active Users/, // a metric this product does not measure
      /profit:\s*"[+-]?Ksh/, // WeeklyPerformance's invented returns
      /won:\s*\d+,\s*total:\s*\d+/, // hardcoded daily tallies
    ];
    const offenders = sources
      .filter(({ body }) => fabricated.some((re) => re.test(body)))
      .map((s) => s.name);
    expect(offenders, 'fabricated figures must come from the feed instead').toEqual([]);
  });

  it('keeps the goaledge stylesheet out of the theme', () => {
    // `globals.css` was goaledge's *entire* Tailwind entry — `@import
    // "tailwindcss"`, a second `@theme inline` and its own `:root`. Importing it
    // would have redefined the palette underneath every page of this app.
    //
    // It is gone, and the styles the components actually need were lifted into
    // `src/styles/predictions.css`. Verified structurally rather than by reading
    // the CSS: vitest stubs `.css` imports to an empty string, so a `?raw` read
    // proves nothing. The glob below covers `.tsx` only, so the real assertion is
    // that the board imports the scoped sheet and no second entry survives.
    expect(sources.map((s) => s.name)).not.toContain('globals.css');
    expect(board).toContain("@/styles/predictions.css");
  });

  it('never hardcodes a fixture, a price boost or a broadcast badge', () => {
    // MatchOfTheDay used to be a fixed mock: an Inter Milan vs Juventus card
    // with invented points, xG, goals, clean sheets and an "Odds Boost 1.35 →
    // 1.40", shown to every visitor with one upcoming tip. It is feed-driven
    // now, and each fragment of that mock is banned so it cannot return.
    //
    // The patterns are split per component on purpose: a generic "club name"
    // rule would flag legitimate copy elsewhere, and a rule this broad stops
    // being read.
    const banned: Array<{ name: string; re: RegExp; why: string }> = [
      { name: 'Inter Milan', re: /Inter Milan/, why: 'the invented spotlight fixture' },
      { name: 'Juventus', re: /Juventus/, why: 'the invented spotlight fixture' },
      { name: 'pts tally', re: /\d+(?:st|nd|rd|th)? · \d+ pts/, why: 'league position this app never fetches' },
      { name: 'xG stat', re: /xG \(Last 5\)/, why: 'expected goals, which no feed here publishes' },
      { name: 'odds boost', re: /Odds Boost|BOOSTED|line-through/, why: 'a price boost programme that does not exist' },
      { name: 'broadcast badge', re: /LIVE ON TV/, why: 'broadcast data the board never loads' },
      { name: 'hardcoded stat pair', re: /home:\s*"\d+(?:\.\d+)?"/, why: 'a stat literal instead of the feed value' },
      { name: 'hardcoded form run', re: /\["W",\s*"W",\s*"D"/, why: 'a form strip literal instead of the feed value' },
    ];
    const offenders: string[] = [];
    for (const { body, name } of sources) {
      for (const { re, why } of banned) {
        if (re.test(body)) offenders.push(`${name}: ${why}`);
      }
    }
    expect(offenders, 'these values must come from the tip, not a literal').toEqual([]);
  });

  it('takes per-book prices from ESPN instead of nudging our own price', () => {
    // TipDetailPanel's "Best Odds Across Bookmakers" table listed five books and
    // derived four of the prices from the tip's own number (`oddsNum - 0.05`,
    // `+ 0.03`, `+ 0.1`, `- 0.02`). None of those brands exists in any feed this
    // app reads, so the table answered "is this a good price?" with arithmetic
    // dressed up as market data. It now renders `BookmakerCompare`, which reads
    // ESPN's per-book quotes for the fixture and says so when there is nothing
    // to compare.
    const invented = /BetKing|SportyBet|MozzartBet|Betika/;
    // Comments are stripped: a note explaining what was removed must not trip
    // the rule that removed it.
    const offenders = sources.filter(({ body }) => invented.test(stripComments(body))).map((s) => s.name);
    expect(offenders, 'a bookmaker row must exist because ESPN priced it').toEqual([]);

    // And the comparison is actually mounted, not just removed.
    const panel = sources.find((s) => s.name === 'TipDetailPanel.tsx');
    expect(panel?.body).toContain('<BookmakerCompare');
  });

  it('never multiplies a price to invent a market', () => {
    // The other half of the same defect: a 1X2 / Over-Under / BTTS table whose
    // prices were `oddsNum * 2.5`, `* 0.8`, `* 1.1`, `* 0.9`, `* 0.85` — three
    // markets conjured from one quote. A market exists here only when a feed
    // prices it; the multiplication is pinned out.
    const scaled = /\bodd?s?(?:Num)?\s*\*\s*\d|\d\s*\*\s*odd?s?(?:Num)?\b/;
    const offenders = sources.filter(({ body }) => scaled.test(stripComments(body))).map((s) => s.name);
    expect(offenders, 'a market price must come from a feed, never from our own quote × n').toEqual([]);
  });

  it('never invents a number to fill a data block', () => {
    // Three fabrications shipped in this folder and were removed by the ESPN
    // pass; each is pinned here so it cannot come back by accident.
    //
    //   • TipCard printed a literal "3-win streak" on every card.
    //   • TipDetailPanel drew xG, possession, shots and corners from
    //     `Math.random()` and presented them as match statistics.
    //   • Its league table hardcoded positions for the real sides and filled
    //     the rest with "Team Alpha/Beta/Gamma".
    const fabrications = [
      /Math\.random\s*\(/, // random numbers shown as stats
      /3-win streak/, // the fixed form badge
      /Team (Alpha|Beta|Gamma)/, // placeholder clubs in the table
    ];
    const offenders = sources
      .filter(({ body }) => fabrications.some((re) => re.test(stripComments(body))))
      .map((s) => s.name);
    expect(offenders, 'a real feed or ESPN must supply these, not a literal').toEqual([]);
  });
});
