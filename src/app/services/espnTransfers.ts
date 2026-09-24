// Transfer news from ESPN.
//
// ESPN publishes no transfers endpoint (the core-API `transactions` feed is
// empty for soccer), so the transfers rail is built from ESPN's league news
// wires filtered to transfer stories: signings, loans, bids, swaps, releases,
// and contract sagas. Matching runs over headline + excerpt with word
// boundaries — bare "sign" or "deal" would drown the rail in false positives
// ("a sign of things to come").

import { fetchEspnNews, ESPN_NEWS_LEAGUES } from './espnNews';

export interface TransferStory {
  id: string;
  headline: string;
  summary: string;
  image?: string;
  link?: string;
  publishedAt?: string;
  timeLabel: string;
  league?: string;
}

const TRANSFER_RE =
  /\b(transfers?|signings?|signs|signed|loan|loans|loaned|swap|swaps|release clause|buyout clause|buy-out clause|personal terms|done deals?|here we go|medicals?|bid for|bids? rejected|bid of|deal agreed|agrees? (a )?deal|agreed (a )?deal|deal to sign|out of contract|contract rebel|runs down (his|her|their) contract|transfer request|departs?|departures?|exits?|sale of|sold to|part ways|free agents?|free transfers?)\b|[£€$][\d.,]+m\s+deal/i;

// A bare "joins" also describes title races joining a run-in. Look for a
// destination (club/team name) rather than matching that verb everywhere.
const CLUB_JOIN_RE = /\b(?:[Jj]oins?|[Rr]ejoins?)\s+(?:[A-Z][\w-]+|the\s+(?:club|team|side|squad))\b/;

export function isTransferStory(headline: string, excerpt: string): boolean {
  const text = `${headline} ${excerpt}`;
  return TRANSFER_RE.test(text) || CLUB_JOIN_RE.test(text);
}

/** Never turn an untrusted provider field into a javascript: or off-site link. */
export function espnStoryUrl(href?: string): string | null {
  if (!href) return null;
  try {
    const url = new URL(href);
    const host = url.hostname.toLowerCase();
    return url.protocol === 'https:' && (host === 'espn.com' || host.endsWith('.espn.com'))
      ? url.href
      : null;
  } catch {
    return null;
  }
}

export async function fetchTransferStories(limit = 8): Promise<TransferStory[]> {
  try {
    // Fetch across the six soccer leagues *before* filtering. The news hub's
    // default 24-article cap can otherwise hide matching transfer headlines.
    const { articles } = await fetchEspnNews(undefined, ESPN_NEWS_LEAGUES, { limit: 60 });
    return articles
      .filter((a) => isTransferStory(a.title, a.excerpt))
      .slice(0, limit)
      .map((a) => ({
        id: `espn-transfer-${a.id}`,
        headline: a.title,
        summary: a.excerpt,
        image: a.image || undefined,
        link: a.url,
        publishedAt: a.publishedAt,
        timeLabel: a.time,
        league: a.league || a.category,
      }));
  } catch {
    return [];
  }
}
