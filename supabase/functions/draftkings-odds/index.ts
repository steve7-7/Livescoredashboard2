// ─────────────────────────────────────────────────────────────────────────────
// DraftKings odds proxy — Supabase edge function.
//
// ⚠️  UNOFFICIAL FEED. DraftKings publishes no public API and this endpoint is
//     reverse-engineered from sportsbook.draftkings.com. It violates DraftKings'
//     Terms of Service, is geo-gated to US IPs and sits behind Akamai bot
//     detection. Read DRAFTKINGS_ODDS.md before deploying it to production.
//
// Why a function and not a browser fetch:
//   • DraftKings sends no Access-Control-Allow-Origin, so the browser cannot
//     call it at all.
//   • Supabase edge functions run on US infrastructure, which satisfies the
//     geo-gate that a non-US visitor's browser would fail.
//   • It gives one cached upstream call per league per minute for every visitor
//     instead of one per page view — the single most important thing when the
//     upstream rate-limits by IP.
//
// Deploy (no secrets required — that is the point of the free route):
//   supabase functions deploy draftkings-odds
// ─────────────────────────────────────────────────────────────────────────────

import {
  DEFAULT_DK_LEAGUES,
  DK_LEAGUES,
  SPORT_TO_DK_LEAGUES,
  normalizeEventGroup,
  type DkLeague,
  type DkMarketKind,
  type DkMatchOdds,
} from "./normalize.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
};

/**
 * The two Deno globals this function needs.
 *
 * Why the indirection: src/app/services/draftKingsHandler.test.ts executes this
 * handler under Node, and the Vite `import` it uses drags this file into the
 * root tsconfig program (import-following ignores the `supabase` entry in
 * `exclude`). That program has no Deno types, so bare `Deno.*` reads fail
 * typechecking at repo level. A module-scoped `const Deno` shadows the runtime
 * global inside this module — legal TypeScript in both checkers, identical at
 * runtime — and documents exactly which Deno surface the function (and the
 * test's shim) may use.
 */
interface DenoGlobal {
  env: { get(name: string): string | undefined };
  serve(handler: (request: Request) => unknown): void;
}
const Deno = (globalThis as { Deno?: DenoGlobal }).Deno as DenoGlobal;

/** Sportsbook site codes. `US-SB` is the national feed; the rest are per-state. */
const ALLOWED_SITES = new Set(["US-SB", "US-NJ-SB", "US-CO-SB", "US-IL-SB", "US-AZ-SB", "US-MI-SB", "US-PA-SB"]);

const ALL_MARKETS: DkMarketKind[] = ["moneyline", "spread", "total"];

const DEFAULT_TTL_SECONDS = 60;
const DEFAULT_TIMEOUT_MS = 12_000;
const DEFAULT_LIMIT = 50;

/**
 * A browser-like UA. DraftKings rejects the default `Deno/x.y` agent outright,
 * which is the single most common reason this integration "suddenly" returns
 * 403 for everyone. Overridable without a redeploy via DK_USER_AGENT.
 */
const DEFAULT_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

interface CacheEntry {
  expiresAt: number;
  payload: unknown;
}

/** Per-league TTL cache, per warm instance. Bounded so it cannot grow forever. */
const cache = new Map<string, CacheEntry>();
const MAX_CACHE_ENTRIES = 40;

function envNumber(name: string, fallback: number): number {
  const raw = Deno.env.get(name);
  if (!raw) return fallback;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function baseUrl(site: string): string {
  // Note the deliberate double slash after the host: DraftKings' own frontend
  // requests `//sites/...` and some edge configurations 404 the single-slash
  // form. Keeping the quirk is cheaper than discovering it in production.
  return `https://sportsbook.draftkings.com//sites/${site}/api/v5/eventgroups`;
}

/** Resolve `?league=` / `?leagues=` / `?sport=` into a de-duplicated league list. */
function resolveLeagues(params: URLSearchParams): { leagues: DkLeague[]; unknown: string[] } {
  const requested: string[] = [];
  for (const key of ["league", "leagues"]) {
    const raw = params.get(key);
    if (raw) requested.push(...raw.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean));
  }

  // `sport` maps through the app's own Sport vocabulary (see normalize.ts).
  const sport = params.get("sport")?.trim().toLowerCase();
  if (sport && !requested.length) {
    requested.push(...(SPORT_TO_DK_LEAGUES[sport] ?? []));
  }

  if (!requested.length) requested.push(...DEFAULT_DK_LEAGUES);
  if (requested.includes("all")) {
    requested.length = 0;
    requested.push(...Object.keys(DK_LEAGUES));
  }

  const seen = new Set<string>();
  const leagues: DkLeague[] = [];
  const unknown: string[] = [];
  for (const key of requested) {
    if (seen.has(key)) continue;
    seen.add(key);
    const league = DK_LEAGUES[key];
    if (league) leagues.push(league);
    else unknown.push(key);
  }
  // Hard cap: each league is one upstream request to a bot-gated host.
  return { leagues: leagues.slice(0, 10), unknown };
}

async function fetchLeague(
  league: DkLeague,
  opts: { site: string; eventGroupId?: number; ttlSeconds: number; timeoutMs: number },
): Promise<{ payload: unknown | null; cache: "HIT" | "MISS"; error: string | null }> {
  const groupId = opts.eventGroupId ?? league.eventGroupId;
  const cacheKey = `${league.key}:${groupId}:${opts.site}`;
  const now = Date.now();

  const cached = cache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return { payload: cached.payload, cache: "HIT", error: null };
  }

  const url = `${baseUrl(opts.site)}/${groupId}?format=json`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs);

  try {
    const upstream = await fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent": Deno.env.get("DK_USER_AGENT") || DEFAULT_USER_AGENT,
        Accept: "application/json, text/plain, */*",
        "Accept-Language": "en-US,en;q=0.9",
        Referer: "https://sportsbook.draftkings.com/",
      },
    });

    if (upstream.status === 403 || upstream.status === 451 || upstream.status === 429) {
      // Geo-block, bot-block or rate-limit. Distinct message because the fix is
      // operational (region/UA/throttle), not a code bug.
      return {
        payload: null,
        cache: "MISS",
        error: `DraftKings refused the request (HTTP ${upstream.status}) — geo/bot protection or rate limiting`,
      };
    }
    if (upstream.status === 404) {
      return {
        payload: null,
        cache: "MISS",
        error: `DraftKings has no event group ${groupId} for ${league.key} — the id has probably been renumbered`,
      };
    }
    if (!upstream.ok) {
      return { payload: null, cache: "MISS", error: `DraftKings returned HTTP ${upstream.status}` };
    }

    const text = await upstream.text();
    let payload: unknown;
    try {
      payload = JSON.parse(text);
    } catch {
      // An HTML challenge page or a WAF interstitial, not JSON.
      return {
        payload: null,
        cache: "MISS",
        error: `DraftKings returned a non-JSON body (${text.slice(0, 60).replace(/\s+/g, " ")}…) — likely a bot challenge`,
      };
    }

    cache.set(cacheKey, { expiresAt: now + opts.ttlSeconds * 1000, payload });
    if (cache.size > MAX_CACHE_ENTRIES) {
      const oldest = cache.keys().next().value;
      if (oldest) cache.delete(oldest);
    }
    return { payload, cache: "MISS", error: null };
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "AbortError";
    return {
      payload: null,
      cache: "MISS",
      error: timedOut ? `DraftKings timed out after ${opts.timeoutMs}ms` : `DraftKings request failed: ${(error as Error)?.message ?? error}`,
    };
  } finally {
    clearTimeout(timer);
  }
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "GET") {
    return Response.json({ error: "Method not allowed" }, { status: 405, headers: corsHeaders });
  }

  // Operator kill switch — flip this in the Supabase dashboard to stop every
  // DraftKings request instantly if the feed starts misbehaving or if legal
  // asks for it to be turned off. No redeploy needed.
  if (Deno.env.get("DK_ODDS_DISABLED") === "true") {
    return Response.json(
      { success: false, bookmaker: "DraftKings", provider: "draftkings", oddsType: "prematch", matches: [], error: "DraftKings odds are disabled (DK_ODDS_DISABLED=true)" },
      { status: 503, headers: corsHeaders },
    );
  }

  const url = new URL(request.url);
  const params = url.searchParams;

  const siteRaw = (params.get("site") || Deno.env.get("DK_SPORTSBOOK_SITE") || "US-SB").toUpperCase();
  const site = ALLOWED_SITES.has(siteRaw) ? siteRaw : "US-SB";

  const { leagues, unknown } = resolveLeagues(params);
  if (!leagues.length) {
    return Response.json(
      { error: `No supported leagues requested. Unknown: ${unknown.join(", ") || "none"}. Supported: ${Object.keys(DK_LEAGUES).join(", ")}` },
      { status: 400, headers: corsHeaders },
    );
  }

  const oddsType = params.get("oddsType") === "live" ? "live" : "prematch";
  const limit = Math.min(Math.max(Number(params.get("limit")) || DEFAULT_LIMIT, 1), 200);
  const marketsParam = params.get("markets")?.split(",").map((m) => m.trim().toLowerCase()).filter(Boolean);
  const markets = (marketsParam?.length
    ? marketsParam.filter((m): m is DkMarketKind => (ALL_MARKETS as string[]).includes(m))
    : ALL_MARKETS) as DkMarketKind[];

  // `?eventGroupId=` is an escape hatch for testing a renumbered league without
  // a redeploy. Numeric only, and only ever applied to a single league, so it
  // cannot be used to make this function fetch an arbitrary URL.
  const override = params.get("eventGroupId");
  const eventGroupId = override && /^\d{1,10}$/.test(override) && leagues.length === 1 ? Number(override) : undefined;

  const ttlSeconds = envNumber("DK_CACHE_TTL_SECONDS", DEFAULT_TTL_SECONDS);
  const timeoutMs = envNumber("DK_TIMEOUT_MS", DEFAULT_TIMEOUT_MS);

  // Parallel: the leagues are independent, and serialising them would multiply
  // the wall-clock time by the number of leagues on every cache miss.
  const settled = await Promise.all(
    leagues.map((league) => fetchLeague(league, { site, eventGroupId, ttlSeconds, timeoutMs })),
  );

  const matches: DkMatchOdds[] = [];
  const warnings: string[] = [];
  const servedLeagues: string[] = [];
  const failedLeagues: string[] = [];
  let cacheState: "HIT" | "MISS" | "MIXED" = "MISS";
  let hits = 0;

  settled.forEach((result, index) => {
    const league = leagues[index];
    if (result.cache === "HIT") hits++;
    if (result.error) {
      failedLeagues.push(league.key);
      warnings.push(`${league.key}: ${result.error}`);
      return;
    }
    const normalized = normalizeEventGroup(result.payload, { league, oddsType, limit, markets });
    warnings.push(...normalized.warnings);
    if (normalized.matches.length) servedLeagues.push(league.key);
    matches.push(...normalized.matches);
  });

  cacheState = hits === 0 ? "MISS" : hits === settled.length ? "HIT" : "MIXED";

  for (const key of unknown) warnings.push(`unknown league "${key}" ignored`);

  // Sort by kickoff so the client's `limit` slices the soonest fixtures.
  matches.sort((a, b) => (a.kickoffAt ?? "").localeCompare(b.kickoffAt ?? ""));

  const success = matches.length > 0;
  const body = {
    success,
    bookmaker: "DraftKings",
    provider: "draftkings" as const,
    // Marks the feed as reverse-engineered so no consumer can mistake it for a
    // licensed one when it lands in logs or an audit.
    source: "unofficial" as const,
    oddsType,
    site,
    leagues: servedLeagues,
    requestedLeagues: leagues.map((l) => l.key),
    matches: matches.slice(0, limit * leagues.length),
    warnings,
    failedLeagues,
    fetchedAt: new Date().toISOString(),
  };

  // 200 even when empty: "no odds right now" is a normal state (off-season,
  // between rounds) and the client falls back to the next provider on
  // `success:false` regardless of status code. A non-200 is reserved for
  // "this function is misconfigured or DraftKings is refusing us".
  const allFailed = failedLeagues.length === leagues.length;
  return Response.json(body, {
    status: allFailed && !matches.length ? 502 : 200,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
      // Mirrors the upstream cache so a CDN in front of the function does not
      // serve prices older than the function's own TTL.
      "Cache-Control": `public, max-age=${Math.min(ttlSeconds, 60)}`,
      "X-Cache": cacheState,
    },
  });
});
