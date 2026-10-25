// stream-fallback — the backup live-video source for the Watch Live page.
//
// Why this exists
// ---------------
// The primary stream provider (football-live-stream-api.p.rapidapi.com) stopped
// serving playable links: every `/link/{id}` answers HTTP 500 with `{"url":""}`,
// for every fixture and for the sample id printed in the provider's own docs.
// The listing is still healthy, so the page keeps its live scores but has no
// video to play.
//
// This function fronts the backup provider — football-live-streaming-api
// ("1xApi") — which returns HLS links *inline* in its listing, so a card needs
// one request, not two. Verified 2026-10-23: its `.m3u8` URLs answer 200 with
// `access-control-allow-origin: *`, so the browser plays them directly. The
// `header` hints it advertises (referer / user-agent) are not enforced — the
// links served fine with no headers at all — which matters because a browser
// cannot set `Referer` or `User-Agent` from JavaScript.
//
// Contract
// --------
//   GET /functions/v1/stream-fallback?page=1
//   GET /functions/v1/stream-fallback?status=upcoming&page=1
//     200 { success: true, provider: "1xapi", status, matches: [...], pagination, playable }
//     502 { success: false, error }            upstream failed
//     503 { success: false, error, missing }   no usable API key
//
// `status` is `live` (default) or `upcoming`. Upcoming fixtures are listed by
// this provider before kick-off but carry **no servers** until the match is
// near — verified 2026-10-24: `status=vs` returned 20 rows and none with a
// link. They are still worth serving: the Watch page shows them under "Coming
// up" with kick-off times, and a card starts playing once the provider
// publishes a link.
//
// `matches` is the provider's own shape (home_team_name, league_name,
// match_status, servers[{ name, type, url }]) with each server's `header`
// stripped — the client normalizes it, so there is exactly one place that
// knows how a card is built. Keeping the key server-side is the whole point of
// this hop; the browser never sees it.
//
// Quota: the RapidAPI plan allows 50 requests/minute on this API, so pages are
// cached for 45 seconds. A page load costs one upstream call per status at
// most.

const HOST = "football-live-streaming-api.p.rapidapi.com";
const CACHE_TTL_MS = 45_000;
const MAX_PAGE = 5;

export type ListingStatus = "live" | "upcoming";

/**
 * How the provider spells each status.
 *
 * `live` is documented; `vs` is the feed's own word for a fixture that has not
 * started (measured: 20 rows, totalPages 144 on 2026-10-24).
 */
const UPSTREAM_STATUS: Record<ListingStatus, string> = {
  live: "live",
  upcoming: "vs",
};

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
};

/**
 * Keys to try, in order.
 *
 * `RAPIDAPI_LIVE_FOOTBALL_STREAMING_KEY` looks like the right secret by name,
 * but that RapidAPI account is not subscribed to this API and answers 403 —
 * the working key is the shared `RAPIDAPI_KEY`. Trying each in turn means the
 * function keeps working if the dedicated secret is ever subscribed, without
 * anyone having to redeploy.
 */
export const CANDIDATE_KEY_NAMES = [
  "RAPIDAPI_ALT_STREAM_KEY",
  "RAPIDAPI_KEY",
  "RAPIDAPI_LIVE_FOOTBALL_STREAMING_KEY",
] as const;

export interface KeyCandidate {
  name: string;
  value: string;
}

type CachedPage = { at: number; body: string; keyName: string };
/** Keyed by `${status}:${page}` — an upcoming page must not serve a live one. */
const cache = new Map<string, CachedPage>();

/** Test hook — forget every cached page. */
export function clearStreamFallbackCache(): void {
  cache.clear();
}

function json(body: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json", ...extra },
  });
}

/** Strip fields the browser cannot use, and anything that is not a URL. */
export function slimMatches(matches: unknown[]): unknown[] {
  return matches.map((match) => {
    if (!match || typeof match !== "object") return match;
    const record = match as Record<string, unknown>;
    const servers = Array.isArray(record.servers) ? record.servers : [];
    return {
      ...record,
      servers: servers
        .filter((server): server is Record<string, unknown> => Boolean(server) && typeof server === "object")
        .map((server) => ({
          name: server.name ?? null,
          type: server.type ?? null,
          // The `header` block is deliberately dropped: a browser cannot set
          // `Referer`/`User-Agent`, and the provider does not enforce them.
          url: typeof server.url === "string" ? server.url : null,
        }))
        .filter((server) => typeof server.url === "string" && server.url.length > 0),
    };
  });
}

/** `status` from the query string; anything unrecognised stays on `live`. */
export function readStatus(url: URL): ListingStatus {
  return url.searchParams.get("status") === "upcoming" ? "upcoming" : "live";
}

/** `page` from the query string, clamped to what the provider serves. */
export function readPage(url: URL): number {
  const requested = Number(url.searchParams.get("page") ?? "1");
  if (!Number.isFinite(requested)) return 1;
  return Math.min(Math.max(Math.trunc(requested), 1), MAX_PAGE);
}

export interface StreamFallbackDeps {
  keys: KeyCandidate[];
  fetchImpl: typeof fetch;
  now?: () => number;
}

export async function handleRequest(
  req: Request,
  deps: StreamFallbackDeps,
): Promise<Response> {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "GET") return json({ success: false, error: "Method not allowed" }, 405);

  const url = new URL(req.url);
  const status = readStatus(url);
  const page = readPage(url);
  const cacheKey = `${status}:${page}`;
  const now = deps.now ? deps.now() : Date.now();

  const cached = cache.get(cacheKey);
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

  if (deps.keys.length === 0) {
    console.error("stream-fallback: no RapidAPI key is configured");
    return json(
      {
        success: false,
        error: "The backup stream provider is not configured.",
        missing: "RAPIDAPI_KEY",
      },
      503,
    );
  }

  const target = `https://${HOST}/matches?status=${UPSTREAM_STATUS[status]}&page=${page}`;
  const attempts: Array<{ key: string; status: number }> = [];

  for (const key of deps.keys) {
    let upstream: Response;
    try {
      upstream = await deps.fetchImpl(target, {
        headers: {
          "x-rapidapi-key": key.value,
          "x-rapidapi-host": HOST,
          "Content-Type": "application/json",
        },
      });
    } catch (err) {
      console.error(`stream-fallback: request to ${HOST} failed: ${err}`);
      return json({ success: false, error: "The backup stream provider is unreachable." }, 502);
    }

    attempts.push({ key: key.name, status: upstream.status });

    // 401/403 mean this key is not subscribed to this API — try the next one.
    if (upstream.status === 401 || upstream.status === 403) {
      await upstream.body?.cancel();
      continue;
    }

    const text = await upstream.text();

    if (!upstream.ok) {
      console.error(`stream-fallback: upstream ${upstream.status}: ${text.slice(0, 200)}`);
      return json(
        {
          success: false,
          error:
            upstream.status === 429
              ? "The backup stream provider's request quota is exhausted."
              : `The backup stream provider failed with status ${upstream.status}.`,
          upstreamStatus: upstream.status,
        },
        502,
      );
    }

    let payload: unknown;
    try {
      payload = text ? JSON.parse(text) : null;
    } catch (err) {
      console.error(`stream-fallback: upstream returned non-JSON: ${err}`);
      return json(
        { success: false, error: "The backup stream provider returned an invalid response." },
        502,
      );
    }

    const record = (payload ?? {}) as Record<string, unknown>;
    const rawMatches = Array.isArray(record.matches) ? record.matches : [];
    const matches = slimMatches(rawMatches);

    const body = JSON.stringify({
      success: true,
      provider: "1xapi",
      status,
      page,
      count: matches.length,
      // Matches that carry at least one link are the only ones that can play;
      // the rest are fixtures the provider lists without coverage yet.
      playable: matches.filter((match) => {
        const servers = (match as Record<string, unknown>).servers;
        return Array.isArray(servers) && servers.length > 0;
      }).length,
      pagination: record.pagination ?? null,
      matches,
    });

    cache.set(cacheKey, { at: now, body, keyName: key.name });
    if (cache.size > MAX_PAGE * 2) {
      const oldest = cache.keys().next().value;
      if (oldest !== undefined) cache.delete(oldest);
    }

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

  // Every key was rejected.
  console.error(
    `stream-fallback: no key is subscribed to ${HOST} (tried ${attempts.map((a) => a.key).join(", ")})`,
  );
  return json(
    {
      success: false,
      error: "The backup stream provider is not available on this account.",
      attempted: attempts,
    },
    502,
  );
}

/** Read the configured keys once, in the order they should be tried. */
function configuredKeys(): KeyCandidate[] {
  const found: KeyCandidate[] = [];
  for (const name of CANDIDATE_KEY_NAMES) {
    const value = Deno.env.get(name);
    if (value) found.push({ name, value });
  }
  return found;
}

// Deno-only entry point. Guarded so the helpers above can be imported by the
// unit tests under Node (vitest), where `Deno` does not exist.
if (typeof Deno !== "undefined") {
  Deno.serve((req: Request) =>
    handleRequest(req, { keys: configuredKeys(), fetchImpl: fetch }),
  );
}
