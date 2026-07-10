import { useState } from 'react';
import { Card, CardContent } from './ui/card';
import { Button } from './ui/button';
import { ArrowLeft, Share2, UserPlus, TrendingUp, Target, Flame, Calendar } from 'lucide-react';
import { LeaderboardEntry } from '../hooks/useLeaderboard';

interface PredictorProfileProps {
  predictor: LeaderboardEntry;
  onBack: () => void;
  isFollowing?: boolean;
  onFollowToggle?: () => void;
  isPremiumUser?: boolean;
}

export function PredictorProfile({
  predictor,
  onBack,
  isFollowing = false,
  onFollowToggle,
  isPremiumUser = false,
}: PredictorProfileProps) {
  const [copied, setCopied] = useState(false);

  const handleShare = () => {
    navigator.clipboard.writeText(
      `Check out ${predictor.predictorName} on the Leaderboard! ${window.location.href}`
    );
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const accuracyTrend = [78, 75, 77, 76, 78, 75, 78].map((v, i) => ({
    day: i + 1,
    accuracy: v,
  }));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center gap-4">
        <button
          onClick={onBack}
          className="p-2 hover:bg-white/10 rounded-lg transition-colors"
        >
          <ArrowLeft className="w-5 h-5 text-gray-400" />
        </button>
        <h1 className="text-3xl font-bold text-white flex items-center gap-3">
          {predictor.rank <= 3 && <span>{['🥇', '🥈', '🥉'][predictor.rank - 1]}</span>}
          {predictor.predictorName}
        </h1>
      </div>

      {/* Main Profile Card */}
      <Card className="bg-gradient-to-br from-[#00d4ff]/10 via-[#0066ff]/10 to-purple-500/10 border border-[#00d4ff]/20">
        <CardContent className="p-8">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
            {/* Avatar */}
            <div className="flex flex-col items-center gap-4">
              <img
                src={predictor.predictorAvatar}
                alt={predictor.predictorName}
                className="w-24 h-24 rounded-full border-2 border-[#00d4ff]"
              />
              <div className="flex gap-2">
                <Button
                  size="sm"
                  className="bg-[#00d4ff] hover:bg-[#00d4ff]/90 text-black"
                  onClick={onFollowToggle}
                >
                  <UserPlus className="w-4 h-4 mr-2" />
                  {isFollowing ? 'Following' : 'Follow'}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={handleShare}
                  className="border-white/20"
                >
                  <Share2 className="w-4 h-4" />
                  {copied ? 'Copied' : 'Share'}
                </Button>
              </div>
            </div>

            {/* Stats Grid */}
            <div className="md:col-span-3 grid grid-cols-2 md:grid-cols-4 gap-4">
              <StatBox
                icon={<Target className="w-5 h-5" />}
                label="Overall Accuracy"
                value={`${predictor.accuracy.toFixed(1)}%`}
                color="blue"
              />
              <StatBox
                icon={<TrendingUp className="w-5 h-5" />}
                label="Total Predictions"
                value={predictor.totalPredictions}
                color="cyan"
              />
              <StatBox
                icon={<TrendingUp className="w-5 h-5" />}
                label="Correct Picks"
                value={predictor.correctPredictions}
                color="green"
              />
              {predictor.streak > 0 && (
                <StatBox
                  icon={<Flame className="w-5 h-5" />}
                  label="Current Streak"
                  value={predictor.streak}
                  color="yellow"
                />
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Recent Activity & Stats */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Accuracy Trend */}
        <Card className="bg-[#161b22] border border-white/5">
          <CardContent className="p-6">
            <h3 className="text-lg font-bold text-white mb-4 flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-[#00d4ff]" />
              7-Day Accuracy Trend
            </h3>
            <div className="space-y-2">
              {accuracyTrend.map((day, idx) => (
                <div key={idx} className="flex items-center gap-3">
                  <span className="text-xs text-gray-400 w-8">Day {day.day}</span>
                  <div className="flex-1 h-2 bg-white/5 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-[#00d4ff] to-[#0066ff]"
                      style={{ width: `${day.accuracy}%` }}
                    />
                  </div>
                  <span className="text-xs font-bold text-[#00d4ff]">{day.accuracy}%</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Performance Summary */}
        <Card className="bg-[#161b22] border border-white/5">
          <CardContent className="p-6">
            <h3 className="text-lg font-bold text-white mb-4 flex items-center gap-2">
              <Target className="w-5 h-5 text-green-400" />
              Performance Summary
            </h3>
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-gray-400">Win Rate</span>
                <span className="text-lg font-bold text-green-400">
                  {((predictor.correctPredictions / predictor.totalPredictions) * 100).toFixed(1)}%
                </span>
              </div>
              <div className="w-full h-2 bg-white/5 rounded-full overflow-hidden">
                <div
                  className="h-full bg-green-500"
                  style={{
                    width: `${(predictor.correctPredictions / predictor.totalPredictions) * 100}%`,
                  }}
                />
              </div>
              <div className="pt-3 border-t border-white/10 text-sm text-gray-400 space-y-2">
                <p>
                  <span className="text-gray-300 font-semibold">{predictor.totalPredictions}</span> total predictions
                </p>
                <p>
                  <span className="text-green-400 font-semibold">{predictor.correctPredictions}</span> correct picks
                </p>
                <p>
                  <span className="text-gray-300 font-semibold">
                    {predictor.totalPredictions - predictor.correctPredictions}
                  </span> missed
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Premium CTA */}
      {!isPremiumUser && (
        <Card className="bg-gradient-to-r from-[#00d4ff]/10 to-purple-500/10 border-[#00d4ff]/30">
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-white mb-1">Copy This Expert's Picks</h3>
                <p className="text-sm text-gray-300">
                  Upgrade to Premium to get alerts when {predictor.predictorName} makes a new prediction.
                </p>
              </div>
              <Button className="bg-[#00d4ff] hover:bg-[#00d4ff]/90 text-black">
                Unlock Premium
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Info Banner */}
      <div className="bg-blue-500/10 border border-blue-500/20 rounded-lg p-4">
        <p className="text-blue-200 text-sm">
          💡 <strong>Tip:</strong> Follow top predictors to get notified of their latest picks. Compare their accuracy
          and choose predictors that match your betting strategy.
        </p>
      </div>
    </div>
  );
}

interface StatBoxProps {
  icon: React.ReactNode;
  label: string;
  value: string | number;
  color: 'blue' | 'cyan' | 'green' | 'yellow';
}

function StatBox({ icon, label, value, color }: StatBoxProps) {
  const colorClasses = {
    blue: 'text-blue-400 bg-blue-500/10 border-blue-500/20',
    cyan: 'text-cyan-400 bg-cyan-500/10 border-cyan-500/20',
    green: 'text-green-400 bg-green-500/10 border-green-500/20',
    yellow: 'text-yellow-400 bg-yellow-500/10 border-yellow-500/20',
  };

  return (
    <div className={`border rounded-lg p-4 ${colorClasses[color]}`}>
      <div className="flex items-center gap-2 mb-2">
        {icon}
        <p className="text-xs font-semibold uppercase tracking-wider opacity-75">{label}</p>
      </div>
      <p className="text-2xl font-black">{value}</p>
    </div>
  );
}
