import React, { useMemo } from 'react';
import { Link } from 'react-router';
import { LiveMatch, Sport } from '@/app/data/sportsData';

interface QuickLinksProps {
  matches: LiveMatch[];
}

/**
 * League shortcuts. Cards link to their sport's landing page, and the badge
 * under each name counts rows *in the current feed* whose ESPN board matches
 * — zero instead of a made-up number when the slate is quiet, with a
 * "match-day feed" note explaining why.
 */
const leagues: {
  name: string;
  href: string;
  sport: Sport;
  color: string;
  accent: string;
  /** ESPN board slugs feeding this card (LiveMatch.espnLeagueSlug). */
  slugs: string[];
}[] = [
  { name: 'NFL', href: '/nfl-scores', sport: 'football', color: '#013369', accent: '#D50A0A', slugs: ['football/nfl'] },
  { name: 'NBA', href: '/nba-scores', sport: 'basketball', color: '#1D428A', accent: '#C8102E', slugs: ['basketball/nba'] },
  { name: 'Premier League', href: '/premier-league-live-scores', sport: 'soccer', color: '#3D195B', accent: '#00FF87', slugs: ['soccer/eng.1'] },
  { name: 'MLB', href: '/mlb-scores', sport: 'baseball', color: '#002D72', accent: '#E4002B', slugs: ['baseball/mlb'] },
  { name: 'ATP Tour', href: '/tennis-scores', sport: 'tennis', color: '#00A651', accent: '#FFD700', slugs: ['tennis/atp'] },
  { name: 'NHL', href: '/nhl-scores', sport: 'hockey', color: '#041E42', accent: '#A6192E', slugs: ['hockey/nhl'] },
  { name: 'La Liga', href: '/football-live-scores', sport: 'soccer', color: '#FF4B44', accent: '#2A2A2A', slugs: ['soccer/esp.1'] },
  { name: 'Serie A', href: '/football-live-scores', sport: 'soccer', color: '#024494', accent: '#008FD5', slugs: ['soccer/ita.1'] },
  { name: 'Bundesliga', href: '/football-live-scores', sport: 'soccer', color: '#D20515', accent: '#FFFFFF', slugs: ['soccer/ger.1'] },
  { name: 'PGA Tour', href: '/golf-scores', sport: 'golf', color: '#00563F', accent: '#FFD100', slugs: ['golf/pga'] },
  { name: 'UFC', href: '/mma-scores', sport: 'mma', color: '#B22234', accent: '#FFFFFF', slugs: ['mma/ufc'] },
  { name: 'Formula 1', href: '/f1-scores', sport: 'motorsport', color: '#E10600', accent: '#1F40FF', slugs: ['racing/f1'] },
];

const QuickLinks: React.FC<QuickLinksProps> = ({ matches }) => {
  // One pass over the feed, per-card tally keyed by the first matching slug.
  const counts = useMemo(() => {
    const bySlug = new Map<string, number>();
    for (const m of matches) {
      if (m.espnLeagueSlug) bySlug.set(m.espnLeagueSlug, (bySlug.get(m.espnLeagueSlug) ?? 0) + 1);
    }
    return bySlug;
  }, [matches]);

  return (
    <section id="popular-leagues" aria-labelledby="popular-leagues-heading" className="py-6 sm:py-8">
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        <div className="mb-4">
          <h2 id="popular-leagues-heading" className="section-title text-lg text-foreground">Popular Leagues</h2>
          <p className="mt-1 text-xs text-text-tertiary">Shortcuts to scores by competition and sport.</p>
        </div>
        <p className="mb-2 text-xs text-text-tertiary lg:hidden">Swipe to explore more leagues.</p>
        <div
          role="region"
          aria-label="Popular league shortcuts"
          tabIndex={0}
          className="-mx-4 flex gap-3 overflow-x-auto overscroll-x-contain px-4 pb-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent sm:-mx-6 sm:px-6 lg:mx-0 lg:grid lg:grid-cols-6 lg:overflow-visible lg:px-0"
        >
          {leagues.map((league) => {
            const count = league.slugs.reduce((n, s) => n + (counts.get(s) ?? 0), 0);
            return (
              <Link
                key={league.name}
                to={league.href}
                className="group flex w-32 shrink-0 flex-col items-center gap-2 rounded-xl border border-white/5 bg-surface p-4 transition-all hover:border-white/20 hover:bg-surface-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent lg:w-auto lg:shrink"
              >
                <div
                  className="w-12 h-12 rounded-xl flex items-center justify-center text-white text-[10px] font-black shadow-lg group-hover:scale-110 transition-transform"
                  style={{ backgroundColor: league.color }}
                >
                  {league.name.length > 4 ? league.name.slice(0, 3) : league.name}
                </div>
                <span className="text-white text-xs font-medium text-center leading-tight">{league.name}</span>
                <span className="text-white text-[10px]">
                  {count > 0 ? `${count} on the board` : 'Match-day feed'}
                </span>
              </Link>
            );
          })}
        </div>
      </div>
    </section>
  );
};

export default QuickLinks;
