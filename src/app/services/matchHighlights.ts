import { LiveMatch } from '@/app/data/sportsData';
import { fetchEspnMatches } from '@/app/services/espnMatches';
import { projectId, publicAnonKey } from '/utils/supabase/info';

export interface HighlightVideo {
  title: string;
  url: string;
  thumbnail?: string;
  duration?: string;
  category?: string;
}

export interface FinishedMatch {
  id: string;
  homeTeam: string;
  awayTeam: string;
  league: string;
  homeScore?: number;
  awayScore?: number;
  finishedAt?: string;
  videos: HighlightVideo[];
}

/**
 * Map an ESPN final onto a highlights card. Videos start empty — the page
 * resolves them on demand (provider match first, per-match edge lookup on
 * play), so listing 40 finals costs no quota until the user presses play.
 */
export function liveMatchToFinished(m: LiveMatch): FinishedMatch {
  return {
    id: `espn-${m.espnLeagueSlug ?? m.league}-${m.espnEventId ?? m.id}`,
    homeTeam: m.homeTeam,
    awayTeam: m.awayTeam,
    league: m.league,
    homeScore: m.homeScore,
    awayScore: m.awayScore,
    finishedAt: m.kickoffAt,
    videos: [],
  };
}

/** Recent ESPN finals, newest first, capped so the grid stays usable. */
export async function fetchEspnFinishedMatches(limit = 40): Promise<FinishedMatch[]> {
  const { matches } = await fetchEspnMatches();
  return matches
    .filter((m) => m.status === 'final')
    .sort(
      (a, b) =>
        new Date(b.kickoffAt ?? 0).getTime() - new Date(a.kickoffAt ?? 0).getTime(),
    )
    .slice(0, limit)
    .map(liveMatchToFinished);
}

function norm(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * ESPN says "AFC Bournemouth", providers say "Bournemouth" — an exact match
 * misses, so one side containing the other (past a trivial length) counts.
 * Both legs must match; a single shared team name is not enough.
 */
function teamsMatch(aHome: string, aAway: string, bHome: string, bAway: string): boolean {
  const side = (x: string, y: string): boolean => {
    const nx = norm(x);
    const ny = norm(y);
    if (!nx || !ny) return false;
    return nx === ny || (nx.length > 3 && ny.includes(nx)) || (ny.length > 3 && nx.includes(ny));
  };
  return side(aHome, bHome) && side(aAway, bAway);
}

/**
 * Merge provider cards (which carry playable videos) into the ESPN finals
 * list. Each provider card attaches to at most one ESPN final; provider-only
 * matches are appended so nothing the provider knows is lost.
 */
export function mergeFinishedMatches(
  provider: FinishedMatch[],
  espn: FinishedMatch[],
): FinishedMatch[] {
  const used = new Set<number>();
  const merged = espn.map((e) => {
    const idx = provider.findIndex(
      (p, i) => !used.has(i) && teamsMatch(e.homeTeam, e.awayTeam, p.homeTeam, p.awayTeam),
    );
    if (idx === -1) return e;
    used.add(idx);
    const videos = [...provider[idx].videos, ...e.videos].filter((v) => v.url);
    return { ...e, videos };
  });
  for (let i = 0; i < provider.length; i += 1) {
    if (!used.has(i)) merged.push(provider[i]);
  }
  return merged;
}

interface ClipLike {
  title?: unknown;
  name?: unknown;
  url?: unknown;
  videoUrl?: unknown;
  embedUrl?: unknown;
  thumbnail?: unknown;
  image?: unknown;
  duration?: unknown;
  category?: unknown;
}

function text(v: unknown): string {
  return typeof v === 'string' ? v : '';
}

/**
 * Normalize per-match edge clips (`highlights[].url|videoUrl|embedUrl`) into
 * playable videos. Clips without any URL are dropped — the card falls back to
 * "No highlights yet" instead of a dead play button.
 */
export function clipsToVideos(clips: unknown): HighlightVideo[] {
  if (!Array.isArray(clips)) return [];
  const out: HighlightVideo[] = [];
  for (const c of clips as ClipLike[]) {
    if (!c || typeof c !== 'object') continue;
    const url = text(c.url) || text(c.videoUrl) || text(c.embedUrl);
    if (!url) continue;
    out.push({
      title: text(c.title) || text(c.name) || 'Match Highlights',
      url,
      thumbnail: text(c.thumbnail) || text(c.image) || undefined,
      duration: text(c.duration) || undefined,
      category: text(c.category) || undefined,
    });
  }
  return out;
}

/**
 * On-demand lookup for one finished match. The edge fuzzy-matches by team
 * names (the provider ignores unknown match ids), so ESPN-sourced cards
 * resolve exactly like provider cards. Never throws — resolves [] when the
 * provider has nothing yet.
 */
export async function fetchMatchHighlightVideos(match: FinishedMatch): Promise<HighlightVideo[]> {
  const qs = new URLSearchParams({ home: match.homeTeam, away: match.awayTeam });
  try {
    const res = await fetch(
      `https://${projectId}.supabase.co/functions/v1/make-server-ed1dd9fb/highlights/${encodeURIComponent(match.id)}?${qs.toString()}`,
      { headers: { Authorization: `Bearer ${publicAnonKey}` } },
    );
    if (!res.ok) return [];
    const data = (await res.json()) as { success?: boolean; highlights?: unknown };
    if (!data?.success) return [];
    return clipsToVideos(data.highlights);
  } catch {
    return [];
  }
}
