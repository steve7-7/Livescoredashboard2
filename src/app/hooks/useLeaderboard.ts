export interface LeaderboardEntry {
  rank: number;
  predictorId: string;
  predictorName: string;
  predictorAvatar?: string;
  accuracy: number;
  totalPredictions: number;
  correctPredictions: number;
  streak: number;
}

// Illustrative profiles only. There is no verified predictor-results table or
// accuracy endpoint yet. Never present these figures as a real ranking.
const mockLeaderboardData: LeaderboardEntry[] = [
  {
    rank: 1,
    predictorId: 'pred-001',
    predictorName: 'The Oracle',
    predictorAvatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=oracle',
    accuracy: 78.5,
    totalPredictions: 142,
    correctPredictions: 112,
    streak: 12,
  },
  {
    rank: 2,
    predictorId: 'pred-002',
    predictorName: 'Stats Master',
    predictorAvatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=stats',
    accuracy: 76.2,
    totalPredictions: 156,
    correctPredictions: 119,
    streak: 8,
  },
  {
    rank: 3,
    predictorId: 'pred-003',
    predictorName: 'Goal Guru',
    predictorAvatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=goal',
    accuracy: 73.8,
    totalPredictions: 128,
    correctPredictions: 95,
    streak: 6,
  },
  {
    rank: 4,
    predictorId: 'pred-004',
    predictorName: 'Form Analyst',
    predictorAvatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=form',
    accuracy: 71.5,
    totalPredictions: 111,
    correctPredictions: 79,
    streak: 4,
  },
  {
    rank: 5,
    predictorId: 'pred-005',
    predictorName: 'Trend Tracker',
    predictorAvatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=trend',
    accuracy: 69.2,
    totalPredictions: 134,
    correctPredictions: 93,
    streak: 3,
  },
  {
    rank: 6,
    predictorId: 'pred-006',
    predictorName: 'Data Scientist',
    predictorAvatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=data',
    accuracy: 67.8,
    totalPredictions: 145,
    correctPredictions: 98,
    streak: 2,
  },
  {
    rank: 7,
    predictorId: 'pred-007',
    predictorName: 'Match Analyst',
    predictorAvatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=match',
    accuracy: 65.4,
    totalPredictions: 122,
    correctPredictions: 80,
    streak: 1,
  },
  {
    rank: 8,
    predictorId: 'pred-008',
    predictorName: 'Odds Expert',
    predictorAvatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=odds',
    accuracy: 63.1,
    totalPredictions: 138,
    correctPredictions: 87,
    streak: 0,
  },
  {
    rank: 9,
    predictorId: 'pred-009',
    predictorName: 'Pattern Hunter',
    predictorAvatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=pattern',
    accuracy: 61.7,
    totalPredictions: 147,
    correctPredictions: 91,
    streak: 0,
  },
  {
    rank: 10,
    predictorId: 'pred-010',
    predictorName: 'Strategy Pro',
    predictorAvatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=strategy',
    accuracy: 60.3,
    totalPredictions: 129,
    correctPredictions: 78,
    streak: 0,
  },
];

export function useLeaderboard() {
  // Deliberately synchronous: a fake network delay made sample data look live.
  return { leaderboard: mockLeaderboardData, source: 'demo' as const };
}
