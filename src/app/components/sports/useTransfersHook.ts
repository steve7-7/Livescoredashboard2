import { useCallback, useEffect, useRef, useState } from 'react';
import { Transfer, getTransferList, normalizeTransfer } from '@/app/services/normalizers';

export type { Transfer };

const POLL_INTERVAL = 300000;
const LIVE_TRANSFERS_API_ENABLED = import.meta.env.VITE_ENABLE_LIVE_TRANSFERS_API === 'true';
const fallbackTransfers: Transfer[] = [
  { id: 'demo-1', player: 'Recent transfer updates', from: 'Transfer window', to: 'Live feed', fee: 'Check back soon', date: 'Demo data' },
  { id: 'demo-2', player: 'Football transfer news', from: 'Clubs and leagues', to: 'Worldwide', fee: 'Latest moves', date: 'Demo data' },
];

export function useTransfers() {
  const [transfers, setTransfers] = useState<Transfer[]>(fallbackTransfers);
  const [source, setSource] = useState<'loading' | 'api-live' | 'fallback-demo'>('loading');
  const [loading, setLoading] = useState(true);
  const unavailableUntilRef = useRef(0);

  const fetchTransfers = useCallback(async () => {
    if (!LIVE_TRANSFERS_API_ENABLED) {
      setTransfers(fallbackTransfers);
      setSource('fallback-demo');
      setLoading(false);
      return;
    }

    if (Date.now() < unavailableUntilRef.current) return;

    try {
      const { projectId, publicAnonKey } = await import('/utils/supabase/info');
      if (!projectId || !publicAnonKey) throw new Error('Supabase configuration missing');

      const response = await fetch(`https://${projectId}.supabase.co/functions/v1/football-transfers`, {
        headers: {
          Authorization: `Bearer ${publicAnonKey}`,
          'Content-Type': 'application/json',
        },
        credentials: 'omit',
      });

      if (!response.ok) throw new Error(`Transfer API returned ${response.status}`);

      const mappedTransfers = getTransferList(await response.json())
        .map(normalizeTransfer)
        .filter((transfer): transfer is Transfer => transfer !== null)
        .slice(0, 8);

      if (mappedTransfers.length > 0) {
        setTransfers(mappedTransfers);
        setSource('api-live');
      } else {
        setTransfers(fallbackTransfers);
        setSource('fallback-demo');
      }
    } catch {
      unavailableUntilRef.current = Date.now() + POLL_INTERVAL;
      setTransfers(fallbackTransfers);
      setSource('fallback-demo');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchTransfers();
    const intervalId = window.setInterval(fetchTransfers, POLL_INTERVAL);
    return () => window.clearInterval(intervalId);
  }, [fetchTransfers]);

  return { transfers, source, loading };
}
