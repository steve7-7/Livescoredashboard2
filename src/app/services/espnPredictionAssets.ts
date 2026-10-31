// Attach artwork to prediction cards: club crests for both teams, the league
// crest, and the country flag. The flag comes from flagcdn.com via the static
// league → country table (no extra network round-trip); leagues the table
// does not cover fall back to the flag ESPN's league meta carries.
// Predictions are grouped by their guessed league so each league's directory
// is fetched once (and cached), then names resolve against the combined index.
// Enrichment only ever ADDS urls: a club ESPN cannot resolve keeps whatever it
// already had. What it will not do is *downgrade* — a crest remembered from an
// earlier pass, or one the static registry knows, outranks the provider's
// ui-avatars placeholder, so an ESPN outage cannot repaint the board with
// initials.

import { fetchLeagueMeta, guessLeagueRef, type EspnLeagueRef } from './espnLeagueMeta';
import { buildTeamIndex, fetchLeagueTeams, lookupTeam } from './espnTeams';
import { bestCrestFor } from './teamCrest';
import { flagUrl, getLeagueMeta } from './leagueMeta';

export interface Predictable {
  homeTeam: string;
  awayTeam: string;
  league: string;
  homeLogo: string;
  awayLogo: string;
}

export interface PredictionAssets {
  homeLogo: string;
  awayLogo: string;
  leagueLogo?: string;
  leagueFlag?: string;
}

/**
 * flagcdn.com flag for the league's country (prediction cards). Pure static
 * lookup — no network. Returns undefined when the league is not in the table,
 * in which case callers fall back to the ESPN-provided flag.
 */
export function flagcdnFlagForLeague(league: string): string | undefined {
  const code = getLeagueMeta(league).flagCodes[0];
  return code ? flagUrl(code, 20) : undefined;
}

export async function attachPredictionAssets<T extends Predictable>(preds: T[]): Promise<Array<T & PredictionAssets>> {
  const groups = new Map<string, { ref: EspnLeagueRef; items: { pred: T; index: number }[] }>();
  preds.forEach((pred, index) => {
    const ref = guessLeagueRef(pred.league);
    if (!ref) return;
    const key = `${ref.sportPath}/${ref.slug}`;
    const group = groups.get(key);
    if (group) group.items.push({ pred, index });
    else groups.set(key, { ref, items: [{ pred, index }] });
  });

  const patches = new Map<number, PredictionAssets>();
  await Promise.all(
    [...groups.values()].map(async ({ ref, items }) => {
      const [teams, meta] = await Promise.all([
        fetchLeagueTeams(ref.sportPath, ref.slug),
        fetchLeagueMeta(ref),
      ]);
      const index = buildTeamIndex(teams);
      for (const { pred, index: i } of items) {
        const home = lookupTeam(index, pred.homeTeam);
        const away = lookupTeam(index, pred.awayTeam);
        // `bestCrestFor` falls back to a crest remembered from an earlier pass
        // (or the static registry) before the provider's initials placeholder,
        // so an ESPN outage keeps the artwork already on screen instead of
        // repainting every card with ui-avatars initials.
        patches.set(i, {
          homeLogo: bestCrestFor(pred.homeTeam, home?.logo, pred.homeLogo) as string,
          awayLogo: bestCrestFor(pred.awayTeam, away?.logo, pred.awayLogo) as string,
          leagueLogo: meta?.leagueLogoUrl,
          // flagcdn first (static, always consistent look); ESPN's own flag is
          // the fallback for leagues the country table does not cover.
          leagueFlag: flagcdnFlagForLeague(pred.league) ?? meta?.flagUrl,
        });
      }
    }),
  );

  return preds.map((pred, i) => {
    const patch = patches.get(i);
    if (!patch) {
      // League not in the ESPN directory: no crests, but the flagcdn table is
      // independent of it — still badge the country when the name is known.
      return {
        ...pred,
        homeLogo: bestCrestFor(pred.homeTeam, pred.homeLogo) as string,
        awayLogo: bestCrestFor(pred.awayTeam, pred.awayLogo) as string,
        leagueFlag: flagcdnFlagForLeague(pred.league),
      };
    }
    return { ...pred, ...patch };
  });
}
