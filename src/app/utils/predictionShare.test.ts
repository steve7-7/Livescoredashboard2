import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Prediction } from '../data/mockData';
import {
  buildPredictionShareText,
  buildPredictionShareTitle,
  buildPredictionShareUrl,
  copyToClipboard,
  toIsoDate,
} from './predictionShare';

const PREDICTION: Prediction = {
  id: 'api-40838',
  homeTeam: 'Feyenoord',
  awayTeam: 'VVV-Venlo',
  homeLogo: '',
  awayLogo: '',
  league: 'Eredivisie',
  date: '2026-08-30T19:00:00Z',
  prediction: 'Feyenoord win',
  pickCode: '1',
  odds: '1.22',
  confidence: 54,
  isPremium: true,
  rationale: 'Market: classic · Federation: Worldwide.',
};

describe('prediction share helpers', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    // @ts-expect-error – tests may have attached a clipboard stub
    delete navigator.clipboard;
  });

  it('parses ISO dates and rejects junk', () => {
    expect(toIsoDate('2026-08-30T19:00:00Z')).toBe('2026-08-30');
    expect(toIsoDate(undefined)).toBeNull();
    expect(toIsoDate('not-a-date')).toBeNull();
  });

  it('builds a deep link pinned to the day and the card', () => {
    const url = buildPredictionShareUrl(PREDICTION);
    expect(url).toContain('/predictions?');
    expect(url).toContain('date=2026-08-30');
    expect(url).toContain('match=api-40838');
    // jsdom origin — the link must point at wherever the app is running
    expect(url.startsWith(window.location.origin)).toBe(true);
  });

  it('keeps a non-default market in the link but drops the default one', () => {
    expect(buildPredictionShareUrl({ ...PREDICTION, market: 'gg' })).toContain('market=gg');
    expect(buildPredictionShareUrl({ ...PREDICTION, market: 'classic' })).not.toContain('market=');
  });

  it('puts the pick and odds in the shared message', () => {
    const text = buildPredictionShareText(PREDICTION, { odds: '1.22' });
    expect(text).toContain('Feyenoord vs VVV-Venlo — Eredivisie');
    expect(text).toContain('Pick: Feyenoord win @ 1.22 · 54% confidence');
    expect(text).toContain(buildPredictionShareUrl(PREDICTION));
  });

  it('never leaks the selection of a locked pick', () => {
    const text = buildPredictionShareText(PREDICTION, { locked: true, odds: '1.22' });
    expect(text).toContain('Pick locked until kick-off');
    expect(text).not.toContain('Feyenoord win');
    expect(text).not.toContain('1.22');
  });

  it('titles the native share sheet after the fixture', () => {
    expect(buildPredictionShareTitle(PREDICTION)).toBe('Feyenoord vs VVV-Venlo — ScoreHub');
  });

  it('copies through the async clipboard when available', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });

    await expect(copyToClipboard('https://example.com/predictions')).resolves.toBe(true);
    expect(writeText).toHaveBeenCalledWith('https://example.com/predictions');
  });

  it('falls back to execCommand outside secure contexts and cleans up after itself', async () => {
    const execCommand = vi.fn().mockReturnValue(true);
    Object.defineProperty(document, 'execCommand', { value: execCommand, configurable: true });

    await expect(copyToClipboard('https://example.com/predictions')).resolves.toBe(true);
    expect(execCommand).toHaveBeenCalledWith('copy');
    // the scratch textarea must not survive the copy
    expect(document.querySelectorAll('textarea')).toHaveLength(0);

    // Restore the platform default. Reflect.deleteProperty is typed to accept
    // any key, so this needs no suppression comment that could go stale.
    Reflect.deleteProperty(document, 'execCommand');
  });

  it('reports failure instead of failing silently', async () => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: vi.fn().mockRejectedValue(new Error('denied')) },
      configurable: true,
    });

    await expect(copyToClipboard('https://example.com/predictions')).resolves.toBe(false);
  });
});
