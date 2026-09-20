// Transfer news from ESPN.
//
// ESPN publishes no transfers endpoint (the core-API `transactions` feed is
// empty for soccer), so the transfers rail is built from ESPN's league news
// wires filtered to transfer stories: signings, loans, bids, swaps, releases,
// and contract sagas. Matching runs over headline + excerpt with word
// boundaries — bare "sign" or "deal" would drown the rail in false positives
// ("a sign of things to come").

import { fetchEspnNews } from './espnNews';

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
  /\b(transfers?|signings?|signs|signed|loan|loans|loaned|swap|swaps|release clause|buyout clause|buy-out clause|personal terms|done deals?|here we go|medicals?|bid for|bids? rejected|bid of|deal agreed|agrees? (a )?deal|agreed (a )?deal|deal to sign|out of contract|contract rebel|runs down (his|her|their) contract|transfer request|joins?|rejoins?|departs?|departures?|exits?|sale of|sold to|part ways|free agents?|free transfers?)\b|[£€$][\d.,]+m\s+deal/i;

export function isTransferStory(headline: string, excerpt: string): boolean {
  return TRANSFER_RE.test(`${headline} ${excerpt}`);
}

export async function fetchTransferStories(limit = 8): Promise<TransferStory[]> {
  try {
    const { articles } = await fetchEspnNews();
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
