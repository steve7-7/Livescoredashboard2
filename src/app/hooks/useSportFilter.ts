import { useLocation, useSearchParams } from 'react-router';
import { Sport } from '@/app/data/sportsData';

const PATH_SPORTS = ['football', 'basketball', 'soccer', 'baseball', 'tennis', 'hockey', 'golf', 'mma', 'motorsport'] as const;

/**
 * URL-driven sport filter + search (e.g. /?sport=football&q=arsenal or the
 * legacy /sport/football path). Shareable filters that survive reloads and
 * the back button. Explicit ?sport= wins over the legacy path segment.
 */
export function useSportFilter() {
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();

  const pathSport = PATH_SPORTS.find((s) =>
    location.pathname.toLowerCase().startsWith(`/sport/${s}`)
  ) as Sport | undefined;

  const sport = (searchParams.get('sport') as Sport) || pathSport || 'all';
  const searchQuery = searchParams.get('q') || '';

  const setSport = (next: Sport) => {
    const params = new URLSearchParams(searchParams);
    if (next === 'all') params.delete('sport');
    else params.set('sport', next);
    setSearchParams(params, { replace: true });
  };

  const setSearchQuery = (query: string) => {
    const params = new URLSearchParams(searchParams);
    if (!query) params.delete('q');
    else params.set('q', query);
    setSearchParams(params, { replace: true });
  };

  return { sport, searchQuery, setSport, setSearchQuery };
}
