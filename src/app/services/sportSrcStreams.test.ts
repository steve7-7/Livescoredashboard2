// SportSRC service: two APIs, one card shape.
//
// Shapes below were captured from the live endpoints on 2026-10-26:
//   V2 ?type=matches&sport=football&status=inprogress → { data: [ { league, matches } ] }
//   V2 ?type=detail&id=…                              → { data: { info, sources, match_info } }
//   V1 ?data=matches&category=football                → { data: [ { id, date, teams } ] }
//
// The behaviour that matters most is the boundary between them: V2 is metered
// and keyed, so a failure there must fall through to the keyless list rather
// than emptying the page — and each card's feeds must then be fetched from the
// API that issued its id.

import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  clearSportSrcCache,
  feedLabel,
  formatViewers,
  loadBroadcastDetail,
  loadBroadcastListing,
  loadSportSrcCategories,
  isEmbedOpenable,
  isOnMatchday,
  normalizeSportSrcCategories,
  normalizeV1Detail,
  normalizeV1Listing,
  normalizeV2Detail,
  normalizeV2Listing,
  readBroadcastStatus,
  readMatchday,
  readTeamColor,
  SPORTSRC_FALLBACK_CATEGORIES,
  SPORTSRC_UPCOMING_WINDOW_DAYS,
  SportSrcError,
  toHttpsUrl,
  upcomingMatchdays,
  utcDayKey,
} from './sportSrcStreams';

/** A V2 listing block, as the provider sends it (live fixture). */
const v2LiveBlock = {
  league: {
    name: 'Liga Profesional Argentina',
    country: 'Argentina',
    flag: 'https://img.sportsrc.org/v3/assets/ar.svg',
    logo: 'https://img.sportsrc.org/v3/assets/lpf.png',
  },
  matches: [
    {
      id: 'river-plate-racing-club-ZjoxNDkzMjA2',
      title: 'River Plate vs Racing Club',
      round: 'Clausura - 14',
      status: 'inprogress',
      status_detail: '1st half',
      timestamp: 1792966500000,
      score: { current: { home: 1, away: 0 }, display: '1 - 0' },
      teams: {
        home: { name: 'River Plate', badge: 'https://img.sportsrc.org/v3/assets/riv.png' },
        away: { name: 'Racing Club', badge: 'https://img.sportsrc.org/v3/assets/rac.png' },
      },
    },
  ],
};

const v2UpcomingBlock = {
  league: { name: 'Premier League', country: 'England', flag: 'https://img.sportsrc.org/v3/assets/gb.svg' },
  matches: [
    {
      id: 'arsenal-chelsea-Zjox',
      title: 'Arsenal vs Chelsea',
      status: 'notstarted',
      status_detail: 'Not started',
      timestamp: Date.now() + 3_600_000,
      score: { current: { home: null, away: null }, display: '- - -' },
      teams: { home: { name: 'Arsenal' }, away: { name: 'Chelsea' } },
    },
  ],
};

const v2DetailPayload = {
  success: true,
  data: {
    info: {
      venue: { stadium: 'El Monumental', city: 'Buenos Aires' },
      referee: { name: 'Leandro Rey Hilfer' },
    },
    sources: [
      { id: 'stream-1', streamNo: 1, language: 'Unknown', hd: true, source: 'lola', embedUrl: 'https://football77.org/embed/?id=a&source=lola' },
      { id: 'stream-2', streamNo: 2, language: 'Unknown', hd: true, source: 'hdtv', embedUrl: 'https://football77.org/embed/?id=a&source=hdtv' },
    ],
  },
};

const v1Row = {
  id: 'barcelona-vs-real-madrid-2506259',
  title: 'Barcelona vs Real Madrid',
  category: 'football',
  date: Date.now() - 600_000,
  popular: true,
  teams: { home: { name: 'Barcelona' }, away: { name: 'Real Madrid' } },
};

afterEach(() => {
  clearSportSrcCache();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('toHttpsUrl', () => {
  it('keeps real https URLs and rejects anything executable', () => {
    expect(toHttpsUrl('https://embed.streamapi.cc/sport/abc/')).toBe(
      'https://embed.streamapi.cc/sport/abc/',
    );
    // These strings reach <iframe src> and <img src>.
    expect(toHttpsUrl('javascript:alert(1)')).toBeUndefined();
    expect(toHttpsUrl('data:text/html,<script>alert(1)</script>')).toBeUndefined();
    expect(toHttpsUrl('http://insecure.example.test/player')).toBeUndefined();
    expect(toHttpsUrl('  ')).toBeUndefined();
    expect(toHttpsUrl(null)).toBeUndefined();
  });
});

describe('readBroadcastStatus', () => {
  it('maps the provider vocabulary onto the three states the page renders', () => {
    expect(readBroadcastStatus('inprogress')).toBe('live');
    expect(readBroadcastStatus('notstarted')).toBe('upcoming');
    expect(readBroadcastStatus('finished')).toBe('finished');
    expect(readBroadcastStatus('FT')).toBe('finished');
    expect(readBroadcastStatus(undefined)).toBe('upcoming');
  });
});

describe('readTeamColor', () => {
  it('normalises hex to lowercase #rrggbb', () => {
    expect(readTeamColor('#AABBCC')).toBe('#aabbcc');
    expect(readTeamColor('#f00')).toBe('#ff0000');
    expect(readTeamColor('  #123456 ')).toBe('#123456');
  });

  it('rejects everything else, including the empty string the provider sends', () => {
    // `teams.home.color` was `""` for every team probed on 2026-10-26.
    expect(readTeamColor('')).toBeUndefined();
    expect(readTeamColor('red')).toBeUndefined();
    expect(readTeamColor('#12345')).toBeUndefined();
    expect(readTeamColor(null)).toBeUndefined();
    // The value can end up in a CSS declaration, so it must not be a payload.
    expect(readTeamColor('#fff; background: url(x)')).toBeUndefined();
  });
});

describe('normalizeV2Listing', () => {
  it('flattens league groups into cards that carry their competition', () => {
    const matches = normalizeV2Listing({ data: [v2LiveBlock, v2UpcomingBlock] }, 'football');

    expect(matches).toHaveLength(2);
    const river = matches.find((m) => m.homeTeam === 'River Plate')!;
    expect(river.source).toBe('v2');
    expect(river.league.name).toBe('Liga Profesional Argentina');
    expect(river.league.country).toBe('Argentina');
    expect(river.league.flag).toContain('ar.svg');
    expect(river.league.round).toBe('Clausura - 14');
    expect(river.status).toBe('live');
    expect(river.statusDetail).toBe('1st half');
    expect(river.homeScore).toBe(1);
    expect(river.awayScore).toBe(0);
    expect(river.homeBadge).toContain('riv.png');
  });

  it('sorts by kick-off so the soonest fixture leads', () => {
    const matches = normalizeV2Listing({ data: [v2UpcomingBlock, v2LiveBlock] }, 'football');
    expect(matches[0].startsAt).toBeLessThan(matches[1].startsAt!);
  });

  it('keeps a fixture with no score as "vs" rather than inventing 0-0', () => {
    const [, upcoming] = normalizeV2Listing({ data: [v2LiveBlock, v2UpcomingBlock] }, 'football');
    expect(upcoming.homeScore).toBeUndefined();
    expect(upcoming.awayScore).toBeUndefined();
  });

  it('reads the provider colour when it is real, and omits it when it is empty', () => {
    const payload = {
      data: [
        {
          league: { name: 'Liga' },
          matches: [
            {
              id: 'with-color',
              teams: {
                home: { name: 'A', color: '#1E40AF' },
                away: { name: 'B', color: '' },
              },
            },
          ],
        },
      ],
    };

    const [row] = normalizeV2Listing(payload, 'football');
    expect(row.homeColor).toBe('#1e40af');
    // Not `color: ''` — an empty string would reach the plate as a broken tint.
    expect(row.awayColor).toBeUndefined();
  });

  it('drops rows without both teams and de-duplicates ids', () => {
    const payload = {
      data: [
        {
          league: { name: 'Liga' },
          matches: [
            { id: 'a', teams: { home: { name: 'Only Home' } } },
            { id: 'b', teams: { home: { name: 'A' }, away: { name: 'B' } } },
            { id: 'b', teams: { home: { name: 'A' }, away: { name: 'B' } } },
          ],
        },
      ],
    };

    expect(normalizeV2Listing(payload, 'football').map((m) => m.id)).toEqual(['b']);
  });

  it('tolerates an empty or malformed payload', () => {
    expect(normalizeV2Listing({ data: [] }, 'football')).toEqual([]);
    expect(normalizeV2Listing(null, 'football')).toEqual([]);
  });
});

describe('normalizeV2Detail', () => {
  it('reads the feeds, venue and referee', () => {
    const detail = normalizeV2Detail(v2DetailPayload);

    expect(detail.feeds).toHaveLength(2);
    expect(detail.feeds[0].embedUrl).toContain('source=lola');
    expect(detail.feeds[0].hd).toBe(true);
    expect(detail.venue).toEqual({ stadium: 'El Monumental', city: 'Buenos Aires' });
    expect(detail.referee).toBe('Leandro Rey Hilfer');
  });

  it('uses the feed name when the provider sends no language', () => {
    // V2 sends the literal string "Unknown" for every feed on this plan.
    const detail = normalizeV2Detail(v2DetailPayload);
    expect(detail.feeds.map((feed) => feed.language)).toEqual(['Lola', 'Hdtv']);
  });

  it('drops feeds without a usable https embed URL and collapses duplicates', () => {
    const detail = normalizeV2Detail({
      data: {
        sources: [
          { streamNo: 1, language: 'English', embedUrl: 'https://a.test/1' },
          { streamNo: 2, language: 'English', embedUrl: 'https://a.test/1' },
          { streamNo: 3, language: 'English', embedUrl: 'javascript:alert(1)' },
          { streamNo: 4, language: 'English' },
        ],
      },
    });

    expect(detail.feeds).toHaveLength(1);
  });

  it('orders feeds by stream number', () => {
    const detail = normalizeV2Detail({
      data: {
        sources: [
          { streamNo: 3, embedUrl: 'https://a.test/3' },
          { streamNo: 1, embedUrl: 'https://a.test/1' },
        ],
      },
    });

    expect(detail.feeds.map((f) => f.streamNo)).toEqual([1, 3]);
  });

  it('returns an empty detail for a payload with no sources', () => {
    expect(normalizeV2Detail({ data: {} }).feeds).toEqual([]);
    expect(normalizeV2Detail(null).feeds).toEqual([]);
  });
});

describe('normalizeV1Listing', () => {
  const now = 1_800_000_000_000;

  it('maps a row to the shared card shape', () => {
    const [match] = normalizeV1Listing({ data: [{ ...v1Row, date: now - 600_000 }] }, now);

    expect(match.source).toBe('v1');
    expect(match.homeTeam).toBe('Barcelona');
    expect(match.popular).toBe(true);
    // V1 sends no competition with a listing row.
    expect(match.league.name).toBe('Broadcasts');
  });

  it('infers status from the kick-off, because V1 has none', () => {
    expect(normalizeV1Listing({ data: [{ ...v1Row, date: now - 600_000 }] }, now)[0].status).toBe('live');
    expect(normalizeV1Listing({ data: [{ ...v1Row, date: now + 600_000 }] }, now)[0].status).toBe('upcoming');
    // Started five hours ago: it is over, and saying "live" would be a lie.
    expect(normalizeV1Listing({ data: [{ ...v1Row, date: now - 5 * 3600_000 }] }, now)[0].status).toBe(
      'finished',
    );
  });

  it('deduplicates, and drops rows with neither teams nor a title', () => {
    const payload = {
      data: [v1Row, v1Row, { ...v1Row, id: 'x', title: '', teams: { home: { name: 'Solo' } } }],
    };
    expect(normalizeV1Listing(payload, now)).toHaveLength(1);
  });

  // Tennis, cricket, golf, darts and rugby return *only* rows like this — a
  // channel name and no teams. Dropping them emptied five of fifteen categories.
  it('keeps a row with no teams as a channel', () => {
    const [channel] = normalizeV1Listing(
      { data: [{ id: 'ppv-fox-cricket', title: 'Fox Cricket', category: 'cricket', date: -3_600_000, teams: { home: { name: null }, away: { name: null } } }] },
      now,
    );

    expect(channel.kind).toBe('channel');
    expect(channel.title).toBe('Fox Cricket');
    expect(channel.homeTeam).toBeUndefined();
    expect(channel.status).toBe('live');
  });

  it('treats date 0 as a 24/7 channel that is always live', () => {
    const [channel] = normalizeV1Listing(
      { data: [{ id: 'ppv-sky-sports-golf', title: 'Sky Sports Golf', category: 'golf', date: 0 }] },
      now,
    );

    expect(channel.kind).toBe('channel');
    expect(channel.status).toBe('live');
    // A channel that never starts never finishes either.
    expect(normalizeV1Listing({ data: [{ id: 'g', title: 'Golf', date: 0 }] }, now)[0].status).toBe('live');
  });

  it('still schedules a channel that has a future start', () => {
    const [event] = normalizeV1Listing(
      { data: [{ id: 'darts-1', title: '2026 European Championship | Day 4 S2', category: 'darts', date: now + 3_600_000 }] },
      now,
    );

    expect(event.kind).toBe('channel');
    expect(event.status).toBe('upcoming');
  });

  it('marks a fixture with two teams as a fixture', () => {
    const [match] = normalizeV1Listing({ data: [v1Row] }, now);
    expect(match.kind).toBe('fixture');
  });
});

describe('normalizeV1Detail', () => {
  it('reads sources from the V1 envelope', () => {
    const detail = normalizeV1Detail({
      success: true,
      data: {
        sources: [
          { streamNo: 1, language: 'English - ESPN+', hd: true, source: 'admin', embedUrl: 'https://e.test/1' },
        ],
      },
    });

    expect(detail.feeds).toHaveLength(1);
    expect(detail.feeds[0].language).toBe('English - ESPN+');
  });
});

describe('feedLabel', () => {
  it('prefers a real language, falls back to the feed name', () => {
    expect(feedLabel('English - ESPN+', 'lola')).toBe('English - ESPN+');
    expect(feedLabel('Unknown', 'lola')).toBe('Lola');
    expect(feedLabel(undefined, 'hdtv')).toBe('Hdtv');
    expect(feedLabel('', '')).toBe('Feed');
  });
});

describe('formatViewers', () => {
  it('keeps small counts exact and abbreviates large ones', () => {
    expect(formatViewers(0)).toBe('0');
    expect(formatViewers(751)).toBe('751');
    expect(formatViewers(9952)).toBe('9.9k');
    expect(formatViewers(138489)).toBe('138k');
    expect(formatViewers(2_400_000)).toBe('2.4M');
    expect(formatViewers(Number.NaN)).toBe('0');
  });
});

describe('normalizeSportSrcCategories', () => {
  it('maps and de-duplicates the sports list', () => {
    const payload = {
      success: true,
      data: [
        { id: 'football', name: 'Football' },
        { id: 'football', name: 'Football' },
        { name: 'No id' },
      ],
    };

    expect(normalizeSportSrcCategories(payload)).toEqual([{ id: 'football', name: 'Football' }]);
  });
});

describe('utcDayKey', () => {
  it('buckets by the provider’s UTC day, not the local one', () => {
    // 23:00Z is the 26th for the provider even where it is already the 27th
    // locally, and the filter is applied on the provider's day.
    expect(utcDayKey(Date.UTC(2026, 9, 26, 23, 0))).toBe('2026-10-26');
    expect(utcDayKey(Date.UTC(2026, 9, 27, 0, 0))).toBe('2026-10-27');
    expect(utcDayKey(Date.UTC(2026, 0, 1, 0, 0))).toBe('2026-01-01');
  });

  it('returns an empty string rather than inventing a date', () => {
    expect(utcDayKey(Number.NaN)).toBe('');
  });
});

describe('readMatchday', () => {
  it('accepts a real calendar day', () => {
    expect(readMatchday('2026-10-27')).toBe('2026-10-27');
    expect(readMatchday(' 2026-02-28 ')).toBe('2026-02-28');
  });

  it('rejects anything that is not a date', () => {
    // A regex match is not a date: both of these pass the shape test.
    expect(readMatchday('2026-02-31')).toBeUndefined();
    expect(readMatchday('2026-13-01')).toBeUndefined();
    expect(readMatchday('27-10-2026')).toBeUndefined();
    expect(readMatchday('2026-10-27T00:00:00Z')).toBeUndefined();
    expect(readMatchday('')).toBeUndefined();
    expect(readMatchday(undefined)).toBeUndefined();
  });

  it('accepts a leap day only in a leap year', () => {
    expect(readMatchday('2028-02-29')).toBe('2028-02-29');
    expect(readMatchday('2028-02-30')).toBeUndefined();
  });
});

describe('upcomingMatchdays', () => {
  it('offers today and the following days of the publication window', () => {
    const days = upcomingMatchdays(Date.UTC(2026, 9, 26, 15, 0));

    expect(days).toEqual(['2026-10-26', '2026-10-27', '2026-10-28', '2026-10-29']);
    expect(days).toHaveLength(SPORTSRC_UPCOMING_WINDOW_DAYS);
  });

  it('rolls over a month and a year boundary', () => {
    expect(upcomingMatchdays(Date.UTC(2026, 11, 30, 12, 0))).toEqual([
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
    ]);
  });
});

describe('isOnMatchday', () => {
  const base = { id: 'm', kind: 'fixture' as const, source: 'v1' as const, sport: 'football', title: 't', league: { name: 'L' }, status: 'upcoming' as const, popular: false };

  it('compares the row’s UTC day with the requested one', () => {
    const match = { ...base, startsAt: Date.UTC(2026, 9, 27, 18, 0) };

    expect(isOnMatchday(match, '2026-10-27')).toBe(true);
    expect(isOnMatchday(match, '2026-10-28')).toBe(false);
  });

  it('counts a 24/7 channel on every day, because it is on every day', () => {
    expect(isOnMatchday(base, '2026-10-29')).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Fetching
// ---------------------------------------------------------------------------

const isProxy = (url: string) => url.includes('/functions/v1/sportsrc');
const isV1 = (url: string) => url.startsWith('https://api.sportsrc.org/') && url.includes('data=');

function jsonResponse(body: unknown, status = 200) {
  return Promise.resolve(
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
  );
}

/** Route the proxy and the keyless endpoint; records every URL and header. */
function stubSources(options: {
  proxy?: () => Promise<Response>;
  v1?: () => Promise<Response>;
}) {
  const calls: Array<{ url: string; headers: Record<string, string> }> = [];

  vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, headers: (init?.headers ?? {}) as Record<string, string> });

    if (isProxy(url)) {
      return options.proxy ? options.proxy() : jsonResponse({ success: true, data: [] });
    }
    if (isV1(url)) {
      return options.v1 ? options.v1() : jsonResponse({ success: true, data: [] });
    }
    return jsonResponse({ success: false, error: 'unexpected url' }, 404);
  });

  return calls;
}

describe('loadBroadcastListing', () => {
  it('reads V2 through the proxy with the anon key attached', async () => {
    const calls = stubSources({
      proxy: () => jsonResponse({ success: true, data: [v2LiveBlock] }),
    });

    const listing = await loadBroadcastListing('football', 'inprogress');

    expect(listing.degraded).toBe(false);
    expect(listing.matches).toHaveLength(1);
    expect(listing.matches[0].source).toBe('v2');

    const proxyCall = calls.find((call) => isProxy(call.url))!;
    expect(proxyCall.url).toContain('type=matches');
    expect(proxyCall.url).toContain('sport=football');
    expect(proxyCall.url).toContain('status=inprogress');
    // The edge function is deployed with verify_jwt, so it needs the anon key.
    expect(proxyCall.headers.Authorization).toMatch(/^Bearer /);
    // …and the provider key must never appear on the client side.
    expect(proxyCall.url).not.toContain('X-API-KEY');
  });

  it('falls back to the keyless list when the proxy is out of allowance', async () => {
    const calls = stubSources({
      proxy: () => jsonResponse({ success: false, error: "allowance exhausted" }, 429),
      v1: () => jsonResponse({ success: true, data: [v1Row] }),
    });

    const listing = await loadBroadcastListing('football', 'inprogress');

    expect(listing.degraded).toBe(true);
    expect(listing.reason).toMatch(/allowance/i);
    // The fallback list really is the card on the page, and it says so.
    expect(listing.matches).toHaveLength(1);
    expect(listing.matches[0].source).toBe('v1');
    expect(calls.filter((call) => isV1(call.url))).toHaveLength(1);
  });

  it('narrows the fallback list to the requested status', async () => {
    const now = Date.now();
    stubSources({
      proxy: () => jsonResponse({ success: false, error: 'down' }, 502),
      v1: () =>
        jsonResponse({
          success: true,
          data: [
            { ...v1Row, id: 'live-one', date: now - 600_000 },
            { ...v1Row, id: 'later-one', date: now + 600_000 },
          ],
        }),
    });

    const live = await loadBroadcastListing('football', 'inprogress');
    expect(live.matches.map((m) => m.id)).toEqual(['live-one']);
  });

  it('reports the V2 error when both sources are down', async () => {
    stubSources({
      proxy: () => jsonResponse({ success: false, error: 'allowance exhausted' }, 429),
      v1: () => Promise.reject(new TypeError('Failed to fetch')),
    });

    const error = await loadBroadcastListing('football', 'inprogress').catch((err) => err);
    expect(error).toBeInstanceOf(SportSrcError);
    // The first failure is the one the user is told about.
    expect(error.message).toMatch(/allowance/i);
  });

  it('caches a listing for five minutes instead of re-spending quota', async () => {
    const calls = stubSources({ proxy: () => jsonResponse({ success: true, data: [v2LiveBlock] }) });

    await loadBroadcastListing('football', 'inprogress', { now: 1_000_000 });
    await loadBroadcastListing('football', 'inprogress', { now: 1_000_000 + 60_000 });
    expect(calls.filter((call) => isProxy(call.url))).toHaveLength(1);

    await loadBroadcastListing('football', 'inprogress', { now: 1_000_000 + 6 * 60_000 });
    expect(calls.filter((call) => isProxy(call.url))).toHaveLength(2);
  });

  // V2 ignores `sport` and answers with football for everything, so no other
  // sport may be routed through it — the page would show football under a
  // Basketball heading.
  it('reads a non-football sport straight from the keyless list, never the proxy', async () => {
    const calls = stubSources({
      v1: () =>
        jsonResponse({
          success: true,
          data: [
            {
              id: 'philadelphia-76ers-vs-detroit-pistons-2601706',
              title: 'Philadelphia 76ers vs Detroit Pistons',
              category: 'basketball',
              date: Date.now() - 600_000,
              teams: { home: { name: 'Philadelphia 76ers' }, away: { name: 'Detroit Pistons' } },
            },
          ],
        }),
    });

    const listing = await loadBroadcastListing('basketball', 'inprogress');

    expect(calls.some((call) => isProxy(call.url))).toBe(false);
    const v1Call = calls.find((call) => isV1(call.url))!;
    expect(v1Call.url).toContain('category=basketball');
    expect(listing.matches[0].homeTeam).toBe('Philadelphia 76ers');
    // V1 is the intended source here, not a downgrade, so the page must not
    // apologise for it.
    expect(listing.degraded).toBe(false);
  });

  it('routes football through the proxy, which is the only sport V2 serves', async () => {
    const calls = stubSources({ proxy: () => jsonResponse({ success: true, data: [v2LiveBlock] }) });

    await loadBroadcastListing('football', 'inprogress');

    expect(calls.some((call) => isProxy(call.url))).toBe(true);
  });

  it('asks V2 for a specific matchday', async () => {
    const calls = stubSources({ proxy: () => jsonResponse({ success: true, data: [v2LiveBlock] }) });

    await loadBroadcastListing('football', 'upcoming', { date: '2026-10-28' });

    const proxyCall = calls.find((call) => isProxy(call.url))!;
    expect(proxyCall.url).toContain('type=matches');
    expect(proxyCall.url).toContain('date=2026-10-28');
  });

  it('never sends a live request with a date — live is live now', async () => {
    const calls = stubSources({ proxy: () => jsonResponse({ success: true, data: [v2LiveBlock] }) });

    await loadBroadcastListing('football', 'inprogress', { date: '2026-10-28' });

    expect(calls.find((call) => isProxy(call.url))!.url).not.toContain('date=');
  });

  it('caches each matchday separately, so day two still reaches the provider', async () => {
    const calls = stubSources({ proxy: () => jsonResponse({ success: true, data: [v2LiveBlock] }) });

    await loadBroadcastListing('football', 'upcoming', { date: '2026-10-27', now: 1_000_000 });
    await loadBroadcastListing('football', 'upcoming', { date: '2026-10-27', now: 1_000_100 });
    expect(calls.filter((call) => isProxy(call.url))).toHaveLength(1);

    await loadBroadcastListing('football', 'upcoming', { date: '2026-10-28', now: 1_000_200 });
    expect(calls.filter((call) => isProxy(call.url))).toHaveLength(2);
  });

  it('offers the four-day window for V2, which can answer for all of them', async () => {
    stubSources({ proxy: () => jsonResponse({ success: true, data: [v2LiveBlock] }) });

    const listing = await loadBroadcastListing('football', 'upcoming', {
      now: Date.UTC(2026, 9, 26, 15, 0),
    });

    expect(listing.days).toEqual(['2026-10-26', '2026-10-27', '2026-10-28', '2026-10-29']);
  });

  it('filters V1 rows by matchday instead of asking for one', async () => {
    const now = Date.UTC(2026, 9, 26, 12, 0);
    const calls = stubSources({
      v1: () =>
        jsonResponse({
          success: true,
          data: [
            { ...v1Row, category: 'basketball', id: 'day-one', date: Date.UTC(2026, 9, 26, 18, 0), teams: { home: { name: 'A' }, away: { name: 'B' } } },
            { ...v1Row, category: 'basketball', id: 'day-two', date: Date.UTC(2026, 9, 27, 18, 0), teams: { home: { name: 'C' }, away: { name: 'D' } } },
          ],
        }),
    });

    const listing = await loadBroadcastListing('basketball', 'upcoming', {
      date: '2026-10-27',
      now,
    });

    expect(listing.matches.map((m) => m.id)).toEqual(['day-two']);
    // V1 ignores `date=` entirely, so asking would only look like a filter.
    expect(calls[0].url).not.toContain('date=');
    expect(listing.days).toEqual(['2026-10-26', '2026-10-27']);
  });

  it('reuses one V1 fetch for every matchday, because the list is identical', async () => {
    const now = Date.UTC(2026, 9, 26, 12, 0);
    const calls = stubSources({
      v1: () =>
        jsonResponse({
          success: true,
          data: [{ ...v1Row, category: 'basketball', date: Date.UTC(2026, 9, 26, 18, 0) }],
        }),
    });

    await loadBroadcastListing('basketball', 'upcoming', { date: '2026-10-26', now });
    await loadBroadcastListing('basketball', 'upcoming', { date: '2026-10-27', now: now + 1000 });

    expect(calls).toHaveLength(1);
  });

  it('filters the V1 fallback by the requested day, so a chip never shows another day', async () => {
    const now = Date.UTC(2026, 9, 26, 12, 0);
    stubSources({
      proxy: () => jsonResponse({ success: false, error: 'allowance exhausted' }, 429),
      v1: () =>
        jsonResponse({
          success: true,
          data: [
            { ...v1Row, id: 'day-one', date: Date.UTC(2026, 9, 26, 18, 0), teams: { home: { name: 'A' }, away: { name: 'B' } } },
            { ...v1Row, id: 'day-two', date: Date.UTC(2026, 9, 27, 18, 0), teams: { home: { name: 'C' }, away: { name: 'D' } } },
          ],
        }),
    });

    const listing = await loadBroadcastListing('football', 'upcoming', { date: '2026-10-27', now });

    expect(listing.degraded).toBe(true);
    expect(listing.matches.map((m) => m.id)).toEqual(['day-two']);
  });

  it('caches live and upcoming separately', async () => {
    const calls = stubSources({ proxy: () => jsonResponse({ success: true, data: [v2LiveBlock] }) });

    await loadBroadcastListing('football', 'inprogress', { now: 1_000_000 });
    await loadBroadcastListing('football', 'upcoming', { now: 1_000_000 });

    expect(calls.filter((call) => isProxy(call.url))).toHaveLength(2);
  });
});

describe('loadBroadcastDetail', () => {
  it('fetches a V2 fixture through the proxy', async () => {
    const calls = stubSources({ proxy: () => jsonResponse(v2DetailPayload) });

    const detail = await loadBroadcastDetail({
      id: 'river-plate-racing-club-ZjoxNDkzMjA2',
      source: 'v2',
      sport: 'football',
    });

    expect(detail.feeds).toHaveLength(2);
    expect(detail.venue?.stadium).toBe('El Monumental');

    const proxyCall = calls.find((call) => isProxy(call.url))!;
    expect(proxyCall.url).toContain('type=detail');
    expect(proxyCall.url).toContain('id=river-plate-racing-club-ZjoxNDkzMjA2');
  });

  it('fetches a V1 fixture from the keyless endpoint — ids are not interchangeable', async () => {
    const calls = stubSources({
      v1: () => jsonResponse({ success: true, data: { sources: [{ streamNo: 1, embedUrl: 'https://e.test/1' }] } }),
    });

    const detail = await loadBroadcastDetail({
      id: 'barcelona-vs-real-madrid-2506259',
      source: 'v1',
      sport: 'football',
    });

    expect(detail.feeds).toHaveLength(1);
    expect(calls.some((call) => isProxy(call.url))).toBe(false);
    expect(calls[0].url).toContain('data=detail');
    expect(calls[0].url).toContain('id=barcelona-vs-real-madrid-2506259');
  });

  it('caches a detail for ten minutes', async () => {
    const calls = stubSources({ proxy: () => jsonResponse(v2DetailPayload) });
    const match = { id: 'm-1', source: 'v2' as const, sport: 'football' };

    await loadBroadcastDetail(match, { now: 1_000_000 });
    await loadBroadcastDetail(match, { now: 1_000_000 + 9 * 60_000 });
    expect(calls).toHaveLength(1);

    await loadBroadcastDetail(match, { now: 1_000_000 + 11 * 60_000 });
    expect(calls).toHaveLength(2);
  });

  it('classifies a dead connection as network', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')));

    const error = await loadBroadcastDetail({ id: 'm-1', source: 'v2', sport: 'football' }).catch(
      (err) => err,
    );
    expect(error).toBeInstanceOf(SportSrcError);
    expect(error.kind).toBe('network');
  });
});

describe('loadSportSrcCategories', () => {
  it('falls back to the shipped list so navigation never disappears', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')));

    const categories = await loadSportSrcCategories();
    expect(categories).toHaveLength(SPORTSRC_FALLBACK_CATEGORIES.length);
    expect(categories[0].id).toBe('football');
  });

  it('uses the provider list when it answers', async () => {
    vi.stubGlobal('fetch', () =>
      jsonResponse({ success: true, data: [{ id: 'hockey', name: 'Hockey' }] }),
    );

    expect(await loadSportSrcCategories()).toEqual([{ id: 'hockey', name: 'Hockey' }]);
  });
});

describe('the detail payload carries the fixture row', () => {
  it('rebuilds the V1 row so a cold link can render a header', () => {
    const detail = normalizeV1Detail({
      success: true,
      data: {
        id: 'river-plate-racing-club-2506259',
        title: 'River Plate vs Racing Club',
        category: 'basketball',
        date: Date.now() - 600_000,
        poster: 'https://sportsrc.org/p/riv.webp',
        teams: {
          home: { name: 'River Plate', badge: 'https://img.sportsrc.org/riv.png' },
          away: { name: 'Racing Club', badge: 'https://img.sportsrc.org/rac.png' },
        },
        sources: [{ streamNo: 1, language: 'English', hd: true, embedUrl: 'https://e.test/1' }],
      },
    });

    expect(detail.feeds).toHaveLength(1);
    expect(detail.match?.title).toBe('River Plate vs Racing Club');
    expect(detail.match?.source).toBe('v1');
    // V1 states the sport as `category`; it is also what must be sent back to
    // fetch this fixture, which is why it travels in the URL.
    expect(detail.match?.sport).toBe('basketball');
    expect(detail.match?.homeBadge).toBe('https://img.sportsrc.org/riv.png');
    expect(detail.match?.poster).toBe('https://sportsrc.org/p/riv.webp');
    expect(detail.match?.startsAt).toBeGreaterThan(0);
  });

  it('rebuilds the V2 row from match_info, league and score included', () => {
    const detail = normalizeV2Detail({
      data: {
        sources: [
          { streamNo: 1, language: 'English - Lola', hd: true, embedUrl: 'https://e.test/1' },
        ],
        match_info: {
          id: 'river-plate-racing-club-Zjox',
          title: 'River Plate vs Racing Club',
          status: 'inprogress',
          status_detail: '1st half',
          timestamp: Date.now() - 600_000,
          score: { current: { home: 2, away: 1 } },
          teams: {
            home: { name: 'River Plate', badge: 'https://img/riv.png', color: '' },
            away: { name: 'Racing Club', badge: 'https://img/rac.png', color: '' },
          },
          league: { name: 'Liga Profesional Argentina', round: 'Clausura - 14' },
        },
      },
    });

    expect(detail.match?.league.name).toBe('Liga Profesional Argentina');
    expect(detail.match?.league.round).toBe('Clausura - 14');
    expect(detail.match?.status).toBe('live');
    expect(detail.match?.homeScore).toBe(2);
    expect(detail.match?.awayScore).toBe(1);
    // V2 serves football only, so that is the default the page can rely on.
    expect(detail.match?.sport).toBe('football');
  });

  it('keeps the header when the competition arrives as a bare string', () => {
    const detail = normalizeV2Detail({
      data: {
        sources: [],
        match_info: {
          id: 'x',
          title: 'A vs B',
          teams: { home: { name: 'A' }, away: { name: 'B' } },
          league: 'Serie A',
        },
      },
    });

    expect(detail.match?.league.name).toBe('Serie A');
  });

  it('omits the row when the payload has none instead of inventing one', () => {
    expect(normalizeV1Detail({ data: { sources: [] } }).match).toBeUndefined();
    expect(normalizeV2Detail({ data: { sources: [] } }).match).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// V3.5 — signed embed links and locked leagues
//
// Probed live 2026-12-15 through the deployed proxy: `sources[].embedUrl` is a
// signed link with an `expiresAt` deadline (unix seconds, ~5 minutes to OPEN),
// and on a free plan a league outside the 20 free competitions arrives with
// `league.locked: true` in the listing and `embedUrl: ""`, no `expiresAt`, in
// the detail — fixture, score and status intact.
// ---------------------------------------------------------------------------

describe('V3.5 locked leagues and signed links', () => {
  const now = 1_797_346_000_000; // 2026-12-15T14:46:40Z

  it('reads league.locked only when the provider says true', () => {
    const payload = {
      data: [
        {
          league: { name: 'Premier League', country: 'Jamaica', locked: true },
          matches: [
            {
              id: 'jpl-1',
              title: 'A vs B',
              status: 'inprogress',
              score: { current: { home: 1, away: 0 }, display: '1 - 0' },
              teams: { home: { name: 'A' }, away: { name: 'B' } },
            },
          ],
        },
        {
          league: { name: 'Serie A', country: 'Italy' },
          matches: [{ id: 'sa-1', teams: { home: { name: 'C' }, away: { name: 'D' } } }],
        },
      ],
    };

    const matches = normalizeV2Listing(payload, 'football');
    // The locked fixture is kept in full — the provider asks for it to be
    // rendered, just with no play affordance.
    expect(matches.find((m) => m.id === 'jpl-1')!.league.locked).toBe(true);
    expect(matches.find((m) => m.id === 'jpl-1')!.homeScore).toBe(1);
    // Absent means playable; the field must not be invented as false.
    expect(matches.find((m) => m.id === 'sa-1')!.league.locked).toBeUndefined();
  });

  it('reads the numeric score from score.current, and falls back to score.display', () => {
    const payload = {
      data: [
        {
          league: { name: 'Liga' },
          matches: [
            {
              id: 'display-only',
              teams: { home: { name: 'A' }, away: { name: 'B' } },
              score: { current: { home: null, away: null }, display: '2 - 1' },
            },
            {
              id: 'not-started',
              teams: { home: { name: 'C' }, away: { name: 'D' } },
              score: { current: { home: null, away: null }, display: '- - -' },
            },
          ],
        },
      ],
    };

    const [displayOnly, notStarted] = normalizeV2Listing(payload, 'football');
    expect(displayOnly.homeScore).toBe(2);
    expect(displayOnly.awayScore).toBe(1);
    // "- - -" is the provider's own empty scoreline: no invented 0-0.
    expect(notStarted.homeScore).toBeUndefined();
    expect(notStarted.awayScore).toBeUndefined();
  });

  it('keeps expiresAt (unix seconds) on a signed feed as epoch ms', () => {
    const detail = normalizeV2Detail({
      data: {
        sources: [
          {
            id: 'stream-1',
            streamNo: 1,
            language: 'Unknown',
            hd: true,
            source: 'PPV',
            embedUrl: 'https://football77.org/embed-v3/?id=a&exp=' + (Math.floor(now / 1000) + 300),
            expiresAt: Math.floor(now / 1000) + 300,
          },
        ],
      },
    });

    expect(detail.feeds).toHaveLength(1);
    expect(detail.feeds[0].expiresAt).toBe((Math.floor(now / 1000) + 300) * 1000);
    expect(detail.locked).toBeUndefined();
  });

  it('reports a locked league instead of an empty feed list when every embedUrl is blank', () => {
    // The exact free-plan locked detail shape, probed 2026-12-15: sources has
    // the same length, embedUrl is "", expiresAt is absent, league.locked true.
    const detail = normalizeV2Detail({
      data: {
        match_info: {
          id: 'monza-u20-empoli-u20-1',
          title: 'Monza U20 vs Empoli U20',
          status: 'notstarted',
          status_detail: 'Not started',
          score: { current: { home: null, away: null }, display: '- - -' },
          teams: { home: { name: 'Monza U20' }, away: { name: 'Empoli U20' } },
          league: { name: 'Campionato Primavera - 1', locked: true },
        },
        sources: [
          { id: 'stream-1', streamNo: 1, embedUrl: '', source: 'lola', hd: true, language: 'Unknown' },
        ],
      },
    });

    expect(detail.feeds).toEqual([]);
    expect(detail.locked).toBe(true);
    // The fixture row is intact, so the page still renders its header.
    expect(detail.match?.title).toBe('Monza U20 vs Empoli U20');
    expect(detail.match?.league.locked).toBe(true);
  });

  it('does not confuse a genuinely feed-less detail with a locked one', () => {
    expect(normalizeV2Detail({ data: { sources: [] } }).locked).toBeUndefined();
    expect(
      normalizeV2Detail({ data: { sources: [{ streamNo: 1, language: 'English' }] } }).locked,
    ).toBeUndefined();
  });

  it('knows when a signed link is no longer openable', () => {
    const ticket = now + 5 * 60_000;
    expect(isEmbedOpenable({ expiresAt: ticket }, now)).toBe(true);
    // Inside the one-minute safety margin: must be re-requested, not used.
    expect(isEmbedOpenable({ expiresAt: ticket }, ticket - 30_000)).toBe(false);
    expect(isEmbedOpenable({ expiresAt: ticket }, ticket + 1_000)).toBe(false);
    // Legacy V1 feeds carry no deadline and stay usable.
    expect(isEmbedOpenable({}, now)).toBe(true);
  });

  it('re-asks the proxy for a fresh ticket instead of serving a cached expired detail', async () => {
    const expiry = Math.floor((now + 5 * 60_000) / 1000);
    const first = {
      success: true,
      data: {
        match_info: {
          id: 'm-2',
          title: 'A vs B',
          teams: { home: { name: 'A' }, away: { name: 'B' } },
        },
        sources: [
          {
            id: 'stream-1',
            streamNo: 1,
            language: 'English',
            hd: true,
            source: 'lola',
            embedUrl: 'https://e.test/old-ticket',
            expiresAt: expiry,
          },
        ],
      },
    };
    const second = {
      ...first,
      data: {
        ...first.data,
        sources: [
          {
            ...first.data.sources[0],
            embedUrl: 'https://e.test/new-ticket',
            expiresAt: expiry + 600,
          },
        ],
      },
    };

    const calls = stubSources({
      proxy: () => jsonResponse(calls.length > 1 ? second : first),
    });
    const match = { id: 'm-2', source: 'v2' as const, sport: 'football' };

    const before = await loadBroadcastDetail(match, { now });
    expect(before.feeds[0].embedUrl).toBe('https://e.test/old-ticket');

    // Three minutes later the ticket has two minutes left: still inside the
    // opening window, so the cache is used.
    const cached = await loadBroadcastDetail(match, { now: now + 3 * 60_000 });
    expect(cached.feeds[0].embedUrl).toBe('https://e.test/old-ticket');
    expect(calls).toHaveLength(1);

    // Four and a half minutes in, the ticket is inside the safety margin: the
    // proxy is asked again rather than handing the viewer a dying link.
    const fresh = await loadBroadcastDetail(match, { now: now + 4 * 60_000 + 30_000 });
    expect(fresh.feeds[0].embedUrl).toBe('https://e.test/new-ticket');
    expect(calls).toHaveLength(2);
  });
});
