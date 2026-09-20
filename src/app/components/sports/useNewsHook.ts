import { useState, useEffect, useCallback, useRef } from 'react';
import { NewsArticle, newsArticles as fallbackNews } from '@/app/data/sportsData';
import { fetchEspnNews } from '@/app/services/espnNews';

const POLL_INTERVAL = 300_000; // Refresh every 5 minutes.

export function useNews() {
  const [articles, setArticles] = useState<NewsArticle[]>(fallbackNews);
  const [source, setSource] = useState<string>('loading');
  const [loading, setLoading] = useState(true);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const unavailableUntilRef = useRef(0);

  const fetchNews = useCallback(async () => {
    // If the previous attempt failed hard, hold off on retrying until the next
    // poll interval so we don't hammer ESPN on flaky networks.
    if (Date.now() < unavailableUntilRef.current) {
      setArticles(fallbackNews);
      setSource('fallback-demo');
      setLoading(false);
      return;
    }

    // Cancel any in-flight request (e.g. user left and came back).
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    try {
      const { articles: live } = await fetchEspnNews(controller.signal);

      if (controller.signal.aborted) return;

      if (live.length > 0) {
        setArticles(live);
        setSource('espn-live');
      } else {
        setArticles(fallbackNews);
        setSource('fallback-demo');
        // ESPN returned nothing across all leagues — back off briefly.
        unavailableUntilRef.current = Date.now() + 60_000;
      }
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        console.warn('ESPN news unavailable; using demo news.', err);
      }
      if (!controller.signal.aborted) {
        setArticles(fallbackNews);
        setSource('fallback-demo');
        unavailableUntilRef.current = Date.now() + POLL_INTERVAL;
      }
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchNews();
    intervalRef.current = setInterval(fetchNews, POLL_INTERVAL);
    return () => {
      abortRef.current?.abort();
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [fetchNews]);

  return { articles, source, loading, refresh: fetchNews };
}
