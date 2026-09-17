import React, { useMemo, useState } from 'react';
import { CalendarClock, CheckCircle2, Radio } from 'lucide-react';
import { Link } from 'react-router';
import type { LiveMatch } from '@/app/data/sportsData';
import { RecentResultsSlider } from './RecentResultsSlider';
import { LiveTickerStrip } from './LiveTickerStrip';
import { LiveMatchTicker } from './sports/HeroSection';

type ScoreUpdatesTab = 'live' | 'upcoming' | 'results';

interface ScoreUpdatesProps {
  matches: LiveMatch[];
  onMatchClick: (match: LiveMatch) => void;
}

const tabConfig: Array<{
  id: ScoreUpdatesTab;
  label: string;
  description: string;
  icon: typeof Radio;
}> = [
  {
    id: 'live',
    label: 'Live now',
    description: 'Matches in progress',
    icon: Radio,
  },
  {
    id: 'upcoming',
    label: 'Upcoming',
    description: 'Fixtures and tips ahead',
    icon: CalendarClock,
  },
  {
    id: 'results',
    label: 'Results',
    description: 'Settled picks and scores',
    icon: CheckCircle2,
  },
];

const tabLinks: Record<ScoreUpdatesTab, { href: string; label: string }> = {
  live: { href: '/matches', label: 'View all scores' },
  upcoming: { href: '/predictions', label: 'View all predictions' },
  results: { href: '/results', label: 'View all results' },
};

function EmptyLiveState() {
  return (
    <div className="rounded-lg border border-dashed border-border bg-surface/50 px-4 py-8 text-center">
      <p className="text-sm font-semibold text-foreground">No live matches right now</p>
      <p className="mt-1 text-sm text-muted-foreground">
        Check Upcoming for the next fixtures, or browse the full scores page.
      </p>
    </div>
  );
}

export function ScoreUpdates({ matches, onMatchClick }: ScoreUpdatesProps) {
  const [activeTab, setActiveTab] = useState<ScoreUpdatesTab>('live');
  const liveCount = useMemo(
    () => matches.filter((match) => match.status === 'live' || match.status === 'halftime').length,
    [matches]
  );
  const activeLink = tabLinks[activeTab];

  const selectTab = (tab: ScoreUpdatesTab) => {
    setActiveTab(tab);
  };

  const handleTabKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, tab: ScoreUpdatesTab) => {
    const currentIndex = tabConfig.findIndex((item) => item.id === tab);
    let nextIndex: number | null = null;

    if (event.key === 'ArrowRight') nextIndex = (currentIndex + 1) % tabConfig.length;
    if (event.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + tabConfig.length) % tabConfig.length;
    if (event.key === 'Home') nextIndex = 0;
    if (event.key === 'End') nextIndex = tabConfig.length - 1;

    if (nextIndex !== null) {
      event.preventDefault();
      const nextTab = tabConfig[nextIndex].id;
      setActiveTab(nextTab);
      document.getElementById(`score-updates-tab-${nextTab}`)?.focus();
    }
  };

  return (
    <section
      aria-labelledby="score-updates-heading"
      className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:py-10"
    >
      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-end sm:justify-between sm:p-6">
          <div>
            <p className="section-title text-xs text-accent">Score updates</p>
            <h2 id="score-updates-heading" className="mt-1 text-xl font-semibold text-foreground sm:text-2xl">
              Match center updates
            </h2>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
              Follow the action in one place, then switch views when you want to look ahead or review settled picks.
            </p>
          </div>
          <Link
            to={activeLink.href}
            className="shrink-0 text-sm font-semibold text-accent hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            {activeLink.label}
          </Link>
        </div>

        <div className="border-t border-border">
          <div
            role="tablist"
            aria-label="Score update views"
            className="scrollbar-hide flex overflow-x-auto px-4 pt-3 sm:px-6"
          >
            {tabConfig.map(({ id, label, description, icon: Icon }) => {
              const isActive = activeTab === id;
              const count = id === 'live' ? liveCount : null;

              return (
                <button
                  key={id}
                  id={`score-updates-tab-${id}`}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  aria-controls="score-updates-panel"
                  tabIndex={isActive ? 0 : -1}
                  onClick={() => selectTab(id)}
                  onKeyDown={(event) => handleTabKeyDown(event, id)}
                  className={`group relative flex min-w-[8.75rem] shrink-0 items-center gap-2 border-b-2 px-3 pb-3 pt-1 text-left transition-colors sm:min-w-[10rem] sm:px-4 ${
                    isActive
                      ? 'border-accent text-foreground'
                      : 'border-transparent text-muted-foreground hover:border-border hover:text-foreground'
                  }`}
                >
                  <Icon className={`h-4 w-4 ${isActive ? 'text-accent' : 'text-muted-foreground'}`} aria-hidden="true" />
                  <span className="min-w-0">
                    <span className="flex items-center gap-2 text-sm font-semibold">
                      {label}
                      {count !== null && (
                        <span className="rounded-full bg-accent-success/15 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-accent-success">
                          {count}
                        </span>
                      )}
                    </span>
                    <span className="mt-0.5 hidden text-[11px] font-normal text-muted-foreground sm:block">
                      {description}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>

          <div
            id="score-updates-panel"
            role="tabpanel"
            aria-labelledby={`score-updates-tab-${activeTab}`}
            className="p-4 sm:p-6"
          >
            {activeTab === 'live' && (
              liveCount > 0 ? (
                <LiveMatchTicker
                  matches={matches}
                  onMatchClick={onMatchClick}
                  liveOnly
                  className="overflow-hidden"
                />
              ) : (
                <EmptyLiveState />
              )
            )}
            {activeTab === 'upcoming' && <LiveTickerStrip mode="upcoming" embedded />}
            {activeTab === 'results' && <RecentResultsSlider embedded />}
          </div>
        </div>
      </div>
    </section>
  );
}
