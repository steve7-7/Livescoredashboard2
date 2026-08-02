import React from 'react';
import { NavLink, useLocation } from 'react-router';
import { Radio, Target, Crown, Settings, Webhook, CreditCard, BarChart3, Zap, Trophy } from 'lucide-react';

interface Tab {
  path: string;
  label: string;
  icon: React.ReactNode;
  end?: boolean;
}

const TABS: Tab[] = [
  { path: '/', label: 'Live Scores', icon: <Radio className="w-4 h-4" />, end: true },
  { path: '/predictions', label: 'Predictions', icon: <Target className="w-4 h-4" /> },
  { path: '/results', label: 'Results', icon: <BarChart3 className="w-4 h-4" /> },
  { path: '/sure-bets', label: 'Sure Bets', icon: <Zap className="w-4 h-4" /> },
  { path: '/leaderboard', label: 'Leaderboard', icon: <Trophy className="w-4 h-4" /> },
  { path: '/premium', label: 'Premium', icon: <Crown className="w-4 h-4" /> },
  { path: '/subscription', label: 'Subscription', icon: <CreditCard className="w-4 h-4" /> },
  { path: '/settings', label: 'Settings', icon: <Settings className="w-4 h-4" /> },
  { path: '/webhook', label: 'Webhook', icon: <Webhook className="w-4 h-4" /> },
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
      className={`flex items-center gap-2 whitespace-nowrap rounded-lg px-4 py-2 text-sm font-semibold transition-all focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
        isActive ? 'bg-accent text-background' : 'text-text-secondary hover:bg-surface-raised hover:text-foreground'
      }`}
    >
      {icon}
      {label}
    </NavLink>
  );
};

const TabNavigation: React.FC = () => {
  return (
    <div className="mx-auto max-w-7xl px-4 pb-6 sm:px-6">
      <nav role="tablist" aria-label="Main sections" className="flex gap-1 self-stretch overflow-x-auto rounded-xl border border-border bg-surface p-1.5">
        {TABS.map((tab) => (
          <TabLink key={tab.path} {...tab} />
        ))}
      </nav>
    </div>
  );
};

export default TabNavigation;
