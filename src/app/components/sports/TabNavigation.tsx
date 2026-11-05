import React from 'react';
import { NavLink, useLocation } from 'react-router';
import { Radio, Target, Crown, Settings, BarChart3, Zap, Trophy, Tv, Newspaper, Film, ArrowRightLeft, FileText, RadioTower, LayoutDashboard } from 'lucide-react';

interface Tab {
  path: string;
  label: string;
  icon: React.ReactNode;
  end?: boolean;
}

const TABS: Tab[] = [
  { path: '/', label: 'Live Scores', icon: <Radio className="w-4 h-4" />, end: true },
  { path: '/matches', label: 'Match Center', icon: <Target className="w-4 h-4" /> },
  // The two sport centres imported from `src/nba-nfl`. They sit beside Match
  // Center because they answer the same question for one sport — a directory
  // plus a filtered board — and both are `noindex` while they publish
  // demonstration scorelines (see seoMeta.ts), so this tab is a way in, not a
  // crawl surface. `end` is set: `/basketball-center` must not leave this tab
  // lit on any other route.
  { path: '/basketball-center', label: 'Basketball Center', icon: <LayoutDashboard className="w-4 h-4" />, end: true },
  { path: '/nfl-center', label: 'NFL Center', icon: <LayoutDashboard className="w-4 h-4" />, end: true },
  { path: '/streams', label: 'Live Streams', icon: <Tv className="w-4 h-4" /> },
  { path: '/broadcasts', label: 'Broadcasts', icon: <RadioTower className="w-4 h-4" /> },
  { path: '/highlights', label: 'Highlights', icon: <Film className="w-4 h-4" /> },
  { path: '/previews', label: 'Previews', icon: <FileText className="w-4 h-4" /> },
  { path: '/predictions', label: 'Predictions', icon: <Target className="w-4 h-4" /> },
  { path: '/results', label: 'Results', icon: <BarChart3 className="w-4 h-4" /> },
  { path: '/sports-news', label: 'Sports News', icon: <Newspaper className="w-4 h-4" /> },
  { path: '/transfers', label: 'Transfers', icon: <ArrowRightLeft className="w-4 h-4" /> },
  { path: '/sure-bets', label: 'Sure Bets', icon: <Zap className="w-4 h-4" /> },
  { path: '/leaderboard', label: 'Leaderboard', icon: <Trophy className="w-4 h-4" /> },
  { path: '/premium', label: 'Premium', icon: <Crown className="w-4 h-4" /> },
  { path: '/settings', label: 'Settings', icon: <Settings className="w-4 h-4" /> },
];

const TabLink: React.FC<Tab> = ({ path, label, icon, end }) => {
  const location = useLocation();
  const isActive = end ? location.pathname === path : location.pathname.startsWith(path);

  return (
    <NavLink
      to={path}
      end={end}
      role="tab"
      aria-selected={isActive}
      className={`flex min-h-11 items-center gap-2 whitespace-nowrap rounded-lg px-4 py-2 text-sm font-semibold transition-all focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
        isActive ? 'bg-accent text-background' : 'text-text-secondary hover:bg-surface-raised hover:text-foreground'
      }`}
    >
      {icon}
      {label}
    </NavLink>
  );
};

const TabNavigation: React.FC = () => {
  const location = useLocation();
  // Arrow-key navigation between tabs (WAI-ARIA tabs pattern)
  const onKeyDown = (e: React.KeyboardEvent, index: number) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    const max = TABS.length - 1;
    let next = index;
    if (e.key === 'ArrowRight') next = index === max ? 0 : index + 1;
    else if (e.key === 'ArrowLeft') next = index === 0 ? max : index - 1;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = max;
    document.querySelector<HTMLAnchorElement>(`a[href="${TABS[next].path}"]`)?.focus();
  };

  return (
    <div className={`mx-auto max-w-7xl px-4 sm:px-6 ${location.pathname === '/' ? 'pb-3 pt-3' : 'pb-6'}`}>
      <nav role="tablist" aria-label="Main sections" className="flex gap-1 self-stretch overflow-x-auto rounded-xl border border-border bg-surface p-1.5">
        {TABS.map((tab, index) => (
          <span key={tab.path} onKeyDown={(e) => onKeyDown(e, index)}>
            <TabLink {...tab} />
          </span>
        ))}
      </nav>
    </div>
  );
};

export default TabNavigation;
