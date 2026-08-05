import React from 'react';
import { Activity, TrendingUp, Users, Zap } from 'lucide-react';
import { Stat } from '../ui/Stat';

const StatsBar: React.FC = () => {
  const stats = [
    { icon: <Activity className="h-4 w-4" />, label: 'Active Matches', value: '12', accent: true },
    { icon: <TrendingUp className="h-4 w-4" />, label: 'Trending', value: 'Arsenal' },
    { icon: <Users className="h-4 w-4" />, label: 'Fans Online', value: '2.5M' },
    { icon: <Zap className="h-4 w-4" />, label: 'Updates/min', value: '1,240' },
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
