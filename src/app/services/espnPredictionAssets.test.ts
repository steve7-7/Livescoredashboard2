import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearLeagueMetaCache } from './espnLeagueMeta';
import { clearTeamsCache } from './espnTeams';
import { attachPredictionAssets } from './espnPredictionAssets';
import { clearCrestMemory } from './teamCrest';

afterEach(() => {
  vi.unstubAllGlobals();
  clearCrestMemory();
  localStorage.clear();
  clearLeagueMetaCache();
  clearTeamsCache();
});

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

const PRED = {
  homeTeam: 'Arsenal',
  awayTeam: 'Chelsea',
  league: 'Premier League',
  homeLogo: 'https://ui-avatars.com/?name=Arsenal',
  awayLogo: 'https://ui-avatars.com/?name=Chelsea',
};

function stubEspn() {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/teams')) {
        return json({
          sports: [
            {
              leagues: [
                {
                  teams: [
                    {
                      team: {
                        id: '359',
                        displayName: 'Arsenal',
                        shortDisplayName: 'Arsenal',
                        abbreviation: 'ARS',
                        logos: [{ href: 'https://a.espncdn.com/arsenal.png' }],
                      },
                    },
                    {
                      team: {
                        id: '363',
                        displayName: 'Chelsea',
                        shortDisplayName: 'Chelsea',
                        abbreviation: 'CHE',
                        logos: [{ href: 'https://a.espncdn.com/chelsea.png' }],
                      },
                    },
                  ],
                },
              ],
            },
          ],
        });
      }
      return json({
        displayName: 'Premier League',
        season: { year: 2026 },
        country: { flag: { href: 'https://a.espncdn.com/eng.png' } },
        logos: [{ href: 'https://a.espncdn.com/epl.png' }],
      });
    }),
  );
}

describe('attachPredictionAssets', () => {
  it('replaces placeholder crests with ESPN artwork plus league art', async () => {
    stubEspn();
    const [enriched] = await attachPredictionAssets([{ ...PRED }]);
    expect(enriched.homeLogo).toBe('https://a.espncdn.com/arsenal.png');
    expect(enriched.awayLogo).toBe('https://a.espncdn.com/chelsea.png');
    expect(enriched.leagueLogo).toBe('https://a.espncdn.com/epl.png');
    // Country flag comes from flagcdn.com, not the ESPN image.
    expect(enriched.leagueFlag).toBe('https://flagcdn.com/w20/gb-eng.png');
  });

  it('falls back to the ESPN flag when flagcdn has no code for the league', async () => {
    stubEspn();
    // Finland is in the ESPN directory but not in the static country table.
    const [enriched] = await attachPredictionAssets([{ ...PRED, league: 'Finnish 1. Division' }]);
    expect(enriched.leagueFlag).toBe('https://a.espncdn.com/eng.png');
  });

  it('resolves the flagcdn flag for any league in the country table', async () => {
    stubEspn();
    // "Ligue 2" maps to France in the static table.
    const [enriched] = await attachPredictionAssets([{ ...PRED, league: 'Ligue 2' }]);
    expect(enriched.leagueFlag).toBe('https://flagcdn.com/w20/fr.png');
  });

  it('prefers a known club crest even when the league cannot be resolved', async () => {
    stubEspn();
    const [enriched] = await attachPredictionAssets([
      { ...PRED, league: 'Gibraltar Premier Division' },
    ]);
    // No ESPN directory for this league, but the static registry still knows
    // both clubs — a real crest beats a remote-initials placeholder.
    expect(enriched.homeLogo).not.toBe(PRED.homeLogo);
    expect(enriched.homeLogo).not.toContain('ui-avatars');
    expect(enriched.awayLogo).not.toContain('ui-avatars');
    expect(enriched.leagueLogo).toBeUndefined();
    expect(enriched.leagueFlag).toBeUndefined();
  });

  it('keeps the placeholder for a club nothing knows', async () => {
    stubEspn();
    const unknown = {
      homeTeam: 'Gibraltar United XI',
      awayTeam: 'Europa Point FC',
      league: 'Gibraltar Premier Division',
      homeLogo: 'https://ui-avatars.com/?name=Gibraltar+United+XI',
      awayLogo: 'https://ui-avatars.com/?name=Europa+Point+FC',
    };
    const [enriched] = await attachPredictionAssets([unknown]);
    expect(enriched.homeLogo).toBe(unknown.homeLogo);
    expect(enriched.awayLogo).toBe(unknown.awayLogo);
  });

  it('does not mutate the input predictions', async () => {
    stubEspn();
    const input = { ...PRED };
    await attachPredictionAssets([input]);
    expect(input.homeLogo).toBe(PRED.homeLogo);
  });
});

describe('crest stability across an ESPN failure', () => {
  it('keeps the crest resolved earlier when a later pass fails', async () => {
    // First pass: ESPN answers, so the cards get real crests and the urls are
    // remembered.
    stubEspn();
    const [first] = await attachPredictionAssets([{ ...PRED }]);
    expect(first.homeLogo).toBe('https://a.espncdn.com/arsenal.png');

    // ESPN goes away. Without the memory this pass would repaint the card with
    // its ui-avatars initials — the "crests are unstable" report.
    clearTeamsCache();
    clearLeagueMetaCache();
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('ENETUNREACH')));

    const [second] = await attachPredictionAssets([{ ...PRED }]);
    expect(second.homeLogo).toBe('https://a.espncdn.com/arsenal.png');
    expect(second.awayLogo).toBe('https://a.espncdn.com/chelsea.png');
  });

  it('uses the static registry when ESPN was never reachable', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('ENETUNREACH')));
    clearTeamsCache();
    clearLeagueMetaCache();

    const [enriched] = await attachPredictionAssets([{ ...PRED }]);
    // Arsenal and Chelsea are both team hubs, so their crests need no request.
    expect(enriched.homeLogo).toMatch(/a\.espncdn\.com/);
    expect(enriched.homeLogo).not.toContain('ui-avatars');
    expect(enriched.awayLogo).not.toContain('ui-avatars');
  });
});
