// The two sport-centre pages that arrived as `src/nba-nfl/*.jsx`.
//
// They keep their own markup, their own `.sh-*` classes, their own copy and
// their own demonstration rows. This file only does the four things a route
// needs and the pages cannot do for themselves:
//
//   1. imports their stylesheet so the CSS ships in this route's own chunk
//      instead of the application entry;
//   2. wraps them in `.sh-root`, the element their theme is scoped to — see
//      the note at the top of `src/nba-nfl/styles.css`;
//   3. supplies the page title, which the layout would otherwise fill with the
//      homepage's;
//   4. keeps them out of the index. Both pages publish demonstration
//      scorelines, and their own footnotes say so — a demo table is not
//      something to hand Google as a live result.
//
// Nothing about the design is decided here. If the pages change, this file
// does not.

import { useEffect, useState, type ComponentType } from 'react';
import BasketballPage from '../../nba-nfl/BasketballPage';
import NFLPage from '../../nba-nfl/NFLPage';
import '../../nba-nfl/styles.css';

import { SportCenterNews } from '@/app/components/sports/SportCenterNews';
import { rememberPlayers } from '../../nba-nfl/utils/entities';
import { useSportCenterData } from '@/app/hooks/useSportCenterData';
import type { CentreData } from './sportCenterData';

type Sport = 'basketball' | 'nfl';

interface Props {
  sport: Sport;
}

/**
 * Per-page head.
 *
 * `AppLayout` writes the meta for the route, and runs *after* a child's
 * effects, so a page cannot simply overwrite the title on mount. `setPageMeta`
 * is keyed by route, so the routes are registered in `seoMeta.ts` and in the
 * layout's `PATH_META` instead — this table exists only so the two files agree
 * on one pair of names.
 */
export const SPORT_CENTER_PAGES: Record<
  Sport,
  { path: string; metaKey: 'basketballCenter' | 'nflCenter'; Page: ComponentType<CentreData & { source?: string; onSelectDay?: (day: string) => void }> }
> = {
  basketball: { path: '/basketball-center', metaKey: 'basketballCenter', Page: BasketballPage as ComponentType<CentreData & { source?: string; onSelectDay?: (day: string) => void }> },
  nfl: { path: '/nfl-center', metaKey: 'nflCenter', Page: NFLPage as ComponentType<CentreData & { source?: string; onSelectDay?: (day: string) => void }> },
};

export function SportCenterPage({ sport }: Props) {
  const { Page, metaKey } = SPORT_CENTER_PAGES[sport];
  const [selectedDay, setSelectedDay] = useState<string>();
  const feed = useSportCenterData(sport, selectedDay);
  useEffect(() => {
    if (feed.props?.leaders) rememberPlayers(sport === "nfl" ? "football" : "basketball", feed.props.leaders);
  }, [sport, feed.props?.leaders]);

  // The head is owned by `seoMeta`/`PATH_META`; this only marks the document
  // for anything reading the DOM, and keeps the route's own name on the body
  // class so page-scoped CSS has a hook that is not a `.sh-*` class.
  useEffect(() => {
    document.documentElement.dataset.sportCenter = metaKey;
    return () => {
      delete document.documentElement.dataset.sportCenter;
    };
  }, [metaKey]);

  return (
    <div className="sh-root">
      <a className="sh-tab" href={sport === "nfl" ? "/nfl" : "/basketball"}>Open full hub · dates, standings & player profiles →</a>
      {feed.warning && <p role="status" className="mx-auto max-w-7xl px-4 py-2 text-sm text-muted-foreground">{feed.warning}</p>}
      <Page key={sport} {...(feed.props ?? {})} source={feed.source} onSelectDay={setSelectedDay} />
      <div className="sh-page"><SportCenterNews key={sport} sport={sport}/></div>
    </div>
  );
}

export default SportCenterPage;
