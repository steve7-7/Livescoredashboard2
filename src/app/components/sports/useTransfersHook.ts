import { useEffect, useState } from 'react';
import { fetchTransferStories, type TransferStory } from '@/app/services/espnTransfers';

export type { TransferStory };

const POLL_INTERVAL = 15 * 60 * 1000;

export function useTransfers() {
  const [stories, setStories] = useState<TransferStory[]>([]);
  const [source, setSource] = useState<'loading' | 'espn-live' | 'empty'>('loading');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const list = await fetchTransferStories();
      if (cancelled) return;
      setStories(list);
      setSource(list.length > 0 ? 'espn-live' : 'empty');
      setLoading(false);
    };
    load();
    const intervalId = window.setInterval(load, POLL_INTERVAL);
    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, []);

  return { stories, source, loading };
}
