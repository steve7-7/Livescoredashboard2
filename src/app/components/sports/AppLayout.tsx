import React, { useState } from 'react';
import { LiveMatch, standings, Sport } from '@/app/data/sportsData';
import { AuthProvider } from '@/app/context/AuthContext';
import Header from './Header';
import Breadcrumb from './Breadcrumb';
import TabNavigation from './TabNavigation';
import HeroSection, { LiveMatchTicker } from './HeroSection';
import StatsBar from './StatsBar';
import QuickLinks from './QuickLinks';
import LiveScores from './LiveScores';
import FeaturedMatch from './FeaturedMatch';
import UpcomingMatches from './UpcomingMatches';
import TopScorers from './TopScorers';
import Standings from './Standings';
import NewsFeed from './NewsFeed';
import Footer from './Footer';
import BackToTop from './BackToTop';
import { useScoreSimulator } from './ScoreSimulator';
import { Wifi, WifiOff, Loader2, Database, Radio } from 'lucide-react';
import { PredictionsList } from '@/app/pages/PredictionsList';
import { PremiumUpgrade } from '@/app/pages/PremiumUpgrade';
import { LeaderboardPage } from '@/app/components/LeaderboardPage';
import { Settings } from '@/app/pages/Settings';
import { WebhookSimulator } from '@/app/pages/WebhookSimulator';
import { SubscriptionManagement } from '@/app/pages/SubscriptionManagement';
import { SlideResults } from '../SlideResults';
import { RecentResultsSlider } from '../RecentResultsSlider';
import { SureBets } from './SureBets';
import { MainTab } from './TabNavigation';

const AppLayout: React.FC = () => {
  const [activeSport, setActiveSport] = useState<Sport>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedMatch, setSelectedMatch] = useState<LiveMatch | null>(null);
  const [activeTab, setActiveTab] = useState<MainTab>('dashboard');

  const { matches: simulatedMatches, source, loading, error } = useScoreSimulator();

  return (
    <AuthProvider>
      <div className="min-h-screen bg-[#0d1117] text-white">
        <Header
          activeSport={activeSport}
          onSportChange={setActiveSport}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
        />

        {/* Breadcrumb Navigation */}
        <Breadcrumb activeTab={activeTab} activeSport={activeSport} />

        {/* Main tab nav */}
        <TabNavigation activeTab={activeTab} onChange={setActiveTab} />

        {activeTab === 'dashboard' && (
          <>
            {/* Data source indicator */}
            <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-3">
              <div className="flex items-center gap-2 text-xs">
                {loading ? (
                  <span className="flex items-center gap-1.5 px-2.5 py-1 bg-yellow-500/10 border border-yellow-500/20 rounded-full text-yellow-400">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    Fetching live data...
                  </span>
                ) : source === 'supabase-edge' ? (
                  <span className="flex items-center gap-1.5 px-2.5 py-1 bg-purple-500/10 border border-purple-500/20 rounded-full text-purple-400">
                    <Database className="w-3 h-3" />
                    Supabase Edge Function
                  </span>
                ) : source === 'api-live' ? (
                  <span className="flex items-center gap-1.5 px-2.5 py-1 bg-green-500/10 border border-green-500/20 rounded-full text-green-400">
                    <Wifi className="w-3 h-3" />
                    Live API Data ({simulatedMatches.length} matches)
                  </span>
                ) : source === 'fallback-demo' ? (
                  <span className="flex items-center gap-1.5 px-2.5 py-1 bg-[#00d4ff]/10 border border-[#00d4ff]/20 rounded-full text-[#00d4ff]">
                    <Radio className="w-3 h-3" />
                    Demo Data ({simulatedMatches.length} matches) {error && `- ${error.split(' - ')[0]}`}
                  </span>
                ) : (
                  <span className="flex items-center gap-1.5 px-2.5 py-1 bg-blue-500/10 border border-blue-500/20 rounded-full text-blue-400">
                    <Database className="w-3 h-3" />
                    {source}
                  </span>
                )}
                {error && error.toLowerCase().includes('error') && (
                  <span className="flex items-center gap-1.5 px-2.5 py-1 bg-amber-500/10 border border-amber-500/20 rounded-full text-amber-400 ml-2">
                    <WifiOff className="w-3 h-3" />
                    {error.split(':')[0]}
                  </span>
                )}
                <span className="ml-auto" style={{ color: 'rgb(17, 16, 16)' }}>Auto-refreshes every 30s</span>
              </div>
            </div>

            <RecentResultsSlider />
            <LiveMatchTicker matches={simulatedMatches} onMatchClick={setSelectedMatch} />

            <HeroSection featuredMatches={simulatedMatches} onMatchClick={setSelectedMatch} />
            <StatsBar />
            <QuickLinks onSportChange={setActiveSport} />
            <LiveScores matches={simulatedMatches} activeSport={activeSport} searchQuery={searchQuery} onMatchClick={setSelectedMatch} />
            <UpcomingMatches activeSport={activeSport} />
            <TopScorers />
            <Standings standings={standings} />
            <NewsFeed />
          </>
        )}

        {activeTab === 'predictions' && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
            <PredictionsList setActiveTab={setActiveTab} />
          </div>
        )}

        {activeTab === 'results' && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
            <SlideResults setActiveTab={setActiveTab} />
          </div>
        )}

        {activeTab === 'sure-bets' && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
            <SureBets />
          </div>
        )}

        {activeTab === 'leaderboard' && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
            <LeaderboardPage />
          </div>
        )}

        {activeTab === 'premium' && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
            <PremiumUpgrade setActiveTab={setActiveTab} />
          </div>
        )}

        {activeTab === 'settings' && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
            <Settings />
          </div>
        )}

        {activeTab === 'subscription' && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
            <SubscriptionManagement setActiveTab={setActiveTab} />
          </div>
        )}

        {activeTab === 'webhook' && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
            <WebhookSimulator />
          </div>
        )}

        <Footer />
        <BackToTop />

        <FeaturedMatch match={selectedMatch} onClose={() => setSelectedMatch(null)} />
      </div>
    </AuthProvider>
  );
};

export default AppLayout;
