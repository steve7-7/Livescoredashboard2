// Route → the league whose mark that page is about.
//
// Derived from POPULAR_LEAGUES rather than written out again: those are the
// same files the dashboard's league rail renders, so a page's social card can
// never show a different crest from the one a visitor sees on the site. Adding
// a league to that rail is enough for its page to pick up its icon.
//
// The rule is deliberately conservative — a page gets a mark only when exactly
// ONE league claims it. `/football-live-scores` is the href of La Liga, Serie A
// and Bundesliga at once, so it has no single mark and keeps the site card.
// Guessing one of the three would put the wrong competition on the page.
//
// `image` is whatever POPULAR_LEAGUES holds: absolute for the ESPN CDN logos,
// site-relative for the one logo served from `public/`. Callers make it
// absolute with `absoluteImageUrl`, because og:image must be absolute.

import { POPULAR_LEAGUES } from './popularLeagues';

export interface LeagueMark {
  /** The competition, e.g. `NFL` or `Premier League`. */
  name: string;
  /** Mark image, as stored in the league registry — may be site-relative. */
  image: string;
}

/** A second page about the same competition, mapped to that competition. */
const SAME_COMPETITION_PATHS: Record<string, string> = {
  // The table page and the scores page are the same league.
  '/premier-league-table': '/premier-league-live-scores',
};

function buildMarks(): Record<string, LeagueMark> {
  const claimed = new Map<string, LeagueMark[]>();

  for (const league of POPULAR_LEAGUES) {
    const mark: LeagueMark = { name: league.name, image: league.logo };
    const existing = claimed.get(league.href);
    if (existing) existing.push(mark);
    else claimed.set(league.href, [mark]);
  }

  const marks: Record<string, LeagueMark> = {};
  for (const [href, leagues] of claimed) {
    if (leagues.length === 1) marks[href] = leagues[0];
  }

  for (const [path, scoresPath] of Object.entries(SAME_COMPETITION_PATHS)) {
    const mark = marks[scoresPath];
    if (mark) marks[path] = mark;
  }

  return marks;
}

export const LEAGUE_MARKS_BY_PATH: Readonly<Record<string, LeagueMark>> = buildMarks();

/** The mark for a route, or null when the page is not about one league. */
export function leagueMarkForPath(pathname: string): LeagueMark | null {
  const path = pathname.replace(/\/+$/, '') || '/';
  return LEAGUE_MARKS_BY_PATH[path] ?? null;
}
