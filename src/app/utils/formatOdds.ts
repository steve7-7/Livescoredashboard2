/** Classic 1X2 / double-chance keys from football-prediction-api. */
const MARKET_KEYS = ['1', 'X', '2', '1X', '12', 'X2'] as const;

function asDecimal(n: number): string | null {
  if (!Number.isFinite(n) || n <= 0) return null;
  return n.toFixed(2);
}

function lookup(obj: Record<string, unknown>, key: string): unknown {
  if (key in obj) return obj[key];
  const lower = key.toLowerCase();
  for (const [k, v] of Object.entries(obj)) {
    if (k.toLowerCase() === lower) return v;
  }
  return undefined;
}

function pickKeys(pick?: string): string[] {
  const p = (pick || '').trim();
  if (!p) return [];

  const exact = MARKET_KEYS.filter((k) => k.toLowerCase() === p.toLowerCase());
  if (exact.length) return [...exact];

  const lower = p.toLowerCase();
  if (lower === '1x' || lower.includes('home or draw') || lower.includes('double chance home')) {
    return ['1X', '1x'];
  }
  if (lower === 'x2' || lower.includes('away or draw') || lower.includes('draw or away')) {
    return ['X2', 'x2'];
  }
  if (lower === '12' || lower.includes('home or away') || lower.includes('either team')) {
    return ['12'];
  }
  if (/\bhome\b|home win|^1$/.test(lower)) return ['1', 'home', 'home_win', 'homeWin'];
  if (/\baway\b|away win|^2$/.test(lower)) return ['2', 'away', 'away_win', 'awayWin'];
  if (/\bdraw\b|^x$/.test(lower)) return ['X', 'x', 'draw'];
  return [p];
}

export function labelMarketPick(pick: string, homeTeam?: string, awayTeam?: string): string {
  const code = (pick || '').trim();
  const home = homeTeam || 'Home';
  const away = awayTeam || 'Away';
  switch (code.toUpperCase()) {
    case '1':
      return `${home} win`;
    case '2':
      return `${away} win`;
    case 'X':
      return 'Draw';
    case '1X':
      return `${home} or draw`;
    case 'X2':
      return `${away} or draw`;
    case '12':
      return `${home} or ${away}`;
    default:
      return pick || 'Match result';
  }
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
      ...MARKET_KEYS,
      'home',
      'draw',
      'away',
    ];

    const seen = new Set<string>();
    for (const key of keys) {
      const token = key.toLowerCase();
      if (seen.has(token)) continue;
      seen.add(token);
      const nested = lookup(obj, key);
      if (nested === undefined) continue;
      const formatted = formatOdds(nested, pick);
      if (formatted !== '—') return formatted;
    }

    for (const nested of Object.values(obj)) {
      if (nested && typeof nested === 'object' && !Array.isArray(nested)) continue;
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
