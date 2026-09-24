import { useCallback, useEffect, useState } from 'react';
import { fetchTransferStories, type TransferStory } from '@/app/services/espnTransfers';

export type { TransferStory };

const POLL_INTERVAL = 15 * 60 * 1000;

/** ESPN transfer-related news, not an authoritative transactions ledger. */
export function useTransfers(limit = 8) {
  const [stories, setStories] = useState<TransferStory[]>([]);
  const [source, setSource] = useState<'loading' | 'espn-live' | 'empty'>('loading');
  const [loading, setLoading] = useState(true);
  const [refreshKey, setRefreshKey] = useState(0);
  const refresh = useCallback(() => setRefreshKey((key) => key + 1), []);

  useEffect(() => {
    let cancelled = false;
    let requestId = 0;
    const load = async () => {
      const currentRequest = ++requestId;
      setLoading(true);
      try {
        const list = await fetchTransferStories(limit);
        if (cancelled || currentRequest !== requestId) return;
        setStories(list);
        setSource(list.length > 0 ? 'espn-live' : 'empty');
      } catch {
        // Network failures can look like a quiet wire. Do not invent stories.
        if (cancelled || currentRequest !== requestId) return;
        setStories([]);
        setSource('empty');
      } finally {
        if (!cancelled && currentRequest === requestId) setLoading(false);
      }
    };

    void load();
    const intervalId = window.setInterval(() => { void load(); }, POLL_INTERVAL);
    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [limit, refreshKey]);

  return { stories, source, loading, refresh };
}
