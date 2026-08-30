/** Turn API odds (number, string, or bookmaker object) into a decimal string. */

function pickKeys(pick?: string): string[] {
  const p = (pick || '').toLowerCase();
  if (!p) return [];
  if (/\bhome\b|\b1\b|home win/.test(p)) return ['1', 'home', 'home_win', 'homeWin'];
  if (/\baway\b|\b2\b|away win/.test(p)) return ['2', 'away', 'away_win', 'awayWin'];
  if (/\bdraw\b|\bx\b/.test(p)) return ['X', 'x', 'draw'];
  return [];
}

function asDecimal(n: number): string | null {
  if (!Number.isFinite(n) || n <= 0) return null;
  return n.toFixed(2);
}

export function formatOdds(value: unknown, pick?: string): string {
  if (value == null || value === '') return '—';

  if (typeof value === 'number') {
    return asDecimal(value) ?? '—';
  }

  if (typeof value === 'string') {
    if (value.includes('[object')) return '—';
    const n = parseFloat(value.replace(',', '.'));
    return asDecimal(n) ?? (value.trim() || '—');
  }

  if (Array.isArray(value)) {
    for (const item of value) {
      const formatted = formatOdds(item, pick);
      if (formatted !== '—') return formatted;
    }
    return '—';
  }

  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const keys = [
      ...pickKeys(pick),
      'avg',
      'avg_odds',
      'average',
      'odd',
      'odds',
      'value',
      'price',
      'decimal',
      '1',
      'X',
      'x',
      '2',
      'home',
      'draw',
      'away',
    ];

    const seen = new Set<string>();
    for (const key of keys) {
      if (seen.has(key) || !(key in obj)) continue;
      seen.add(key);
      const formatted = formatOdds(obj[key], pick);
      if (formatted !== '—') return formatted;
    }

    for (const nested of Object.values(obj)) {
      const formatted = formatOdds(nested, pick);
      if (formatted !== '—') return formatted;
    }
  }

  return '—';
}

export function parseOddsNumber(value: unknown, pick?: string): number {
  const n = parseFloat(formatOdds(value, pick));
  return Number.isFinite(n) ? n : 0;
}
