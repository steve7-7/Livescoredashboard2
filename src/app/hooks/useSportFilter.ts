import { useSearchParams } from 'react-router';
import { Sport } from '@/app/data/sportsData';

/**
 * URL-driven sport filter + search (e.g. /?sport=football&q=arsenal).
 * Shareable filters that survive reloads and the back button.
 */
export function useSportFilter() {
  const [searchParams, setSearchParams] = useSearchParams();

  const sport = (searchParams.get('sport') as Sport) || 'all';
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
