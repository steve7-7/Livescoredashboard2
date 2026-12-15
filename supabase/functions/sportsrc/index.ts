// sportsrc — legacy V2 client contract forwarded to the V3 upstream.
// Preserve the existing secret name and response labels for deployed clients.
//
// Verified against the live V3.5 API on 2026-12-15:
//   • `X-API-KEY` authenticates; the configured key is on the FREE plan, which
//     answers football only and locks every league outside its 20 competitions
//     (`league.locked: true`, `embedUrl: ""` on detail) — those responses pass
//     through unchanged so the page can show the real fixture without a player.
//   • `sources[].embedUrl` in `detail` is a signed link with an `expiresAt`
//     deadline (unix seconds, ~5 minutes to OPEN). Caching a detail response
//     past that deadline hands the player a dead link, so a cached detail is
//     only served while the ticket it carries is still openable.
//
// Why this exists
// ---------------
// V2 is the richer of the provider's two APIs: fixtures grouped by league with
// country, flag and round, live status and scores, plus venue/referee/managers
// on the detail call. Unlike V1 (`api.sportsrc.org/?data=…`, keyless and
// CORS-open) V2 requires an `X-API-KEY` header.
//
// That key cannot ship in the browser bundle: everything in a Vite build is
// public, and a key in `src/` is a key anyone can spend. So the browser talks
// to this function and the function talks to the provider.
//
// The provider compares requests against a 1,000/day free-tier allowance, so
// caching here is not an optimisation — it is what keeps the page inside the
// plan. TTLs are set from the provider's own cache headers (`max-age=300`) and
// from how often the data actually changes:
//
//   matches  5 min   — a listing that shuffles as matches kick off
//   detail  10 min*  — feeds and venue info for one fixture, near-static
//   account  1 min   — quota readout, only asked for by diagnostics
//
//   * an upper bound only: a detail response carrying signed embed links is
//     served until its ticket is close to expiring (EMBED_OPEN_MARGIN_MS), and
//     is never stored by a shared cache (`Cache-Control: no-store`).
//
// Worst case with a tab left open on the page all day is therefore 288 upstream
// calls per listing key, not one per visitor.
//
// Contract
// --------
//   GET /functions/v1/sportsrc?type=matches&sport=football&status=inprogress
//   GET /functions/v1/sportsrc?type=matches&sport=football&status=upcoming&date=2026-10-26
//   GET /functions/v1/sportsrc?type=detail&id=<matchId>
//   GET /functions/v1/sportsrc?type=account
//
//   200 { success: true, source: "sportsrc-v2", type, data, cached }
//   400 { success: false, error }            bad/blocked request
//   502 { success: false, error, upstream }  provider failed
//   503 { success: false, error, missing }   no API key configured
//
// Only the four shapes above are forwarded. A pass-through proxy would let any
// visitor spend the daily quota on arbitrary endpoints (`scores` is premium and
// 403s, and every call counts), so the type and its parameters are whitelisted.

const UPSTREAM = "https://api.sportsrc.org/v3/";
const API_KEY_NAME = "SPORTSRC_V2_KEY";

/** The provider's own cache is 5 minutes for listings; match it. */
const CACHE_TTL_MS: Record<SportsrcType, number> = {
  matches: 5 * 60 * 1000,
  detail: 10 * 60 * 1000,
  account: 60 * 1000,
};

/**
 * How much of a signed embed link's five-minute opening window must remain
 * before a cached detail may still be served.
 *
 * The provider hands out a ticket that is valid for ~5 minutes from issue
 * (`sources[].expiresAt`). Serving a cached response with less than a minute
 * left would race the viewer's click against the deadline, so the entry is
 * discarded and the upstream asked for a fresh ticket instead.
 */
const EMBED_OPEN_MARGIN_MS = 60 * 1000;

export type SportsrcType = "matches" | "detail" | "account";

/**
 * Statuses the client may ask for.
 *
 * `scores` is deliberately absent: it is premium-only, answers 403 on this
 * plan, and still counts against the daily allowance.
 */
const ALLOWED_STATUSES = new Set(["inprogress", "upcoming", "finished"]);
/**
 * Sports this API will answer for: football, and only football.
 *
 * Probed 2026-12-15 through this proxy against V3.5: `?type=sports` lists all
 * fifteen sports, but the configured key is on the FREE plan and the upstream
 * answers `?type=matches&sport=basketball` with
 * `403 "Access Denied. Free plan covers football only; basketball is a premium
 * sport"`. Forwarding another sport would spend a request to receive a refusal
 * the page cannot use, so it is refused here instead. The client reads every
 * other sport from the keyless V1 endpoint, which does serve them.
 */
const SERVED_SPORTS = new Set(["football"]);

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
};

interface CacheEntry {
  at: number;
  body: string;
  status: number;
  /**
   * Earliest signed-embed deadline carried by this response, epoch ms.
   *
   * Only set for `detail` responses whose sources carry `expiresAt`. The entry
   * stops being served once the deadline is within EMBED_OPEN_MARGIN_MS.
   */
  expiresAtMs?: number;
}

const cache = new Map<string, CacheEntry>();
/** One upstream call per key at a time, even under concurrent requests. */
const inFlight = new Map<string, Promise<CacheEntry>>();

/** Test hook — forget every cached response. */
export function clearSportsrcCache(): void {
  cache.clear();
  inFlight.clear();
}

function json(body: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json", ...extra },
  });
}

interface SportsrcQuery {
  type: SportsrcType | null;
  /** Upstream URL for an allowed query, or null when the request is rejected. */
  target: string | null;
  cacheKey: string;
  error?: string;
}

function safeDate(value: string | null): string | undefined {
  if (!value) return undefined;
  // The provider expects YYYY-MM-DD; anything else is dropped rather than
  // forwarded, so a stray value cannot smuggle a different query upstream.
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : undefined;
}

/**
 * Parse and validate the query.
 *
 * Exported so the tests can assert the whitelist directly: this is the only
 * place that decides what may reach the provider.
 */
export function readQuery(url: URL): SportsrcQuery {
  const type = url.searchParams.get("type");

  if (type === "account") {
    return { type, target: `${UPSTREAM}?type=account`, cacheKey: "account" };
  }

  if (type === "detail") {
    const id = (url.searchParams.get("id") ?? "").trim();
    // Match ids are opaque base64-ish slugs. Bound the length and refuse
    // anything that is not a plain token, so nothing can be appended to the
    // upstream query.
    if (!id || id.length > 200 || !/^[A-Za-z0-9:=_-]+$/.test(id)) {
      return { type, target: null, cacheKey: "", error: "A valid match id is required." };
    }
    return {
      type,
      target: `${UPSTREAM}?type=detail&id=${encodeURIComponent(id)}`,
      cacheKey: `detail:${id}`,
    };
  }

  if (type === "matches") {
    const sport = (url.searchParams.get("sport") ?? "football").trim().toLowerCase();
    if (!SERVED_SPORTS.has(sport)) {
      return {
        type,
        target: null,
        cacheKey: "",
        error: "This API serves football only; other sports come from the keyless endpoint.",
      };
    }

    const status = (url.searchParams.get("status") ?? "inprogress").trim().toLowerCase();
    if (!ALLOWED_STATUSES.has(status)) {
      return { type, target: null, cacheKey: "", error: "Unsupported status." };
    }

    const date = safeDate(url.searchParams.get("date"));
    const target =
      `${UPSTREAM}?type=matches&sport=${encodeURIComponent(sport)}&status=${encodeURIComponent(status)}` +
      (date ? `&date=${date}` : "");

    return {
      type,
      target,
      cacheKey: `matches:${sport}:${status}:${date ?? "auto"}`,
    };
  }

  return { type: null, target: null, cacheKey: "", error: "Unsupported request type." };
}

export interface SportsrcDeps {
  apiKey?: string;
  fetchImpl: typeof fetch;
  now?: () => number;
}

/**
 * The earliest signed-embed deadline in a detail response, epoch ms.
 *
 * V3.5 returns `sources[].expiresAt` as unix seconds: the deadline for OPENING
 * the link (~5 minutes from issue; once the player has loaded it keeps playing
 * for hours). The earliest deadline wins — every source in one response shares
 * a ticket, but taking the minimum is safe if that ever changes. Absent on
 * locked leagues (their `embedUrl` is `""`) and on any response that predates
 * signed links, in which case the normal TTL applies.
 */
export function embedExpiryMs(payload: unknown): number | undefined {
  const record = payload && typeof payload === "object" ? (payload as Record<string, unknown>) : null;
  const data =
    record?.data && typeof record.data === "object" ? (record.data as Record<string, unknown>) : null;
  const sources = Array.isArray(data?.sources) ? (data.sources as unknown[]) : [];

  let earliest: number | undefined;
  for (const raw of sources) {
    const entry = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : null;
    const value = entry?.expiresAt;
    const numeric = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
    if (!Number.isFinite(numeric) || numeric <= 0) continue;
    // Unix seconds per the provider's docs; tolerate milliseconds.
    const ms = numeric > 1e12 ? numeric : numeric * 1000;
    if (earliest === undefined || ms < earliest) earliest = ms;
  }
  return earliest;
}

/** Whether a cached entry may still be served at `now`. */
function isServable(entry: CacheEntry, now: number, ttl: number): boolean {
  if (entry.status !== 200) return false;
  if (now - entry.at >= ttl) return false;
  if (entry.expiresAtMs !== undefined && now >= entry.expiresAtMs - EMBED_OPEN_MARGIN_MS) {
    return false;
  }
  return true;
}

/** Whether a fresh upstream entry is worth storing for later requests. */
function isStorable(entry: CacheEntry, now: number): boolean {
  if (entry.status !== 200) return false;
  // A ticket that is already (nearly) expired could not be served again.
  if (entry.expiresAtMs !== undefined && now >= entry.expiresAtMs - EMBED_OPEN_MARGIN_MS) {
    return false;
  }
  return true;
}

/** Map a provider status to a message the page can show honestly. */
function upstreamFailure(status: number, body: string): { response: Response } {
  if (status === 429) {
    return {
      response: json(
        {
          success: false,
          error: "The broadcast provider's daily request allowance is exhausted.",
          upstream: 429,
        },
        429,
      ),
    };
  }
  if (status === 401 || status === 403) {
    // V3.5 puts the actual gate in `message` ("Invalid API Key", "Access Denied.
    // Free plan cannot access …"). Surface it when present: the page can then
    // tell a bad key from a plan limit, and the status code alone cannot.
    let message = "";
    try {
      const parsed = JSON.parse(body) as Record<string, unknown>;
      if (typeof parsed?.message === "string") message = parsed.message.trim();
    } catch {
      // Not JSON — the generic message below is all that can be said.
    }
    return {
      response: json(
        {
          success: false,
          error: "The broadcast provider rejected the API key for this request.",
          upstream: status,
          ...(message ? { details: message.slice(0, 300) } : {}),
        },
        502,
      ),
    };
  }
  return {
    response: json(
      {
        success: false,
        error: "The broadcast provider returned an error.",
        upstream: status,
        details: body.slice(0, 300),
      },
      502,
    ),
  };
}

async function fetchUpstream(
  target: string,
  apiKey: string,
  fetchImpl: typeof fetch,
): Promise<CacheEntry> {
  let upstream: Response;
  try {
    upstream = await fetchImpl(target, {
      headers: {
        "X-API-KEY": apiKey,
        Accept: "application/json",
      },
    });
  } catch (err) {
    console.error(`sportsrc: request failed: ${err}`);
    return {
      at: 0,
      status: 502,
      body: JSON.stringify({
        success: false,
        error: "The broadcast provider could not be reached.",
      }),
    };
  }

  const text = await upstream.text();

  if (!upstream.ok) {
    return { at: 0, status: 0, body: "" + upstream.status + "\u0000" + text };
  }

  let payload: unknown;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    return {
      at: 0,
      status: 502,
      body: JSON.stringify({
        success: false,
        error: "The broadcast provider returned an invalid response.",
      }),
    };
  }

  const record = payload && typeof payload === "object" ? (payload as Record<string, unknown>) : {};

  // V2 answers 200 with `success: false` for a request it will not serve.
  if (record.success === false) {
    return {
      at: 0,
      status: 502,
      body: JSON.stringify({
        success: false,
        error:
          typeof record.message === "string" && record.message.trim()
            ? record.message.trim()
            : "The broadcast provider refused the request.",
      }),
    };
  }

  const expiresAtMs = embedExpiryMs(record);
  return {
    at: 0,
    status: 200,
    body: JSON.stringify({ ...record, success: true, source: "sportsrc-v2" }),
    ...(expiresAtMs !== undefined ? { expiresAtMs } : {}),
  };
}

export async function handleRequest(req: Request, deps: SportsrcDeps): Promise<Response> {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "GET") return json({ success: false, error: "Method not allowed" }, 405);

  const url = new URL(req.url);
  const query = readQuery(url);

  if (!query.target || !query.type) {
    return json({ success: false, error: query.error ?? "Unsupported request type." }, 400);
  }

  if (!deps.apiKey) {
    console.error(`sportsrc: ${API_KEY_NAME} is not set`);
    return json(
      {
        success: false,
        error: "Broadcasts are not configured.",
        missing: API_KEY_NAME,
      },
      503,
    );
  }

  const now = deps.now ? deps.now() : Date.now();
  const ttl = CACHE_TTL_MS[query.type];

  const cached = cache.get(query.cacheKey);
  if (cached && isServable(cached, now, ttl)) {
    return new Response(cached.body, {
      status: 200,
      headers: {
        ...corsHeaders,
        "Content-Type": "application/json",
        "X-Cache": "HIT",
        "Cache-Control": cacheControlFor(cached, ttl),
      },
    });
  }

  // Coalesce: two cards opening at once must cost one upstream request.
  let pending = inFlight.get(query.cacheKey);
  if (!pending) {
    pending = fetchUpstream(query.target, deps.apiKey, deps.fetchImpl).then((entry) => {
      inFlight.delete(query.cacheKey);
      // Failures are never cached: a 429 lifts at midnight UTC, and a blip
      // must not pin an error on the page for five minutes. A response whose
      // signed embed ticket is already within the safety margin is not cached
      // either — it could not be served again anyway.
      if (isStorable(entry, now)) {
        // Stamp with the request's clock, not a second read of the wall clock:
        // the TTL must be reproducible when a test injects `now`.
        cache.set(query.cacheKey, { ...entry, at: now });
      }
      return entry;
    });
    inFlight.set(query.cacheKey, pending);
  }

  const entry = await pending;

  // `status === 0` is the internal marker for an upstream error response: the
  // body is "<code>\u0000<text>" so the real provider status reaches the client
  // message without another request.
  if (entry.status === 0) {
    const [code, text = ""] = entry.body.split("\u0000");
    return upstreamFailure(Number(code), text).response;
  }

  return new Response(entry.body, {
    status: entry.status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
      "X-Cache": "MISS",
      "Cache-Control": entry.status === 200 ? cacheControlFor(entry, ttl) : "no-store",
    },
  });
}

/**
 * How long a shared cache (CDN, browser) may keep this response.
 *
 * A detail response carrying signed embed links must never be stored by an
 * intermediary: the ticket expires ~5 minutes after issue and the V3.5 release
 * notes say not to cache the URL past `expiresAt` anywhere. Everything else
 * keeps the short public TTL the page's client cache already waits.
 */
function cacheControlFor(entry: CacheEntry, ttl: number): string {
  if (entry.expiresAtMs !== undefined) return "no-store";
  return `public, max-age=${Math.floor(ttl / 1000)}`;
}

if (typeof Deno !== "undefined") {
  const apiKey = Deno.env.get(API_KEY_NAME) ?? undefined;
  Deno.serve((req) => handleRequest(req, { apiKey, fetchImpl: fetch }));
}
