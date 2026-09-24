import { useState } from 'react';
import { Flame, Trophy, Users } from 'lucide-react';
import { useLeaderboard, type LeaderboardEntry } from '../hooks/useLeaderboard';
import { Card, CardContent } from './ui/card';

const getMedalIcon = (rank: number) => ['🥇', '🥈', '🥉'][rank - 1] ?? null;

export function LeaderboardPage() {
  const [showSamples, setShowSamples] = useState(false);
  const { leaderboard } = useLeaderboard();

  return (
    <div className="space-y-8">
      <div className="rounded-2xl border border-accent/20 bg-gradient-to-r from-accent/20 via-accent-deep/20 to-purple-500/20 p-6 sm:p-8">
        <div className="mb-4 flex items-center gap-3">
          <Trophy className="h-8 w-8 text-accent" />
          <h1 className="section-title text-3xl text-foreground sm:text-4xl">Accuracy Leaderboard</h1>
        </div>
        <p className="text-text-secondary">
          Verified rankings will appear here when prediction outcomes and accuracy tracking are available.
        </p>
      </div>

      <div className="rounded-xl border border-border bg-surface p-6" role="status">
        <h2 className="text-xl font-semibold text-foreground">No verified rankings yet</h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-text-secondary">
          We don&apos;t have real predictor accuracy results to rank. Sample profiles are available
          below to preview the layout, but their names and figures are fictional.
        </p>
        <button
          type="button"
          onClick={() => setShowSamples((value) => !value)}
          aria-expanded={showSamples}
          aria-controls={showSamples ? 'leaderboard-samples' : undefined}
          className="mt-4 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-background focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          {showSamples ? 'Hide sample rankings' : 'Preview sample rankings'}
        </button>
      </div>

      {showSamples && (
        <div id="leaderboard-samples" className="space-y-6">
          <p role="status" className="rounded-lg border border-yellow-500/30 bg-yellow-500/10 px-4 py-3 text-sm font-semibold text-yellow-300">
            Demo only — these {leaderboard.length} profiles and their accuracy figures are not real results.
          </p>
          <div className="grid gap-4 md:grid-cols-3">
            {leaderboard.slice(0, 3).map((entry) => (
              <PodiumCard key={entry.predictorId} entry={entry} />
            ))}
          </div>
          {leaderboard.length > 3 && (
            <section className="space-y-2" aria-label="Other sample rankings">
              <h2 className="flex items-center gap-2 text-lg font-bold text-foreground">
                <Users className="h-5 w-5" /> More sample profiles
              </h2>
              <Card className="border border-border bg-surface">
                <CardContent className="p-0">
                  {leaderboard.slice(3).map((entry, index) => (
                    <LeaderboardRow key={entry.predictorId} entry={entry} isLast={index === leaderboard.length - 4} />
                  ))}
                </CardContent>
              </Card>
            </section>
          )}
        </div>
      )}
    </div>
  );
}

function PodiumCard({ entry }: { entry: LeaderboardEntry }) {
  const bgColor = entry.rank === 1
    ? 'bg-gradient-to-br from-yellow-500/20 to-orange-500/20 border-yellow-500/30'
    : entry.rank === 2
      ? 'bg-gradient-to-br from-gray-400/20 to-gray-500/20 border-gray-400/30'
      : 'bg-gradient-to-br from-orange-600/20 to-orange-700/20 border-orange-600/30';

  return (
    <Card className={`${bgColor} relative overflow-hidden border-2`}>
      <CardContent className="p-6">
        <div className="absolute right-4 top-4 text-3xl" aria-hidden="true">{getMedalIcon(entry.rank)}</div>
        <div className="mb-4 flex justify-center">
          <img loading="lazy" decoding="async" src={entry.predictorAvatar} alt="" className="h-16 w-16 rounded-full border-2 border-white/20" />
        </div>
        <h3 className="mb-2 text-center text-lg font-bold text-foreground">{entry.predictorName}</h3>
        <div className="space-y-2 text-sm">
          <div className="flex items-center justify-between">
            <span className="text-text-secondary">Sample accuracy</span>
            <span className="text-lg font-bold text-accent">{entry.accuracy.toFixed(1)}%</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-text-secondary">Sample predictions</span>
            <span className="font-semibold text-foreground">{entry.totalPredictions}</span>
          </div>
          {entry.streak > 0 && (
            <div className="flex items-center justify-between rounded border border-yellow-500/20 bg-yellow-500/10 px-2 py-1">
              <span className="flex items-center gap-1 text-yellow-400"><Flame className="h-4 w-4" /> Sample streak</span>
              <span className="font-bold text-yellow-400">{entry.streak}</span>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function LeaderboardRow({ entry, isLast }: { entry: LeaderboardEntry; isLast: boolean }) {
  return (
    <div className={`flex flex-wrap items-center justify-between gap-3 p-4 ${isLast ? '' : 'border-b border-border'}`}>
      <div className="flex min-w-0 items-center gap-4">
        <span className="w-10 text-center text-lg font-black text-accent">#{entry.rank}</span>
        <img loading="lazy" decoding="async" src={entry.predictorAvatar} alt="" className="h-10 w-10 rounded-full border border-border" />
        <div>
          <p className="font-semibold text-foreground">{entry.predictorName}</p>
          <p className="text-xs text-text-secondary">{entry.totalPredictions} sample predictions</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-5 text-right">
        <div>
          <p className="text-xs uppercase tracking-wider text-text-secondary">Accuracy</p>
          <p className="text-xl font-black text-accent">{entry.accuracy.toFixed(1)}%</p>
        </div>
        <div>
          <p className="text-xs uppercase tracking-wider text-text-secondary">Correct</p>
          <p className="text-lg font-bold text-green-400">{entry.correctPredictions}</p>
        </div>
      </div>
    </div>
  );
}
