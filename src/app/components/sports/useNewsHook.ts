import { useState, useEffect, useCallback, useRef } from 'react';
import { NewsArticle, newsArticles as fallbackNews } from '@/app/data/sportsData';
import { normalizeNewsArticle, ApiNewsItem } from '@/app/services/normalizers';

const POLL_INTERVAL = 300000; // Poll every 5 minutes (news doesn't change frequently)
const LIVE_SPORTS_API_ENABLED = import.meta.env.VITE_ENABLE_LIVE_SPORTS_API === 'true';

/** Extract the news array from various provider response envelopes. */
function extractNewsArray(data: unknown): unknown[] {
  if (!data || typeof data !== 'object') return [];
  const record = data as Record<string, unknown>;
  if (Array.isArray(data)) return data;
  for (const key of ['news', 'data', 'articles', 'response', 'results']) {
    if (Array.isArray(record[key])) return record[key] as unknown[];
  }
  return [];
}

export function useNews() {
  const [articles, setArticles] = useState<NewsArticle[]>(fallbackNews);
  const [source, setSource] = useState<string>('loading');
  const [loading, setLoading] = useState(true);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const unavailableUntilRef = useRef(0);

  const fetchNews = useCallback(async () => {
    if (!LIVE_SPORTS_API_ENABLED) {
      setArticles(fallbackNews);
      setSource('fallback-demo');
      setLoading(false);
      return;
    }

    if (Date.now() < unavailableUntilRef.current) {
      setArticles(fallbackNews);
      setSource('fallback-demo');
      setLoading(false);
      return;
    }

    try {
      const { projectId, publicAnonKey } = await import('/utils/supabase/info');

      if (!projectId || !publicAnonKey) {
        setArticles(fallbackNews);
        setSource('fallback-demo');
        setLoading(false);
        return;
      }

      const response = await fetch(
        `https://${projectId}.supabase.co/functions/v1/football-news`,
        {
          method: 'GET',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${publicAnonKey}`,
          },
          mode: 'cors',
          credentials: 'omit',
        }
      ).catch(() => null);

      if (!response) {
        throw new Error('News service unavailable');
      }

      if (!response.ok) {
        if (response.status === 404) {
          setLoading(false);
          return;
        }
        throw new Error(`API returned ${response.status}`);
      }

      const data = await response.json();
      const apiNews = extractNewsArray(data);

      if (apiNews.length > 0) {
        const mappedNews = apiNews
          .map((raw, index) => normalizeNewsArticle(raw as ApiNewsItem, index))
          .filter((n): n is NewsArticle => n !== null)
          .slice(0, 20); // Limit to 20 articles

        if (mappedNews.length > 0) {
          setArticles(mappedNews);
          setSource('api-live');
        } else {
          setArticles(fallbackNews);
          setSource('fallback-demo');
        }
      } else {
        setArticles(fallbackNews);
        setSource('fallback-demo');
      }
    } catch (err: any) {
      if (err?.name !== 'AbortError' && !err?.message?.includes('service unavailable')) {
        console.warn('News service unavailable; using demo news.', err);
      }

      unavailableUntilRef.current = Date.now() + POLL_INTERVAL;
      setArticles(fallbackNews);
      setSource('fallback-demo');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Initial fetch
    fetchNews();

    // Set up polling
    intervalRef.current = setInterval(fetchNews, POLL_INTERVAL);

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
      }
    };
  }, [fetchNews]);

  return { articles, source, loading };
}
