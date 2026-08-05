import { describe, expect, it } from 'vitest';
import {
  normalizeMatch,
  normalizeNewsArticle,
  normalizeTransfer,
  getTransferList,
  matchFallbackId,
  generateColorForTeam,
  ApiMatch,
} from './normalizers';

describe('normalizeMatch', () => {
  it('maps the nested allsports/API format (homeTeam objects, state.score)', () => {
    const raw: ApiMatch = {
      id: 42,
      league: { name: 'Premier League', logo: 'https://x/pl.png' },
      country: { name: 'England', logo: 'https://x/en.png' },
      homeTeam: { name: 'Arsenal', logo: 'https://x/ars.png' },
      awayTeam: { name: 'Chelsea', logo: 'https://x/che.png' },
      state: { score: { current: '2 - 1' }, description: '2nd Half', clock: 67 },
    };

    const match = normalizeMatch(raw);
    expect(match).not.toBeNull();
    expect(match!.id).toBe(42);
    expect(match!.homeTeam).toBe('Arsenal');
    expect(match!.awayTeam).toBe('Chelsea');
    expect(match!.homeScore).toBe(2);
    expect(match!.awayScore).toBe(1);
    expect(match!.league).toBe('Premier League');
    expect(match!.status).toBe('live');
    expect(match!.time).toBe("67'");
    expect(match!.homeLogo).toBe('https://x/ars.png');
    expect(match!.leagueLogo).toBe('https://x/pl.png');
    expect(match!.countryLogo).toBe('https://x/en.png');
  });

  it('maps the flat format (home_team/away_team, status strings)', () => {
    const raw: ApiMatch = {
      home_team: 'Bayern Munich',
      away_team: 'Dortmund',
      league: 'Bundesliga',
      home_score: '3',
      away_score: '1',
      status: 'Match Finished',
    };

    const match = normalizeMatch(raw);
    expect(match).not.toBeNull();
    expect(match!.status).toBe('final');
    expect(match!.time).toBe('FT');
    expect(match!.sport).toBe('soccer');
    expect(match!.homeAbbr).toBe('BAY');
  });

  it('detects sport from league name', () => {
    expect(normalizeMatch({ league: 'NBA' })!.sport).toBe('basketball');
    expect(normalizeMatch({ league: 'NFL' })!.sport).toBe('football');
    expect(normalizeMatch({ league: 'MLB' })!.sport).toBe('baseball');
    expect(normalizeMatch({ league: 'ATP Tour' })!.sport).toBe('tennis');
    expect(normalizeMatch({ league: 'Serie A' })!.sport).toBe('soccer');
  });

  it('handles halftime status and object status', () => {
    const raw: ApiMatch = { status: { ongoing: false, finished: false }, state: { description: 'Half Time' } };
    expect(normalizeMatch(raw)!.status).toBe('halftime');
  });

  it('produces a stable numeric fallback id when payload has none', () => {
    const a = normalizeMatch({ league: 'La Liga', home_team: 'Real Madrid', away_team: 'Barca' });
    const b = normalizeMatch({ league: 'La Liga', home_team: 'Real Madrid', away_team: 'Barca' });
    expect(a!.id).toBe(b!.id);
    expect(typeof a!.id).toBe('number');
    expect(matchFallbackId({ league: 'x', home_team: 'y', away_team: 'z' })).toBeGreaterThanOrEqual(0);
  });

  it('returns null on garbage input', () => {
    expect(normalizeMatch(null as unknown as ApiMatch)).toBeNull();
    expect(normalizeMatch({} as ApiMatch)).not.toBeNull(); // defaults, not a crash
  });

  it('generates deterministic team colors', () => {
    expect(generateColorForTeam('Arsenal')).toBe(generateColorForTeam('Arsenal'));
    expect(generateColorForTeam('Arsenal')).toMatch(/^#[0-9A-F]{6}$/i);
  });
});

describe('normalizeNewsArticle', () => {
  it('maps fields and relative time', () => {
    const article = normalizeNewsArticle(
      {
        title: 'Derby day drama',
        description: 'A wild finish at the Emirates.',
        source: 'ScoreHub News',
        league_name: 'Premier League',
        published_at: new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString(),
      },
      7
    );
    expect(article).not.toBeNull();
    expect(article!.id).toBe(8);
    expect(article!.title).toBe('Derby day drama');
    expect(article!.time).toBe('3h ago');
    expect(article!.category).toBe('Premier League');
  });

  it('falls back to defaults for sparse payloads', () => {
    const article = normalizeNewsArticle({}, 0);
    expect(article!.title).toBe('No title');
    expect(article!.excerpt).toBe('Read more...');
  });
});

describe('transfers', () => {
  it('extracts the array from envelopes', () => {
    const list = getTransferList({ response: [{ player: 'X' }] });
    expect(list).toHaveLength(1);
    expect(getTransferList([])).toEqual([]);
    expect(getTransferList(null)).toEqual([]);
  });

  it('normalizes a transfer with nested team objects', () => {
    const transfer = normalizeTransfer(
      {
        player: { name: 'Kylian Mbappe' },
        from: { name: 'PSG' },
        to: { name: 'Real Madrid' },
        fee: 'Free',
        id: 't1',
      },
      0
    );
    expect(transfer).not.toBeNull();
    expect(transfer!.player).toBe('Kylian Mbappe');
    expect(transfer!.from).toBe('PSG');
    expect(transfer!.to).toBe('Real Madrid');
  });

  it('skips entries without a player', () => {
    expect(normalizeTransfer({ fee: 'x' }, 0)).toBeNull();
  });
});
