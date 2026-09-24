import React, { useMemo } from 'react';
import { CalendarClock, Database, Radio, RefreshCw } from 'lucide-react';
import { LiveMatch } from '@/app/data/sportsData';
import { ESPN_MATCH_LEAGUES } from '@/app/services/espnMatches';
import { Stat } from '../ui/Stat';

/**
 * The dashboard's number row — every tile computed from live state, no
 * invented "fans online". `matches` and `lastUpdated` come from the same
 * store the board renders, so the numbers can't disagree with the rows.
 */
interface StatsBarProps {
  matches: LiveMatch[];
  /** Epoch ms of the most recent feed refresh, null while never fetched. */
  lastUpdated?: number | null;
}

const timeFmt = new Intl.DateTimeFormat(undefined, {
  hour: 'numeric',
  minute: '2-digit',
});

const StatsBar: React.FC<StatsBarProps> = ({ matches, lastUpdated }) => {
  const { live, scheduled } = useMemo(() => {
    let live = 0;
    let scheduled = 0;
    for (const m of matches) {
      if (m.status === 'live' || m.status === 'halftime') live += 1;
      else if (m.status === 'scheduled') scheduled += 1;
    }
    return { live, scheduled };
  }, [matches]);

  const stats = [
    {
      icon: <Radio className="h-4 w-4" />,
      label: 'In play now',
      value: live > 0 ? String(live) : '—',
      accent: true,
    },
    {
      icon: <CalendarClock className="h-4 w-4" />,
      label: 'On the slate',
      value: scheduled > 0 ? String(scheduled) : 'Match days ahead',
    },
    {
      icon: <Database className="h-4 w-4" />,
      label: 'Competitions tracked',
      value: String(ESPN_MATCH_LEAGUES.length),
    },
    {
      icon: <RefreshCw className="h-4 w-4" />,
      label: 'Last refresh',
      value: lastUpdated ? timeFmt.format(lastUpdated) : '30s cycle',
    },
  ];

  return (
    <section className="border-y border-border bg-surface/50 py-6">
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          {stats.map((stat, i) => (
            <Stat key={i} label={stat.label} value={stat.value} icon={stat.icon} accent={stat.accent} />
          ))}
        </div>
      </div>
    </section>
  );
};

export default StatsBar;
