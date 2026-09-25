import { useEffect } from 'react';
import { standings } from '@/app/data/sportsData';
import { useScoreSimulator } from '@/app/components/sports/ScoreSimulator';
import { useSportFilter } from '@/app/hooks/useSportFilter';
import LiveScores from '@/app/components/sports/LiveScores';
import QuickLinks from '@/app/components/sports/QuickLinks';
import UpcomingFixtures from '@/app/components/sports/UpcomingFixtures';
import Standings from '@/app/components/sports/Standings';
import { useAlerts } from '@/app/context/AlertsContext';
import { useMatchModal } from '@/app/components/sports/AppLayout';

/**
 * Match Center (/matches) — the all-in-one browse view: popular league
 * shortcuts, live scores with status filters, upcoming fixtures and standings.
 *
 * Fixtures were the missing third: `seoMeta` for this route has always promised
 * "live scores, upcoming fixtures, finished matches, statistics and league
 * standings", but the page rendered only the first and last. `UpcomingFixtures`
 * completes the pair the copy advertises and revives `useUpcomingMatches()`.
 *
 * These are the same `sports/` sections the dashboard composes, deliberately.
 * This page previously used a parallel set of "classic" components under
 * `src/app/components/` that had been missed by the design-token sweep and had
 * drifted from the rest of the app. Composing the maintained sections instead
 * removed, in one change:
 *
 *   - two stacked hero banners (the classic hero *and* the classic LiveScores'
 *     own full-bleed gradient banner rendered back to back);
 *   - triple-nested width/padding containers, which made this page narrower than
 *     every other route and double-applied `px-4`/`py-*`;
 *   - ~90 hardcoded `slate-*`/`emerald-*`/`cyan-*` colours (0 design tokens);
 *   - a bogus `cricket` sport tab — cricket existed in neither the `Sport` type
 *     nor the header nav — while `soccer`, `baseball` and `tennis` were missing;
 *   - a missing `<h1>` (the section provides one, so the page now has a heading).
 *
 * Each section below is self-contained: it renders its own `max-w-7xl` container
 * and vertical padding, which is why nothing here is wrapped in another one.
 * The page header carries its own container for the same reason.
 */
export function MatchCenter() {
  const { matches, source, error } = useScoreSimulator();
  const { sport, searchQuery } = useSportFilter();
  const { onMatchClick: openMatch } = useMatchModal();
  const onMatchClick = (match: import("../data/sportsData").LiveMatch) => openMatch(match, { demo: source === "fallback-demo" });
  const { setFeed } = useAlerts();

  // Feed the app-wide alert engine so followed-team alerts fire even when a
  // visitor lands directly on /matches instead of the dashboard.
  useEffect(() => {
    if (source !== 'loading' && source !== 'fallback-demo' && source !== 'cache') {
      setFeed(matches);
    }
  }, [matches, source, setFeed]);

  return (
    <>
      <header className="mx-auto max-w-7xl px-4 pt-8 sm:px-6">
        <p className="section-title text-xs text-accent">Every competition, one place</p>
        <h1 className="mt-2 text-4xl font-semibold uppercase tracking-wide text-foreground sm:text-5xl">
          Match Center
        </h1>
        <p className="mt-3 max-w-3xl text-base leading-7 text-text-secondary">
          Explore popular leagues, live scores, upcoming fixtures and standings across the sports we cover.
        </p>
      </header>

      <QuickLinks matches={matches} />

      <LiveScores
        matches={matches}
        activeSport={sport}
        searchQuery={searchQuery}
        onMatchClick={onMatchClick}
        source={source}
        sourceError={error}
      />

      <UpcomingFixtures activeSport={sport} searchQuery={searchQuery} />

      <Standings standings={standings} />
    </>
  );
}

export default MatchCenter;
