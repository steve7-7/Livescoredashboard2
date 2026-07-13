import React, { useState, useMemo } from 'react';
import { TrendingUp, Filter, Clock, Zap, CheckCircle, AlertCircle, Lock, Crown } from 'lucide-react';
import { motion } from 'framer-motion';
import { useAuth } from '@/app/context/AuthContext';

interface SureBet {
  id: string;
  homeTeam: string;
  awayTeam: string;
  league: string;
  prediction: '1' | 'X' | '2';
  predictionLabel: string;
  odds: number;
  confidence: number;
  matchTime: string;
  matchDate: string;
  status: 'upcoming' | 'live' | 'finished';
  result?: '1' | 'X' | '2' | null;
  isCorrect?: boolean;
}

const containerVariants = {
  hidden: {},
  show: {
    transition: {
      staggerChildren: 0.08,
    },
  },
};

const itemVariants = {
  hidden: { opacity: 0, y: 20 },
  show: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.4 },
  },
};

const getPredictionColor = (prediction: string) => {
  if (prediction === '1') return 'from-blue-600 to-blue-700';
  if (prediction === 'X') return 'from-purple-600 to-purple-700';
  if (prediction === '2') return 'from-orange-600 to-orange-700';
  return 'from-gray-600 to-gray-700';
};

const getPredictionLabel = (prediction: string) => {
  const labels: { [key: string]: string } = {
    '1': 'Home Win',
    X: 'Draw',
    '2': 'Away Win',
  };
  return labels[prediction] || prediction;
};

export const SureBets: React.FC = () => {
  const { user } = useAuth();
  const isPremium = user?.plan === 'premium';

  const [filterConfidence, setFilterConfidence] = useState<'all' | 'high' | 'very-high'>('all');
  const [filterStatus, setFilterStatus] = useState<'all' | 'upcoming' | 'live' | 'finished'>(isPremium ? 'upcoming' : 'live');

  const sureBets: SureBet[] = useMemo(
    () => [
      {
        id: '1',
        homeTeam: 'Manchester City',
        awayTeam: 'Liverpool',
        league: 'Premier League',
        prediction: '1',
        predictionLabel: 'Home Win',
        odds: 1.85,
        confidence: 96,
        matchTime: '18:30',
        matchDate: 'Dec 15, 2024',
        status: 'upcoming',
      },
      {
        id: '2',
        homeTeam: 'Real Madrid',
        awayTeam: 'Barcelona',
        league: 'La Liga',
        prediction: '2',
        predictionLabel: 'Away Win',
        odds: 2.45,
        confidence: 92,
        matchTime: '20:45',
        matchDate: 'Dec 15, 2024',
        status: 'upcoming',
      },
      {
        id: '3',
        homeTeam: 'Bayern Munich',
        awayTeam: 'Borussia Dortmund',
        league: 'Bundesliga',
        prediction: '1',
        predictionLabel: 'Home Win',
        odds: 1.72,
        confidence: 94,
        matchTime: '19:30',
        matchDate: 'Dec 14, 2024',
        status: 'live',
      },
      {
        id: '4',
        homeTeam: 'PSG',
        awayTeam: 'Monaco',
        league: 'Ligue 1',
        prediction: '1',
        predictionLabel: 'Home Win',
        odds: 1.65,
        confidence: 95,
        matchTime: '21:00',
        matchDate: 'Dec 13, 2024',
        status: 'finished',
        result: '1',
        isCorrect: true,
      },
      {
        id: '5',
        homeTeam: 'Juventus',
        awayTeam: 'Inter Milan',
        league: 'Serie A',
        prediction: 'X',
        predictionLabel: 'Draw',
        odds: 3.20,
        confidence: 88,
        matchTime: '20:45',
        matchDate: 'Dec 16, 2024',
        status: 'upcoming',
      },
    ],
    []
  );

  const filteredBets = useMemo(() => {
    return sureBets.filter((bet) => {
      const confidenceMatch =
        filterConfidence === 'all' ||
        (filterConfidence === 'high' && bet.confidence >= 85) ||
        (filterConfidence === 'very-high' && bet.confidence >= 92);

      const statusMatch =
        filterStatus === 'all' || bet.status === filterStatus;

      return confidenceMatch && statusMatch;
    });
  }, [sureBets, filterConfidence, filterStatus]);

  const avgConfidence = filteredBets.length > 0
    ? Math.round(filteredBets.reduce((sum, bet) => sum + bet.confidence, 0) / filteredBets.length)
    : 0;

  const winRate = filteredBets.filter((bet) => bet.isCorrect).length;

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950">
      {/* Header Stats */}
      <motion.div
        className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-8"
        variants={containerVariants}
        initial="hidden"
        animate="show"
      >
        <motion.div variants={itemVariants} className="bg-slate-800/50 border border-slate-700 rounded-lg p-6" style={{ backgroundColor: 'rgba(126, 211, 33, 0.43)' }}>
          <div className="flex items-center gap-2 text-white text-sm mb-2" style={{ textShadow: '1px 1px 3px rgba(0, 0, 0, 1)' }}>
            <Zap className="h-4 w-4" />
            Total Sure Bets
          </div>
          <p className="text-3xl font-bold text-white">{sureBets.length}</p>
        </motion.div>

        <motion.div variants={itemVariants} className="bg-slate-800/50 border border-slate-700 rounded-lg p-6" style={{ backgroundColor: 'rgba(3, 2, 24, 1)' }}>
          <div className="text-white text-sm mb-2" style={{ textShadow: '1px 1px 3px rgba(0, 0, 0, 1)' }}>Average Confidence</div>
          <p className="text-3xl font-bold text-cyan-400">{avgConfidence}%</p>
        </motion.div>

        <motion.div variants={itemVariants} className="bg-slate-800/50 border border-slate-700 rounded-lg p-6" style={{ backgroundColor: 'rgba(15, 37, 12, 1)' }}>
          <div className="text-white text-sm mb-2" style={{ textShadow: '1px 1px 3px rgba(0, 0, 0, 1)' }}>Success Rate</div>
          <p className="text-3xl font-bold text-green-400">{Math.round((winRate / sureBets.filter((b) => b.status === 'finished').length) * 100) || 0}%</p>
        </motion.div>

        <motion.div variants={itemVariants} className="bg-slate-800/50 border border-slate-700 rounded-lg p-6" style={{ backgroundColor: 'rgba(58, 6, 6, 1)' }}>
          <div className="text-white text-sm mb-2" style={{ textShadow: '1px 1px 3px rgba(0, 0, 0, 1)' }}>Avg Odds</div>
          <p className="text-3xl font-bold text-orange-400">
            {(sureBets.reduce((sum, bet) => sum + bet.odds, 0) / sureBets.length).toFixed(2)}
          </p>
        </motion.div>
      </motion.div>

      {/* Filters */}
      <motion.div
        className="flex flex-col sm:flex-row gap-4 mb-8 p-4 bg-slate-800/30 border border-slate-700 rounded-lg"
        style={{ backgroundColor: 'rgba(24, 3, 42, 1)' }}
        variants={itemVariants}
        initial="hidden"
        animate="show"
      >
        <div className="flex items-center gap-2">
          <Filter className="h-4 w-4 text-slate-400" />
          <span className="text-sm text-slate-400">Filter by:</span>
        </div>

        <select
          value={filterConfidence}
          onChange={(e) => setFilterConfidence(e.target.value as any)}
          className="px-4 py-2 bg-slate-700 border border-slate-600 rounded-lg text-white text-sm focus:outline-none focus:border-cyan-500"
        >
          <option value="all">All Confidence Levels</option>
          <option value="high">High (85%+)</option>
          <option value="very-high">Very High (92%+)</option>
        </select>

        <div className="relative">
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value as any)}
            className="px-4 py-2 bg-slate-700 border border-slate-600 rounded-lg text-white text-sm focus:outline-none focus:border-cyan-500"
          >
            <option value="all">All Statuses</option>
            {isPremium ? (
              <>
                <option value="upcoming">Upcoming</option>
                <option value="live">Live</option>
                <option value="finished">Finished</option>
              </>
            ) : (
              <>
                <option value="live">Live</option>
                <option value="finished">Finished</option>
              </>
            )}
          </select>
          {!isPremium && (
            <div className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none">
              <Crown className="h-4 w-4 text-amber-400" />
            </div>
          )}
        </div>
      </motion.div>

      {/* Sure Bets List */}
      <motion.div
        className="space-y-4"
        variants={containerVariants}
        initial="hidden"
        animate="show"
      >
        {filteredBets.length === 0 ? (
          <div className="text-center py-12">
            <AlertCircle className="h-12 w-12 text-slate-400 mx-auto mb-4 opacity-50" />
            <p className="text-slate-400 text-lg">No sure bets match your filters</p>
          </div>
        ) : (
          filteredBets.map((bet) => (
            <motion.div
              key={bet.id}
              variants={itemVariants}
              className={`bg-slate-800/30 border rounded-lg overflow-hidden transition-colors ${
                bet.status === 'upcoming'
                  ? 'border-slate-700/50 opacity-60 cursor-not-allowed'
                  : 'border-slate-700 hover:border-slate-600'
              }`}
              whileHover={bet.status !== 'upcoming' ? { y: -2 } : {}}
            >
              <div className={`p-6 ${bet.status === 'upcoming' ? 'relative' : ''}`}>
                {bet.status === 'upcoming' && (
                  <div className="absolute inset-0 bg-gradient-to-r from-slate-950/50 to-slate-900/30 flex items-center justify-center rounded-lg backdrop-blur-sm pointer-events-none z-10">
                    <div className="text-center">
                      {isPremium ? (
                        <>
                          <Lock className="h-8 w-8 text-slate-400 mx-auto mb-2" />
                          <p className="text-sm font-semibold text-slate-300">Locked Until Live</p>
                        </>
                      ) : (
                        <>
                          <Crown className="h-8 w-8 text-amber-400 mx-auto mb-2" />
                          <p className="text-sm font-semibold text-slate-300">Premium Only</p>
                          <p className="text-xs text-slate-400 mt-1">Upgrade to see upcoming</p>
                        </>
                      )}
                    </div>
                  </div>
                )}
                {/* Top Row: Info & Badge */}
                <div className="flex items-start justify-between mb-4" style={{ textShadow: '1px 1px 3px rgba(0, 0, 0, 1)' }}>
                  <div>
                    <div className="flex items-center gap-2 mb-2">
                      <span className="text-xs font-semibold text-cyan-400 uppercase">
                        {bet.league}
                      </span>
                      <span className="text-xs text-slate-500">•</span>
                      <span className="text-xs text-white" style={{ textShadow: '1px 1px 3px rgba(0, 0, 0, 1)' }}>{bet.matchDate}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {bet.status === 'live' && (
                      <span className="flex items-center gap-1 px-2 py-1 bg-red-500/20 text-red-400 rounded text-xs font-semibold animate-pulse">
                        <div className="w-2 h-2 bg-red-400 rounded-full" />
                        LIVE
                      </span>
                    )}
                    {bet.status === 'finished' && (
                      <span
                        className={`flex items-center gap-1 px-2 py-1 rounded text-xs font-semibold ${
                          bet.isCorrect
                            ? 'bg-green-500/20 text-green-400'
                            : 'bg-red-500/20 text-red-400'
                        }`}
                      >
                        {bet.isCorrect ? (
                          <>
                            <CheckCircle className="w-3 h-3" />
                            CORRECT
                          </>
                        ) : (
                          <>
                            <AlertCircle className="w-3 h-3" />
                            WRONG
                          </>
                        )}
                      </span>
                    )}
                    {bet.status === 'upcoming' && (
                      <span className="flex items-center gap-1 px-2 py-1 bg-slate-700/50 text-slate-400 rounded text-xs font-semibold">
                        <Clock className="w-3 h-3" />
                        {bet.matchTime}
                      </span>
                    )}
                  </div>
                </div>

                {/* Match & Prediction */}
                <div className="grid grid-cols-12 gap-4 mb-4">
                  {/* Home Team */}
                  <div className="col-span-5">
                    <p className="text-sm font-semibold text-white mb-1">{bet.homeTeam}</p>
                    <p className="text-xs text-slate-400">Home</p>
                  </div>

                  {/* VS */}
                  <div className="col-span-2 flex items-center justify-center">
                    <span className="text-xs text-slate-500 font-semibold">vs</span>
                  </div>

                  {/* Away Team */}
                  <div className="col-span-5 text-right">
                    <p className="text-sm font-semibold text-white mb-1">{bet.awayTeam}</p>
                    <p className="text-xs text-slate-400">Away</p>
                  </div>
                </div>

                {/* Prediction & Stats */}
                <div className={`bg-gradient-to-r ${getPredictionColor(bet.prediction)} rounded-lg p-4 flex items-center justify-between`}>
                  <div>
                    <p className="text-xs font-semibold text-white/80 uppercase">Prediction</p>
                    <p className="text-lg font-bold text-white">{bet.predictionLabel}</p>
                  </div>
                  <div className="flex gap-6">
                    <div className="text-right">
                      <p className="text-xs font-semibold text-white/80 uppercase">Odds</p>
                      <p className="text-2xl font-bold text-white">{bet.odds.toFixed(2)}</p>
                    </div>
                    <div className="text-right border-l border-white/20 pl-6">
                      <p className="text-xs font-semibold text-white/80 uppercase">Confidence</p>
                      <p className="text-2xl font-bold text-white">{bet.confidence}%</p>
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
          ))
        )}
      </motion.div>
    </div>
  );
};
