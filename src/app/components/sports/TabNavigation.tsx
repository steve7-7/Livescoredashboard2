import React from 'react';
import { Radio, Target, Crown, Settings, Webhook } from 'lucide-react';

export type MainTab = 'dashboard' | 'predictions' | 'leaderboard' | 'premium' | 'settings' | 'webhook';

interface Tab {
  key: MainTab;
  label: string;
  icon: React.ReactNode;
}

const TABS: Tab[] = [
  { key: 'dashboard', label: 'Live Scores', icon: <Radio className="w-4 h-4" /> },
  { key: 'predictions', label: 'Predictions', icon: <Target className="w-4 h-4" /> },
  { key: 'premium', label: 'Premium', icon: <Crown className="w-4 h-4" /> },
  { key: 'settings', label: 'Settings', icon: <Settings className="w-4 h-4" /> },
  { key: 'webhook', label: 'Webhook', icon: <Webhook className="w-4 h-4" /> },
];

interface TabNavigationProps {
  activeTab: MainTab;
  onChange: (tab: MainTab) => void;
}

const TabNavigation: React.FC<TabNavigationProps> = ({ activeTab, onChange }) => {
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-4">
      <div className="flex gap-1 p-1 bg-white/5 border border-white/10 rounded-xl w-fit overflow-x-auto">
        {TABS.map((tab) => (
          <button
            key={tab.key}
            onClick={() => onChange(tab.key)}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all whitespace-nowrap ${
              activeTab === tab.key
                ? 'bg-[#00d4ff] text-[#0d1117]'
                : 'text-gray-400 hover:text-white hover:bg-white/5'
            }`}
          >
            {tab.icon}
            {tab.label}
          </button>
        ))}
      </div>
    </div>
  );
};

export default TabNavigation;
