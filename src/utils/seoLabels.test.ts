import { describe, expect, it } from 'vitest';
import { breadcrumbLabel } from './seoLabels';

/**
 * Breadcrumb labels are small, visible and machine-generated, which is exactly
 * the combination that ships wrong: both breadcrumb builders title-cased the
 * URL, so `/nfl-scores` published "Nfl Scores" — a proper noun rendered as a
 * typo — and Google can print a breadcrumb in place of the URL line.
 */
describe('breadcrumbLabel', () => {
  it('keeps the league initialisms that make up most of the site’s URLs', () => {
    expect(breadcrumbLabel('nfl-scores')).toBe('NFL Scores');
    expect(breadcrumbLabel('nba-scores')).toBe('NBA Scores');
    expect(breadcrumbLabel('nhl-scores')).toBe('NHL Scores');
    expect(breadcrumbLabel('mlb-scores')).toBe('MLB Scores');
    expect(breadcrumbLabel('wnba-scores')).toBe('WNBA Scores');
  });

  it('handles the rest of the catalogue the same way', () => {
    expect(breadcrumbLabel('f1-scores')).toBe('F1 Scores');
    expect(breadcrumbLabel('mma-scores')).toBe('MMA Scores');
    expect(breadcrumbLabel('ucl-live-scores')).toBe('UCL Live Scores');
  });

  it('title-cases ordinary segments', () => {
    expect(breadcrumbLabel('arsenal')).toBe('Arsenal');
    expect(breadcrumbLabel('premier-league-table')).toBe('Premier League Table');
    expect(breadcrumbLabel('basketball')).toBe('Basketball');
  });

  it('does not uppercase a word that merely contains an acronym', () => {
    // "nbas" is not an initialism; only an exact match may be shouted.
    expect(breadcrumbLabel('nfls')).toBe('Nfls');
    expect(breadcrumbLabel('football')).toBe('Football');
  });

  it('returns nothing for a segment with no words in it', () => {
    expect(breadcrumbLabel('')).toBe('');
    expect(breadcrumbLabel('   ')).toBe('');
    expect(breadcrumbLabel('---')).toBe('');
  });
});
