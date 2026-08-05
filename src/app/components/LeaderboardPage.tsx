import { useState } from 'react';
import { useLeaderboard, LeaderboardEntry } from '../hooks/useLeaderboard';
import { useAuth } from '../context/AuthContext';
import { PredictorProfile } from './PredictorProfile';
import { Card, CardContent } from './ui/card';
import { Loader2, TrendingUp, Flame, Trophy, Users } from 'lucide-react';

/** Medal emoji for the podium ranks (shared by LeaderboardPage and PodiumCard). */
const getMedalIcon = (rank: number) => {
  if (rank === 1) return '🥇';
  if (rank === 2) return '🥈';
  if (rank === 3) return '🥉';
  return null;
};

export function LeaderboardPage() {
  const [timeRange, setTimeRange] = useState<'week' | 'month' | 'allTime'>('week');
  const [selectedPredictor, setSelectedPredictor] = useState<LeaderboardEntry | null>(null);
  const { user } = useAuth();

  // Pass the filter directly so changing the time range refetches the data.
  const { leaderboard, loading, error } = useLeaderboard({ timeRange });

  // Predictor profile view (click any predictor to open it; data already loaded).
  if (selectedPredictor) {
    return (
      <PredictorProfile
        predictor={selectedPredictor}
        onBack={() => setSelectedPredictor(null)}
        isPremiumUser={user?.plan === 'premium'}
      />
    );
  }

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-20">
        <Loader2 className="w-12 h-12 text-[#00d4ff] animate-spin mb-4" />
        <p className="text-slate-400">Loading leaderboard...</p>
      </div>
    );
  }

  const topThree = leaderboard.slice(0, 3);
  const others = leaderboard.slice(3);

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="bg-gradient-to-r from-[#00d4ff]/20 via-[#0066ff]/20 to-purple-500/20 border border-[#00d4ff]/20 rounded-2xl p-8">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-3">
            <Trophy className="w-8 h-8 text-[#00d4ff]" />
            <h1 className="text-4xl font-black text-white">Accuracy Leaderboard</h1>
          </div>
          <div className="text-right">
            <p className="text-sm text-gray-400">Total Predictors</p>
            <p className="text-3xl font-black text-[#00d4ff]">{leaderboard.length}</p>
          </div>
        </div>
        <p className="text-gray-300">Top predictions ranked by accuracy and consistency</p>
      </div>

      {/* Time Range Selector */}
      <div className="flex gap-2">
        <button
          onClick={() => setTimeRange('week')}
          className={`px-4 py-2 rounded-lg font-semibold transition-all ${
            timeRange === 'week'
              ? 'bg-[#00d4ff] text-black'
              : 'bg-white/5 text-gray-300 hover:bg-white/10'
          }`}
        >
          This Week
        </button>
        <button
          onClick={() => setTimeRange('month')}
          className={`px-4 py-2 rounded-lg font-semibold transition-all ${
            timeRange === 'month'
              ? 'bg-[#00d4ff] text-black'
              : 'bg-white/5 text-gray-300 hover:bg-white/10'
          }`}
        >
          This Month
        </button>
        <button
          onClick={() => setTimeRange('allTime')}
          className={`px-4 py-2 rounded-lg font-semibold transition-all ${
            timeRange === 'allTime'
              ? 'bg-[#00d4ff] text-black'
              : 'bg-white/5 text-gray-300 hover:bg-white/10'
          }`}
        >
          All Time
        </button>
      </div>

      {error && (
        <div className="bg-red-500/10 border border-red-500/20 rounded-lg p-4">
          <p className="text-red-400">{error}</p>
        </div>
      )}

      {/* Top 3 Podium */}
      {topThree.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {topThree.map((entry) => (
            <PodiumCard key={entry.predictorId} entry={entry} onSelect={setSelectedPredictor} />
          ))}
        </div>
      )}

      {/* Other Rankings */}
      {others.length > 0 && (
        <div className="space-y-2">
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <Users className="w-5 h-5 text-gray-400" />
            Rest of Rankings
          </h2>
          <Card className="bg-[#161b22] border border-white/5">
            <CardContent className="p-0">
              {others.map((entry, idx) => (
                <LeaderboardRow
                  key={entry.predictorId}
                  entry={entry}
                  isLast={idx === others.length - 1}
                  onSelect={setSelectedPredictor}
                />
              ))}
            </CardContent>
          </Card>
        </div>
      )}

      {leaderboard.length === 0 && !loading && (
        <div className="text-center py-12">
          <p className="text-gray-400">No leaderboard data available</p>
        </div>
      )}
    </div>
  );
}

interface PodiumCardProps {
  entry: LeaderboardEntry;
  onSelect?: (entry: LeaderboardEntry) => void;
}

function PodiumCard({ entry, onSelect }: PodiumCardProps) {
  const bgColor =
    entry.rank === 1
      ? 'bg-gradient-to-br from-yellow-500/20 to-orange-500/20 border-yellow-500/30'
      : entry.rank === 2
      ? 'bg-gradient-to-br from-gray-400/20 to-gray-500/20 border-gray-400/30'
      : 'bg-gradient-to-br from-orange-600/20 to-orange-700/20 border-orange-600/30';

  return (
    <Card
      className={`${bgColor} border-2 relative overflow-hidden cursor-pointer transition-transform hover:scale-[1.02]`}
      onClick={() => onSelect?.(entry)}
    >
      <CardContent className="p-6">
        <div className="relative z-10">
          {/* Rank Badge */}
          <div className="absolute top-4 right-4 text-3xl">{getMedalIcon(entry.rank)}</div>

          {/* Avatar */}
          <div className="flex justify-center mb-4">
            <img
              src={entry.predictorAvatar}
              alt={entry.predictorName}
              className="w-16 h-16 rounded-full border-2 border-white/20"
            />
          </div>

          {/* Name */}
          <h3 className="text-lg font-bold text-white text-center mb-2">{entry.predictorName}</h3>

          {/* Stats */}
          <div className="space-y-2 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-gray-400">Accuracy</span>
              <span className="font-bold text-lg text-[#00d4ff]">{entry.accuracy.toFixed(1)}%</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-gray-400">Predictions</span>
              <span className="font-semibold text-white">{entry.totalPredictions}</span>
            </div>
            {entry.streak > 0 && (
              <div className="flex items-center justify-between bg-yellow-500/10 rounded px-2 py-1 border border-yellow-500/20">
                <span className="text-yellow-400 flex items-center gap-1">
                  <Flame className="w-4 h-4" /> Streak
                </span>
                <span className="font-bold text-yellow-400">{entry.streak}</span>
              </div>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

interface LeaderboardRowProps {
  entry: LeaderboardEntry;
  isLast: boolean;
  onSelect?: (entry: LeaderboardEntry) => void;
}

function LeaderboardRow({ entry, isLast, onSelect }: LeaderboardRowProps) {
  return (
    <div
      onClick={() => onSelect?.(entry)}
      className={`flex items-center justify-between p-4 hover:bg-white/5 transition-colors cursor-pointer ${
        !isLast ? 'border-b border-white/5' : ''
      }`}
    >
      <div className="flex items-center gap-4 flex-1">
        {/* Rank */}
        <div className="w-10 text-center">
          <span className="text-lg font-black text-[#00d4ff]">#{entry.rank}</span>
        </div>

        {/* Avatar & Name */}
        <div className="flex items-center gap-3 flex-1">
          <img
            src={entry.predictorAvatar}
            alt={entry.predictorName}
            className="w-10 h-10 rounded-full border border-white/10"
          />
          <div>
            <p className="font-semibold text-white">{entry.predictorName}</p>
            <p className="text-xs text-gray-500">
              {entry.totalPredictions} predictions
            </p>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-6 flex-shrink-0">
        {/* Accuracy */}
        <div className="text-right">
          <p className="text-xs text-gray-400 uppercase tracking-wider">Accuracy</p>
          <p className="text-xl font-black text-[#00d4ff]">{entry.accuracy.toFixed(1)}%</p>
        </div>

        {/* Correct */}
        <div className="text-right">
          <p className="text-xs text-gray-400 uppercase tracking-wider">Correct</p>
          <p className="text-lg font-bold text-green-400">{entry.correctPredictions}</p>
        </div>

        {/* Streak */}
        {entry.streak > 0 && (
          <div className="text-right">
            <p className="text-xs text-gray-400 uppercase tracking-wider flex items-center gap-1">
              <Flame className="w-3 h-3" /> Streak
            </p>
            <p className="text-lg font-bold text-yellow-400">{entry.streak}</p>
          </div>
        )}

        {/* Trending */}
        {entry.rank <= 5 && (
          <div className="w-8 h-8 rounded-full bg-green-500/20 flex items-center justify-center">
            <TrendingUp className="w-4 h-4 text-green-400" />
          </div>
        )}
      </div>
    </div>
  );
}
