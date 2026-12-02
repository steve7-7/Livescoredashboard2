import { useState } from 'react';
import type { PopularLeague } from '@/app/data/popularLeagues';
import type { LiveMatch } from '@/app/data/sportsData';
import { crestImageUrl } from '@/app/services/teamCrest';

/** Match by provider slug, never a fuzzy name that could select another league. */
export function feedLeagueLogo(league: PopularLeague, matches: LiveMatch[]) {
  return matches.find((match) => match.espnLeagueSlug && league.slugs.includes(match.espnLeagueSlug) && match.leagueLogo)?.leagueLogo;
}

export function LeagueLogo({ league, feedLogo, size = 28 }: {
  league: PopularLeague;
  feedLogo?: string;
  size?: number;
}) {
  const [failed, setFailed] = useState<Set<string>>(() => new Set());
  const src = [league.logo, feedLogo].find((url) => url && !failed.has(url));
  return (
    <span aria-hidden="true" className="grid shrink-0 place-items-center overflow-hidden rounded-lg border border-border bg-white/95 p-1"
      style={{ width: size, height: size, backgroundColor: src ? undefined : league.color }}>
      {src ? <img src={crestImageUrl(src, size)} alt="" width={size - 8} height={size - 8} loading="lazy" decoding="async"
        className="h-full w-full object-contain"
        onError={() => setFailed((current) => new Set([...current, src]))} />
        : <span className="text-[9px] font-black text-white">{league.name.length > 4 ? league.name.slice(0, 3).toUpperCase() : league.name}</span>}
    </span>
  );
}
