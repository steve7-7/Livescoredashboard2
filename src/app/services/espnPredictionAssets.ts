// Attach ESPN artwork to prediction cards: club crests for both teams plus
// the league crest and country flag. Predictions are grouped by their
// guessed league so each league's directory is fetched once (and cached),
// then names resolve against the combined index. Anything unmapped keeps
// its existing placeholder artwork — enrichment only ever ADDS urls.

import { fetchLeagueMeta, guessLeagueRef, type EspnLeagueRef } from './espnLeagueMeta';
import { buildTeamIndex, fetchLeagueTeams, lookupTeam } from './espnTeams';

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
        patches.set(i, {
          homeLogo: home?.logo || pred.homeLogo,
          awayLogo: away?.logo || pred.awayLogo,
          leagueLogo: meta?.leagueLogoUrl,
          leagueFlag: meta?.flagUrl,
        });
      }
    }),
  );

  return preds.map((pred, i) => {
    const patch = patches.get(i);
    if (!patch) return { ...pred, homeLogo: pred.homeLogo, awayLogo: pred.awayLogo };
    return { ...pred, ...patch };
  });
}
