// streams-live — the listing behind the Watch Live page.
//
// Why this exists
// ---------------
// The old listing lived in the `make-server-ed1dd9fb` monolith and passed the
// upstream payload through untouched. That upstream is a Sofascore-style event
// feed: on 24 Oct 2026 it returned **438 live events in 1.4 MB**, roughly
// 3.5 KB per event, almost all of it data the UI never reads — team colours,
// four-language `fieldTranslations`, `uniqueTournament` duplicating
// `tournament`, `season`, `changes`, `eventFilters`, `subTeams`, …
//
// This function keeps exactly the fields the stream cards use, drops the rest,
// and caches the result for 45 seconds so a burst of page loads costs the
// upstream provider one request instead of one per visitor. It is a separate
// function (rather than a new route on the monolith) so the listing can be
// deployed on its own without redeploying every other route alongside it.
//
// Contract — unchanged from `/streams/live`, so the client needs no reshaping:
//   GET /functions/v1/streams-live
//     200 { success: true, matches: [...], count, liveCount, streamLinksAvailable: true }
//     502 { error, details }                      upstream failed
//     503 { error, missing }                      no API key configured
//
// `matches` keeps the provider's shape (`homeTeam.name`, `status.type`,
// `customId`, `tournament.name`, …) — only trimmed. `customId`/`slug`/`id` are
// preserved because `/stream/:id` resolves those opaque ids, not the numeric
// scoreboard id.

const UPSTREAM = "https://football-live-stream-api.p.rapidapi.com/all-match";
const UPSTREAM_HOST = "football-live-stream-api.p.rapidapi.com";
const CACHE_TTL_MS = 45_000;
const API_KEY_NAME = "RAPIDAPI_FOOTBALL_LIVE_STREAM_KEY";

/**
 * How far ahead "coming up" reaches, and how many fixtures it carries.
 *
 * Six hours covers the rest of tonight's card; anything further out is noise on
 * a page about what is on now. The cap keeps the payload flat (≈440 B a row)
 * and stops a fixture list of thousands from crowding out the live cards.
 *
 * Links only appear close to kick-off, so these arrive as listing-only cards:
 * the page shows them with a kick-off time and no Watch button.
 */
export const UPCOMING_WINDOW_MS = 6 * 60 * 60 * 1000;
export const MAX_UPCOMING = 12;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
};

type Rec = Record<string, unknown>;

const asRec = (value: unknown): Rec | null =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Rec) : null;

// ─── Projection ──────────────────────────────────────────────────────────────

/**
 * Copy only scalar fields from `source`.
 *
 * Nested objects are dropped by design: every byte this feed wastes is nested
 * (translations, colour palettes, duplicated tournament refs). Returning
 * `undefined` for an empty result keeps absent blocks out of the payload
 * entirely rather than emitting `{}` 438 times.
 */
function pickScalars(source: unknown, keys: readonly string[]): Rec | undefined {
  const record = asRec(source);
  if (!record) return undefined;
  const out: Rec = {};
  for (const key of keys) {
    const value = record[key];
    if (value === undefined) continue;
    if (value === null || typeof value !== "object") out[key] = value;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/** `status.type` drives live/finished detection and `status.description` the clock. */
const STATUS_KEYS = ["code", "type", "description", "finished", "ongoing", "started", "live"] as const;
/** `currentPeriodStartTimestamp` is how the client derives the elapsed minute. */
const TIME_KEYS = ["currentPeriodStartTimestamp", "minute", "played", "periodStart"] as const;
/** `readName` in the client's normalizer looks at name/longName/shortName. */
const TEAM_KEYS = ["id", "name", "shortName", "longName", "nameCode"] as const;
const SCORE_KEYS = ["current", "display"] as const;

function projectTournament(source: unknown): Rec | undefined {
  const record = asRec(source);
  if (!record) return undefined;

  const tournament = pickScalars(record, ["id", "name", "slug"]);
  // The feed nests the competition twice (`tournament.uniqueTournament`); the
  // client's league reader accepts either, so keep whichever exists.
  const unique = pickScalars(record.uniqueTournament, ["id", "name", "slug"]);
  const category = pickScalars(record.category, ["id", "name", "slug", "flag"]);

  if (!tournament && !unique && !category) return undefined;
  return {
    ...(tournament ?? {}),
    ...(unique ? { uniqueTournament: unique } : {}),
    ...(category ? { category } : {}),
  };
}

/**
 * Trim one provider row to what the UI actually renders.
 *
 * Two shapes arrive here. The stream provider sends Sofascore-style events
 * (`homeTeam.name`, `status.type`, `customId`); the AllSports fallback sends
 * flat rows (`event_home_team`, `league_name`). Both are supported, and the
 * flat shape keeps every scalar so a provider we do not model still renders.
 */
export function projectEvent(raw: unknown): Rec | null {
  const record = asRec(raw);
  if (!record) return null;

  const isNestedShape = Boolean(asRec(record.homeTeam) ?? asRec(record.awayTeam));
  if (!isNestedShape) {
    // Flat shape: keep scalars, project the few nested objects the client can
    // read, drop everything else.
    const out: Rec = {};
    for (const [key, value] of Object.entries(record)) {
      if (value === null || typeof value !== "object") {
        out[key] = value;
        continue;
      }
      const nested = pickScalars(value, [
        "name",
        "slug",
        "logo",
        "image",
        "crest",
        "home",
        "away",
        "current",
        "display",
        "description",
        "type",
        "startTimestamp",
      ]);
      if (nested) out[key] = nested;
    }
    return out;
  }

  return {
    id: record.id,
    customId: record.customId ?? record.customID ?? record.streamId ?? record.stream_id,
    slug: record.slug,
    startTimestamp: record.startTimestamp ?? record.start_time,
    status: pickScalars(record.status, STATUS_KEYS),
    time: pickScalars(record.time, TIME_KEYS),
    homeTeam: pickScalars(record.homeTeam ?? record.home, TEAM_KEYS),
    awayTeam: pickScalars(record.awayTeam ?? record.away, TEAM_KEYS),
    homeScore: pickScalars(record.homeScore, SCORE_KEYS),
    awayScore: pickScalars(record.awayScore, SCORE_KEYS),
    tournament: projectTournament(record.tournament ?? record.league ?? record.uniqueTournament),
    season: pickScalars(record.season, ["year"]),
    roundInfo: pickScalars(record.roundInfo, ["round"]),
  };
}

/**
 * Is this row in play?
 *
 * Mirrors the client's status rules closely enough to filter the payload, and
 * is deliberately conservative: anything it cannot classify is treated as not
 * live, so a fixture never appears in the playable grid unless it is definitely
 * in play. Coming-up fixtures are found separately by `isUpcomingEvent`.
 */
export function isLiveEvent(raw: unknown): boolean {
  const record = asRec(raw);
  if (!record) return false;

  const status = asRec(record.status);
  if (status) {
    if (status.finished === true) return false;
    const type = String(status.type ?? "").toLowerCase();
    if (type === "inprogress" || type === "live") return true;
    if (status.ongoing === true || status.started === true || status.live === true) return true;
    const description = String(status.description ?? "").toLowerCase();
    if (/1st half|2nd half|first half|second half|half.?time|in.?play/.test(description)) return true;
    return false;
  }

  const flat = String(record.status ?? record.match_status ?? record.event_status ?? "").toLowerCase();
  if (/\b(finished|final|ended|full.?time)\b/.test(flat)) return false;
  return /live|in.?play|1h|2h|half/.test(flat);
}

/**
 * A fixture that has not started yet, close enough to kick-off to be worth
 * listing.
 *
 * Deliberately strict: it needs a parseable `startTimestamp` inside the window
 * and must not look live or finished. The provider sends unix seconds; a
 * millisecond value is guarded against because a 1000× mistake would put every
 * fixture in 1970 and silently empty the section.
 */
export function isUpcomingEvent(raw: unknown, nowMs: number = Date.now()): boolean {
  const record = asRec(raw);
  if (!record) return false;
  if (isLiveEvent(record)) return false;

  const status = asRec(record.status);
  if (status?.finished === true) return false;

  const rawStart = Number(record.startTimestamp ?? record.start_time);
  if (!Number.isFinite(rawStart) || rawStart <= 0) return false;
  const startMs = rawStart > 1e12 ? rawStart : rawStart * 1000;

  // A couple of minutes of grace: the provider's clock and ours drift, and a
  // fixture that kicked off seconds ago should still be listed, not dropped.
  const from = nowMs - 2 * 60 * 1000;
  const until = nowMs + UPCOMING_WINDOW_MS;
  return startMs >= from && startMs <= until;
}

/** Kick-off instant in ms, for sorting. */
function startMsOf(row: Rec): number {
  const raw = Number(row.startTimestamp ?? row.start_time);
  if (!Number.isFinite(raw) || raw <= 0) return Number.MAX_SAFE_INTEGER;
  return raw > 1e12 ? raw : raw * 1000;
}

// ─── Cache ───────────────────────────────────────────────────────────────────

type CachedListing = { at: number; body: string };
let cached: CachedListing | null = null;

/** Test hook — forget the cached listing. */
export function clearStreamsLiveCache(): void {
  cached = null;
}

// ─── Handler ─────────────────────────────────────────────────────────────────

export interface StreamsLiveDeps {
  apiKey?: string;
  fetchImpl: typeof fetch;
  now?: () => number;
}

function json(body: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json", ...extra },
  });
}

export async function handleRequest(req: Request, deps: StreamsLiveDeps): Promise<Response> {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "GET") return json({ error: "Method not allowed" }, 405);

  const now = deps.now ? deps.now() : Date.now();

  // Serve a warm page from memory. 45 s is under the 1-minute client poll, so
  // a steady audience still gets a fresh listing every minute while bursts
  // collapse into one upstream call.
  if (cached && now - cached.at < CACHE_TTL_MS) {
    return new Response(cached.body, {
      status: 200,
      headers: {
        ...corsHeaders,
        "Content-Type": "application/json",
        "X-Cache": "HIT",
        "Cache-Control": "public, max-age=30",
      },
    });
  }

  if (!deps.apiKey) {
    console.log(`Streams listing is not configured: ${API_KEY_NAME} is not set`);
    return json({ error: "Streams listing is not configured", missing: API_KEY_NAME }, 503);
  }

  let upstream: Response;
  try {
    upstream = await deps.fetchImpl(UPSTREAM, {
      headers: {
        "x-rapidapi-key": deps.apiKey,
        "x-rapidapi-host": UPSTREAM_HOST,
        "Content-Type": "application/json",
      },
    });
  } catch (error) {
    console.error(`Live streams request failed: ${error}`);
    return json({ error: "Failed to fetch live stream matches", details: String(error) }, 502);
  }

  const responseText = await upstream.text();
  if (!upstream.ok) {
    console.log(`Error fetching matches for streams: ${upstream.status}`);
    return json(
      {
        error: "Failed to fetch live stream matches",
        details: responseText.slice(0, 500),
        upstreamStatus: upstream.status,
      },
      502,
    );
  }

  let payload: unknown;
  try {
    payload = responseText ? JSON.parse(responseText) : null;
  } catch (error) {
    console.error(`Live streams parse error: ${error}`);
    return json({ error: "Live streams upstream returned a non-JSON response", details: String(error) }, 502);
  }

  const rows = extractEvents(payload);

  // Live cards and coming-up fixtures travel separately. Keeping them in one
  // array is what made the page drop upcoming fixtures entirely: anything that
  // was not live had to be discarded to stop the grid filling with cards that
  // cannot play.
  const matches = rows
    .filter(isLiveEvent)
    .map(projectEvent)
    .filter((row): row is Rec => row !== null);

  const upcoming = rows
    .filter((row) => isUpcomingEvent(row, now))
    .map(projectEvent)
    .filter((row): row is Rec => row !== null)
    .sort((a, b) => startMsOf(a) - startMsOf(b))
    .slice(0, MAX_UPCOMING);

  const body = JSON.stringify({
    success: true,
    matches,
    count: matches.length,
    liveCount: matches.length,
    upcoming,
    upcomingCount: upcoming.length,
    streamLinksAvailable: true,
    note: "Use /stream/:id with the match's own `customId` (or `id`) to get the stream link.",
  });

  cached = { at: now, body };

  console.log(
    `Streams listing: ${rows.length} rows → ${matches.length} live, ${upcoming.length} upcoming (${body.length} bytes)`,
  );

  return new Response(body, {
    status: 200,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
      "X-Cache": "MISS",
      "Cache-Control": "public, max-age=30",
    },
  });
}

/** Find the event array inside the provider's response envelopes. */
export function extractEvents(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (!value || typeof value !== "object") return [];

  const record = value as Rec;
  for (const key of ["events", "matches", "response", "data", "result", "live"]) {
    const nested = record[key];
    if (Array.isArray(nested)) return nested;
    if (nested && typeof nested === "object") {
      const found = extractEvents(nested);
      if (found.length > 0) return found;
    }
  }
  return [];
}

// Deno-only entry point. Guarded so the pure helpers above can be imported by
// the unit tests under Node (vitest), where `Deno` does not exist.
if (typeof Deno !== "undefined") {
  const apiKey = Deno.env.get(API_KEY_NAME) ?? undefined;
  Deno.serve((req: Request) => handleRequest(req, { apiKey, fetchImpl: fetch }));
}
