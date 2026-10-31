import { describe, expect, it } from 'vitest';
import { flagForCountry, flagUrl, getLeagueMeta } from './leagueMeta';

describe('getLeagueMeta', () => {
  it('maps English leagues to England', () => {
    for (const league of ['Premier League', 'English Championship', 'English League One', "Women's Super League"]) {
      const meta = getLeagueMeta(league);
      expect(meta.country, league).toBe('England');
      expect(meta.flagCodes, league).toEqual(['gb-eng']);
    }
  });

  it('orders specific competitions before generic substrings', () => {
    // "Austrian Bundesliga" contains "Bundesliga" but is not Germany.
    expect(getLeagueMeta('Austrian Bundesliga')).toEqual({ country: 'Austria', flagCodes: ['at'] });
    expect(getLeagueMeta('Bundesliga')).toEqual({ country: 'Germany', flagCodes: ['de'] });
    expect(getLeagueMeta('2. Bundesliga')).toEqual({ country: 'Germany', flagCodes: ['de'] });
  });

  it('maps UEFA competitions to Europe', () => {
    expect(getLeagueMeta('Champions League')).toEqual({ country: 'Europe', flagCodes: ['eu'] });
    expect(getLeagueMeta('Europa League')).toEqual({ country: 'Europe', flagCodes: ['eu'] });
  });

  it('gives the NHL both North American flags', () => {
    expect(getLeagueMeta('NHL')).toEqual({ country: 'USA & Canada', flagCodes: ['us', 'ca'] });
  });

  it('recognizes the full league names the live feed stamps on rows', () => {
    // ESPN scoreboards carry leagues[0].name ("National Football League"),
    // not the abbreviation seed rows use — both must resolve to the same flag.
    expect(getLeagueMeta('National Football League')).toEqual({ country: 'USA', flagCodes: ['us'] });
    expect(getLeagueMeta('National Basketball Association')).toEqual({ country: 'USA', flagCodes: ['us'] });
    expect(getLeagueMeta('National Hockey League')).toEqual({ country: 'USA & Canada', flagCodes: ['us', 'ca'] });
    expect(getLeagueMeta('Major League Baseball')).toEqual({ country: 'USA', flagCodes: ['us'] });
  });

  it('labels flag-less competitions without a flag', () => {
    expect(getLeagueMeta('Copa Libertadores').country).toBe('South America');
    expect(getLeagueMeta('Copa Libertadores').flagCodes).toEqual([]);
    expect(getLeagueMeta('ATP Finals').country).toBe('International');
    expect(getLeagueMeta('ATP Finals').flagCodes).toEqual([]);
  });

  it('returns unknown metadata for leagues it has never heard of', () => {
    expect(getLeagueMeta('Klingon Premier Division')).toEqual({ country: null, flagCodes: [] });
    expect(getLeagueMeta('')).toEqual({ country: null, flagCodes: [] });
  });
});

describe('flagUrl', () => {
  it('builds flagcdn URLs', () => {
    expect(flagUrl('gb-eng')).toBe('https://flagcdn.com/w40/gb-eng.png');
    expect(flagUrl('us', 80)).toBe('https://flagcdn.com/w80/us.png');
  });
});

describe('flagForCountry', () => {
  it('maps the country labels the prediction feeds publish', () => {
    expect(flagForCountry('Spain')).toBe('https://flagcdn.com/w20/es.png');
    expect(flagForCountry('  italy  ')).toBe('https://flagcdn.com/w20/it.png');
    expect(flagForCountry('USA')).toBe('https://flagcdn.com/w20/us.png');
    // Football rows name the Home Nations individually; `Intl.DisplayNames`
    // knows only the United Kingdom.
    expect(flagForCountry('England')).toBe('https://flagcdn.com/w20/gb-eng.png');
    expect(flagForCountry('Scotland')).toBe('https://flagcdn.com/w20/gb-sct.png');
  });

  it('returns nothing for labels that are not a country', () => {
    // These are competition scopes, not places — the caller falls back to the
    // league's own flag rather than badging them with something invented.
    expect(flagForCountry('International')).toBeUndefined();
    expect(flagForCountry('Europe')).toBeUndefined();
    expect(flagForCountry('')).toBeUndefined();
  });

  it('takes a width, matching flagUrl', () => {
    expect(flagForCountry('Spain', 40)).toBe(flagUrl('es'));
  });
});
