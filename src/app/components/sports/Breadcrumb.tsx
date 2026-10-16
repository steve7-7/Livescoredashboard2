import React from 'react';
import { Link, useLocation } from 'react-router';
import { ChevronRight, Home } from 'lucide-react';
import { useSportFilter } from '@/app/hooks/useSportFilter';

const TAB_LABELS: Record<string, string> = {
  '/': 'Dashboard',
  '/predictions': 'Predictions',
  '/predictions/match-details': 'Match Details',
  '/results': 'Results & Performance',
  '/sure-bets': 'Sports Picks & Analysis',
  '/leaderboard': 'Leaderboard',
  '/premium': 'Premium',
  '/matches': 'Match Center',
  '/streams': 'Live Streams',
  '/live-scores': 'Live Scores',
  '/football-live-scores': 'Football Live Scores',
  '/premier-league-live-scores': 'Premier League Live Scores',
  '/premier-league-table': 'Premier League Table',
  '/nba-scores': 'NBA Scores',
  '/wnba-scores': 'WNBA Scores',
  '/college-basketball-scores': 'College Basketball Scores',
  '/mlb-scores': 'MLB Scores',
  '/nhl-scores': 'NHL Scores',
  '/golf-scores': 'Golf Scores',
  '/mma-scores': 'MMA Scores',
  '/f1-scores': 'F1 Scores',
  '/tennis-scores': 'Tennis Scores',
  '/nfl-scores': 'NFL Scores',
  '/sports-news': 'Sports News',
  '/transfers': 'Transfers',
  '/settings': 'Settings',
  '/subscription': 'Premium Pass & Payments',
  '/webhook': 'Webhook Simulator',
  '/about': 'About',
  '/careers': 'Careers',
  '/press': 'Press',
  '/contact': 'Contact',
  '/advertise': 'Advertise',
  '/partners': 'Partners',
  '/help': 'Help Center',
  '/terms': 'Terms of Service',
  '/privacy': 'Privacy Policy',
  '/cookies': 'Cookie Policy',
  '/accessibility': 'Accessibility',
};

/** "premier-league-table" -> "Premier league table"; safe on odd input. */
function prettifySegment(segment: string): string {
  try {
    const decoded = decodeURIComponent(segment).replace(/[-_]+/g, ' ').trim();
    return decoded ? decoded.charAt(0).toUpperCase() + decoded.slice(1) : '';
  } catch {
    return '';
  }
}

const Breadcrumb: React.FC = () => {
  const location = useLocation();
  const { sport } = useSportFilter();
  const pathname = location.pathname;

  // The homepage hero is the top-level destination; avoid a redundant
  // "Home > Dashboard" row between its navigation and stadium image.
  if (pathname === '/' && (!sport || sport === 'all')) return null;

  const crumbs: { label: string; to?: string }[] = [{ label: 'Home', to: '/' }];

  if (pathname.startsWith('/match/')) {
    crumbs.push({ label: 'Match' });
  } else if (pathname.startsWith('/sport/')) {
    crumbs.push({ label: prettifySegment(pathname.slice('/sport/'.length)) || 'Sport' });
  } else if (pathname.startsWith('/team/')) {
    crumbs.push({ label: prettifySegment(pathname.slice('/team/'.length)) || 'Team' });
  } else if (pathname.startsWith('/sports-news/')) {
    crumbs.push({ label: 'Article' });
  } else {
    crumbs.push({ label: TAB_LABELS[pathname] ?? 'Not found' });
  }

  if (pathname === '/' && sport && sport !== 'all') {
    crumbs.push({ label: sport.charAt(0).toUpperCase() + sport.slice(1) });
  }

  return (
    <nav className="mx-auto max-w-7xl px-4 py-3 sm:px-6" aria-label="breadcrumb">
      <ol className="flex items-center gap-2 text-sm">
        {crumbs.map((crumb, index) => (
          <li key={index} className="flex items-center gap-2">
            {index === 0 ? (
              <Link
                to="/"
                className="flex items-center gap-1 text-white transition-colors hover:text-accent"
                aria-label="Go to dashboard"
              >
                <Home className="w-4 h-4" />
                <span>{crumb.label}</span>
              </Link>
            ) : (
              <>
                <ChevronRight className="w-4 h-4 text-white" />
                <span
                  className={
                    index === crumbs.length - 1
                      ? 'font-medium text-accent'
                      : 'text-white'
                  }
                >
                  {crumb.label}
                </span>
              </>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
};

export default Breadcrumb;
