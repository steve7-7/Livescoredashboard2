import { useState, useEffect, useCallback, useRef } from 'react';
import { UpcomingMatch, upcomingMatches as fallbackMatches } from '@/app/data/sportsData';

const POLL_INTERVAL = 60000; // Poll every 60 seconds (upcoming matches don't change as frequently)

// Map API response to UpcomingMatch format
function mapApiMatchToUpcomingMatch(dbMatch: any): UpcomingMatch | null {
  try {
    // Only include matches that haven't started yet
    const statusRaw = dbMatch.state?.description?.toLowerCase() || '';
    if (!statusRaw.includes('not started') && !statusRaw.includes('upcoming')) {
      return null; // Skip matches that are live or finished
    }

    // Extract team names
    let homeTeam = 'Home Team';
    if (typeof dbMatch.homeTeam === 'object' && dbMatch.homeTeam !== null) {
      homeTeam = dbMatch.homeTeam.name || 'Home Team';
    } else {
      homeTeam = dbMatch.homeTeam || dbMatch.home || 'Home Team';
    }

    let awayTeam = 'Away Team';
    if (typeof dbMatch.awayTeam === 'object' && dbMatch.awayTeam !== null) {
      awayTeam = dbMatch.awayTeam.name || 'Away Team';
    } else {
      awayTeam = dbMatch.awayTeam || dbMatch.away || 'Away Team';
    }

    // Extract league name
    let league = 'Unknown League';
    if (typeof dbMatch.league === 'object' && dbMatch.league !== null) {
      league = dbMatch.league.name || 'Unknown League';
    } else {
      league = dbMatch.league || 'Unknown League';
    }

    // Determine sport
    let sport: 'football' | 'basketball' | 'soccer' | 'baseball' | 'tennis' = 'soccer';
    const leagueLower = String(league).toLowerCase();
    if (leagueLower.includes('nfl')) sport = 'football';
    else if (leagueLower.includes('nba') || leagueLower.includes('basketball')) sport = 'basketball';
    else if (leagueLower.includes('mlb') || leagueLower.includes('baseball')) sport = 'baseball';
    else if (leagueLower.includes('atp') || leagueLower.includes('tennis')) sport = 'tennis';

    // Get abbreviations
    const homeAbbr = String(homeTeam).slice(0, 3).toUpperCase();
    const awayAbbr = String(awayTeam).slice(0, 3).toUpperCase();

    // Extract logos
    let homeLogo: string | undefined;
    let awayLogo: string | undefined;
    let leagueLogo: string | undefined;
    let countryLogo: string | undefined;

    if (typeof dbMatch.homeTeam === 'object' && dbMatch.homeTeam?.logo) {
      homeLogo = dbMatch.homeTeam.logo;
    }
    if (typeof dbMatch.awayTeam === 'object' && dbMatch.awayTeam?.logo) {
      awayLogo = dbMatch.awayTeam.logo;
    }
    if (typeof dbMatch.league === 'object' && dbMatch.league?.logo) {
      leagueLogo = dbMatch.league.logo;
    }
    if (typeof dbMatch.country === 'object' && dbMatch.country?.logo) {
      countryLogo = dbMatch.country.logo;
    }

    // Format date and time
    const matchDate = new Date(dbMatch.date);
    const dateStr = matchDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    const timeStr = matchDate.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
    const scheduledTime = `${dateStr} at ${timeStr}`;

    return {
      id: dbMatch.id || Math.floor(Math.random() * 1000000),
      sport,
      league,
      homeTeam: String(homeTeam),
      awayTeam: String(awayTeam),
      date: dateStr,
      time: timeStr,
      scheduledTime,
      homeAbbr,
      awayAbbr,
      homeLogo,
      awayLogo,
      leagueLogo,
      countryLogo,
    };
  } catch (err) {
    console.error('❌ Error mapping upcoming match:', err, dbMatch);
    return null;
  }
}

export function useUpcomingMatches() {
  const [matches, setMatches] = useState<UpcomingMatch[]>(fallbackMatches);
  const [source, setSource] = useState<string>('loading');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const fetchUpcomingMatches = useCallback(async () => {
    try {
      console.log('Fetching upcoming matches from Supabase Edge Function...');

      const { projectId, publicAnonKey } = await import('/utils/supabase/info');

      if (!projectId || !publicAnonKey) {
        throw new Error('Supabase configuration missing');
      }

      const url = `https://${projectId}.supabase.co/functions/v1/make-server-ed1dd9fb/matches/upcoming`;
      console.log('Fetching upcoming matches from URL:', url);

      const response = await fetch(url, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${publicAnonKey}`,
        },
        mode: 'cors',
        credentials: 'omit',
      });

      if (!response.ok) {
        throw new Error('Failed to fetch upcoming matches');
      }

      const data = await response.json();
      console.log('✅ Upcoming matches response received');

      // Handle different API response formats
      let apiMatches = [];

      if (Array.isArray(data)) {
        apiMatches = data;
      } else if (data.data && Array.isArray(data.data)) {
        apiMatches = data.data;
      } else if (data.matches && Array.isArray(data.matches)) {
        apiMatches = data.matches;
      }

      if (apiMatches.length > 0) {
        console.log(`✅ Found ${apiMatches.length} matches from API`);

        // Map and filter for upcoming matches only
        const mappedMatches = apiMatches
          .map(mapApiMatchToUpcomingMatch)
          .filter((m): m is UpcomingMatch => m !== null);

        console.log(`✅ Mapped ${mappedMatches.length} upcoming matches`);

        if (mappedMatches.length > 0) {
          setMatches(mappedMatches);
          setSource('api-upcoming');
          setError(null);
        } else {
          console.log('ℹ️ No upcoming matches found, using demo data');
          setMatches(fallbackMatches);
          setSource('fallback-demo');
          setError(null);
        }
      } else {
        console.log('ℹ️ No matches in response, using demo data');
        setMatches(fallbackMatches);
        setSource('fallback-demo');
        setError(null);
      }
    } catch (err: any) {
      console.error('Failed to fetch upcoming matches:', err);
      setMatches(fallbackMatches);

      if (err.message.includes('fetch') || err.name === 'TypeError') {
        console.info('ℹ️ Network issue - using demo data.');
        setError(null);
      } else {
        setError(err.message || 'Network error');
      }

      setSource('fallback-demo');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Initial fetch
    fetchUpcomingMatches();

    // Set up polling
    intervalRef.current = setInterval(fetchUpcomingMatches, POLL_INTERVAL);

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
      }
    };
  }, [fetchUpcomingMatches]);

  return { matches, source, loading, error };
}
