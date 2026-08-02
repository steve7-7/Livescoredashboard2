import React from 'react';
import { Radio, Target, Crown, Settings, Webhook, CreditCard, BarChart3, Zap, Trophy } from 'lucide-react';

export type MainTab = 'dashboard' | 'predictions' | 'results' | 'sure-bets' | 'premium' | 'settings' | 'subscription' | 'webhook' | 'leaderboard';

interface Tab {
  key: MainTab;
  label: string;
  icon: React.ReactNode;
}

const TABS: Tab[] = [
  { key: 'dashboard', label: 'Live Scores', icon: <Radio className="w-4 h-4" /> },
  { key: 'predictions', label: 'Predictions', icon: <Target className="w-4 h-4" /> },
  { key: 'results', label: 'Results', icon: <BarChart3 className="w-4 h-4" /> },
  { key: 'sure-bets', label: 'Sure Bets', icon: <Zap className="w-4 h-4" /> },
  { key: 'leaderboard', label: 'Leaderboard', icon: <Trophy className="w-4 h-4" /> },
  { key: 'premium', label: 'Premium', icon: <Crown className="w-4 h-4" /> },
  { key: 'subscription', label: 'Subscription', icon: <CreditCard className="w-4 h-4" /> },
  { key: 'settings', label: 'Settings', icon: <Settings className="w-4 h-4" /> },
  { key: 'webhook', label: 'Webhook', icon: <Webhook className="w-4 h-4" /> },
];

interface TabNavigationProps {
  activeTab: MainTab;
  onChange: (tab: MainTab) => void;
}

const TabNavigation: React.FC<TabNavigationProps> = ({ activeTab, onChange }) => {
  return (
    <div className="mx-auto max-w-7xl px-4 pb-6 sm:px-6">
      <nav
        role="tablist"
        aria-label="Main sections"
        className="flex gap-1 self-stretch overflow-x-auto rounded-xl border border-border bg-surface p-1.5"
      >
        {TABS.map((tab) => (
          <button
            key={tab.key}
            role="tab"
            aria-selected={activeTab === tab.key}
            onClick={() => onChange(tab.key)}
            className={`flex items-center gap-2 whitespace-nowrap rounded-lg px-4 py-2 text-sm font-semibold transition-all focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
              activeTab === tab.key
                ? 'bg-accent text-background'
                : 'text-text-secondary hover:bg-surface-raised hover:text-foreground'
            }`}
          >
            {tab.icon}
            {tab.label}
          </button>
        ))}
      </nav>
    </div>
  );
};

export default TabNavigation;
