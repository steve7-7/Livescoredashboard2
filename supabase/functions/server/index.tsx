import { Hono } from "npm:hono";
import { cors } from "npm:hono/cors";
import { logger } from "npm:hono/logger";
import * as kv from "./kv_store.tsx";
const app = new Hono();

/** Extract the provider's live-event array from the response envelopes used by
 * AllSports and the other match feeds. The browser-facing streams endpoint
 * always returns this as `matches`, so stream cards do not need to know which
 * upstream envelope was used. */
function extractLiveMatchArray(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (!value || typeof value !== "object") return [];

  const record = value as Record<string, unknown>;
  for (const key of ["events", "matches", "response", "data", "result", "live"]) {
    const nested = record[key];
    if (Array.isArray(nested)) return nested;
    if (nested && typeof nested === "object") {
      const found = extractLiveMatchArray(nested);
      if (found.length > 0) return found;
    }
  }

  return [];
}

// Enable logger
app.use('*', logger(console.log));

// Enable CORS for all routes and methods
app.use(
  "/*",
  cors({
    origin: "*",
    allowHeaders: ["Content-Type", "Authorization"],
    allowMethods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    exposeHeaders: ["Content-Length"],
    maxAge: 600,
  }),
);

// Health check endpoint
app.get("/make-server-ed1dd9fb/health", (c) => {
  return c.json({ status: "ok" });
});

// Test endpoint to verify API key is set
app.get("/make-server-ed1dd9fb/test-api", (c) => {
  const apiKey = Deno.env.get("RAPIDAPI_FOOTBALL_HIGHLIGHTS_KEY");
  return c.json({ 
    apiKeySet: !!apiKey,
    apiKeyPrefix: apiKey ? apiKey.substring(0, 10) + "..." : "not set"
  });
});

// Fetch upcoming football matches from Football Highlights API
app.get("/make-server-ed1dd9fb/matches/upcoming", async (c) => {
  try {
    const apiKey = Deno.env.get("RAPIDAPI_FOOTBALL_HIGHLIGHTS_KEY");

    if (!apiKey) {
      console.log(
        "Upcoming matches endpoint is not configured: RAPIDAPI_FOOTBALL_HIGHLIGHTS_KEY is not set"
      );
      return c.json(
        {
          error: "Upcoming matches endpoint is not configured",
          missing: "RAPIDAPI_FOOTBALL_HIGHLIGHTS_KEY",
        },
        503
      );
    }

    console.log("Fetching upcoming matches...");

    const today = new Date();
    const dateStr = today.toISOString().split('T')[0];

    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const tomorrowStr = tomorrow.toISOString().split('T')[0];

    const todayUrl = `https://football-highlights-api.p.rapidapi.com/matches?date=${dateStr}`;
    const tomorrowUrl = `https://football-highlights-api.p.rapidapi.com/matches?date=${tomorrowStr}`;

    // Fetch both in parallel
    const [todayResponse, tomorrowResponse] = await Promise.all([
      fetch(todayUrl, {
        method: "GET",
        headers: {
          "x-rapidapi-key": apiKey,
          "x-rapidapi-host": "football-highlights-api.p.rapidapi.com",
          "Content-Type": "application/json",
        },
      }).catch(() => ({ ok: false, status: 0 })),
      fetch(tomorrowUrl, {
        method: "GET",
        headers: {
          "x-rapidapi-key": apiKey,
          "x-rapidapi-host": "football-highlights-api.p.rapidapi.com",
          "Content-Type": "application/json",
        },
      }).catch(() => ({ ok: false, status: 0 })),
    ]);

    console.log(`Upcoming matches upstream status - today: ${todayResponse.status}, tomorrow: ${tomorrowResponse.status}`);

    // A 429 is a quota problem, not an empty schedule. It previously fell
    // through to `[]` with HTTP 200, indistinguishable from a quiet day.
    if (todayResponse.status === 429 && tomorrowResponse.status === 429) {
      console.warn("Upcoming matches API returned 429 - RapidAPI daily quota exceeded");
      return c.json(
        { error: "429 Too Many Requests: RapidAPI daily quota exceeded", upstreamStatus: 429 },
        429
      );
    }

    let allMatches: any[] = [];

    // Parse today's matches
    if (todayResponse.ok) {
      try {
        const todayText = await todayResponse.text();
        const todayData = JSON.parse(todayText);
        const todayMatches = Array.isArray(todayData) ? todayData : (todayData.data || []);
        allMatches = [...allMatches, ...todayMatches];
      } catch (e) {
        console.log('⚠️ Error parsing today:', e);
      }
    }

    // Parse tomorrow's matches
    if (tomorrowResponse.ok) {
      const tomorrowText = await tomorrowResponse.text();
      try {
        const tomorrowData = JSON.parse(tomorrowText);
        const tomorrowMatches = Array.isArray(tomorrowData) ? tomorrowData : (tomorrowData.data || []);
        allMatches = [...allMatches, ...tomorrowMatches];
      } catch (e) {
        console.log('⚠️ Error parsing tomorrow:', e);
      }
    }

    console.log(`Got ${allMatches.length} upcoming matches`);
    return c.json(allMatches);
  } catch (error) {
    console.error(`Upcoming matches exception: ${error}`);
    return c.json({ error: "Failed to fetch upcoming matches", details: String(error) }, 500);
  }
});

// Fetch current live football matches from Football Highlights API
app.get("/make-server-ed1dd9fb/matches/live", async (c) => {
  try {
    const apiKey = Deno.env.get("RAPIDAPI_FOOTBALL_HIGHLIGHTS_KEY");

    if (!apiKey) {
      console.log(
        "Live matches endpoint is not configured: RAPIDAPI_FOOTBALL_HIGHLIGHTS_KEY is not set"
      );
      return c.json(
        {
          error: "Live matches endpoint is not configured",
          missing: "RAPIDAPI_FOOTBALL_HIGHLIGHTS_KEY",
        },
        503
      );
    }

    console.log("Fetching live matches from API...");

    const today = new Date();
    const dateStr = today.toISOString().split('T')[0];
    const url = `https://football-highlights-api.p.rapidapi.com/matches?date=${dateStr}`;

    const response = await fetch(url, {
      method: "GET",
      headers: {
        "x-rapidapi-key": apiKey,
        "x-rapidapi-host": "football-highlights-api.p.rapidapi.com",
        "Content-Type": "application/json",
      },
    });

    console.log(`📊 API Response: ${response.status}`);

    // Report upstream failures with their real status codes. These used to be
    // flattened to `[]` with HTTP 200, which made a missing key, an exhausted
    // quota and a genuinely quiet day indistinguishable — and made the
    // client's 429 handling unreachable, because no 429 ever reached it.
    if (!response.ok) {
      const errorText = await response.text().catch(() => "");
      console.error(`Live matches API error ${response.status}: ${errorText}`);

      return c.json(
        {
          error:
            response.status === 429
              ? "429 Too Many Requests: RapidAPI daily quota exceeded"
              : `Live matches API request failed with status ${response.status}`,
          details: errorText,
          upstreamStatus: response.status,
        },
        response.status
      );
    }

    const responseText = await response.text();

    try {
      const parsed = JSON.parse(responseText);
      const data = Array.isArray(parsed) ? parsed : parsed.data || [];
      console.log(`Got ${data.length} matches from API`);
      return c.json(data);
    } catch (e) {
      console.error(`Live matches parse error: ${e}`);
      return c.json(
        {
          error: "Live matches upstream returned a non-JSON response",
          details: String(e),
        },
        502
      );
    }
  } catch (error) {
    console.error(`Live matches exception: ${error}`);
    return c.json({ error: "Failed to fetch live matches", details: String(error) }, 500);
  }
});

// Fetch detailed match information
app.get("/make-server-ed1dd9fb/match/:matchId", async (c) => {
  try {
    const apiKey = Deno.env.get("RAPIDAPI_FOOTBALL_HIGHLIGHTS_KEY");

    if (!apiKey) {
      console.log("Error fetching match details: RAPIDAPI_KEY environment variable not set");
      return c.json({ error: "API key not configured" }, 500);
    }

    const matchId = c.req.param("matchId");
    console.log(`Fetching details for match ID: ${matchId}`);

    const url = `https://football-highlights-api.p.rapidapi.com/football/matches/${matchId}`;
    console.log(`Match details API URL: ${url}`);

    const response = await fetch(url, {
      method: "GET",
      headers: {
        "x-rapidapi-key": apiKey,
        "x-rapidapi-host": "football-highlights-api.p.rapidapi.com",
      },
    });

    console.log(`Match details API response status: ${response.status}`);

    if (!response.ok) {
      const errorText = await response.text();
      console.log(`Error fetching match details from API: ${response.status} - ${errorText}`);

      return c.json({
        error: `Match details API request failed with status ${response.status}`,
        details: errorText,
        matchId: matchId,
        message: "Match details may not be available for this match."
      }, 200);
    }

    const contentType = response.headers.get("content-type");
    const responseText = await response.text();
    console.log(`Match details response (first 500 chars):`, responseText.substring(0, 500));

    let data;
    try {
      if (contentType?.includes("application/json") || responseText.trim().startsWith("{") || responseText.trim().startsWith("[")) {
        data = JSON.parse(responseText);
        console.log(`Successfully parsed match details JSON`);
      } else {
        console.log(`Non-JSON response received. Content type: ${contentType}`);
        return c.json({
          error: "Invalid API response format",
          message: "The match details API returned an unexpected response format.",
          matchId: matchId
        }, 200);
      }
    } catch (parseError) {
      console.log(`Failed to parse match details response: ${parseError}`);
      return c.json({
        error: "Failed to parse match details response",
        details: String(parseError),
        message: "Unable to process the match details data.",
        matchId: matchId
      }, 200);
    }

    // The API returns an array with a single match object
    const matchData = Array.isArray(data) ? data[0] : data;

    return c.json({
      success: true,
      match: matchData,
      matchId: matchId
    });
  } catch (error) {
    console.log(`Exception while fetching match details: ${error}`);
    return c.json({
      error: "Failed to fetch match details",
      details: String(error),
      message: "An error occurred while trying to fetch match details."
    }, 200);
  }
});

// Fetch starting lineups (formations, XI, substitutes) for a match.
//
// Proxies Highlightly's `/football/lineups/{matchId}` verbatim: the response
// shape varies by sport, so the client normalizes defensively. Lineups are
// typically published ~1h before kickoff — missing data is a normal state,
// not an error.
app.get("/make-server-ed1dd9fb/match-lineups/:matchId", async (c) => {
  try {
    const apiKey = Deno.env.get("RAPIDAPI_FOOTBALL_HIGHLIGHTS_KEY");

    if (!apiKey) {
      console.log("Error fetching match lineups: RAPIDAPI_KEY environment variable not set");
      return c.json({ error: "API key not configured" }, 500);
    }

    const matchId = c.req.param("matchId");
    console.log(`Fetching lineups for match ID: ${matchId}`);

    const url = `https://football-highlights-api.p.rapidapi.com/football/lineups/${matchId}`;

    const response = await fetch(url, {
      method: "GET",
      headers: {
        "x-rapidapi-key": apiKey,
        "x-rapidapi-host": "football-highlights-api.p.rapidapi.com",
      },
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.log(`Error fetching match lineups from API: ${response.status} - ${errorText}`);
      return c.json({
        error: `Match lineups API request failed with status ${response.status}`,
        details: errorText,
        matchId: matchId,
        message: "Lineups may not be available for this match yet."
      }, 200);
    }

    const responseText = await response.text();
    let data;
    try {
      data = responseText.trim().startsWith("{") || responseText.trim().startsWith("[")
        ? JSON.parse(responseText)
        : null;
      if (!data) throw new Error("empty response");
    } catch (parseError) {
      console.log(`Failed to parse match lineups response: ${parseError}`);
      return c.json({
        error: "Failed to parse match lineups response",
        details: String(parseError),
        matchId: matchId
      }, 200);
    }

    return c.json({
      success: true,
      lineups: data,
      matchId: matchId
    });
  } catch (error) {
    console.log(`Exception while fetching match lineups: ${error}`);
    return c.json({
      error: "Failed to fetch match lineups",
      details: String(error),
      message: "An error occurred while trying to fetch match lineups."
    }, 200);
  }
});

// Fetch prematch (or live) odds from Highlightly's odds endpoint.
//
// Query params (all optional, passed through from the client):
//   limit       - page size
//   offset      - page offset
//   timezone    - IANA tz (default Etc/UTC)
//   oddsType    - "prematch" (default) or "live"
//   bookmakerId - numeric bookmaker id (1 = Stake.com per caller default)
//   bookmakerName - bookmaker display name
//   matchId     - when set, filters the returned list to the single event
//                 whose slug/name/id matches, so a match-detail page can ask
//                 for just its own odds.
//
// Returns a normalized list: { bookmaker, matches: [ { id, homeTeam, awayTeam,
// league, kickoffAt, homeOdds, drawOdds, awayOdds } ] }. The raw provider
// payload is attached as `raw` for debugging but the UI only relies on the
// normalized fields.
app.get("/make-server-ed1dd9fb/odds", async (c) => {
  try {
    const apiKey = Deno.env.get("RAPIDAPI_SPORT_HIGHLIGHTS_KEY");

    if (!apiKey) {
      return c.json({
        success: false,
        error: "Odds endpoint is not configured",
        missing: "RAPIDAPI_SPORT_HIGHLIGHTS_KEY",
      }, 503);
    }

    const qs = new URLSearchParams();
    const passThrough = (name: string, fallback?: string) => {
      const v = c.req.query(name) ?? fallback;
      if (v != null && v !== "") qs.set(name, String(v));
    };
    passThrough("limit", "10");
    passThrough("offset", "0");
    passThrough("timezone", "Etc/UTC");
    passThrough("oddsType", "prematch");
    passThrough("bookmakerId");
    passThrough("bookmakerName");

    const url = `https://sport-highlights-api.p.rapidapi.com/football/odds?${qs.toString()}`;
    const response = await fetch(url, {
      method: "GET",
      headers: {
        "x-rapidapi-key": apiKey,
        "x-rapidapi-host": "sport-highlights-api.p.rapidapi.com",
      },
    });
    const text = await response.text();

    if (!response.ok) {
      return c.json({
        success: false,
        error: `Odds request failed with status ${response.status}`,
        details: text.slice(0, 500),
      }, response.status >= 500 ? 502 : response.status);
    }

    let data;
    try {
      data = text ? JSON.parse(text) : null;
    } catch (parseError) {
      return c.json({
        success: false,
        error: "Odds endpoint returned a non-JSON response",
        details: String(parseError),
      }, 502);
    }

    const normalized = normalizeOddsPayload(data);

    // Optional client-side filter: ?matchId=<id> trims to the matching event.
    const matchId = c.req.query("matchId");
    if (matchId) {
      normalized.matches = normalized.matches.filter((m) => String(m.id) === String(matchId));
    }

    return c.json({ success: true, ...normalized });
  } catch (error) {
    console.error(`Exception while fetching odds: ${error}`);
    return c.json({
      success: false,
      error: "Failed to fetch odds",
      details: String(error),
    }, 502);
  }
});

/**
 * Normalize the many shapes the Highlightly /football/odds endpoint has
 * returned: bare array, `{ data: [...] }`, `{ matches: [...] }`, `{ response:
 * { data: [...] } }`, plus per-entry layouts where odds live under
 * `odds.1X2.home` / `odds["1"].odd` / `homeOdds` etc.
 */
function normalizeOddsPayload(payload: unknown): {
  bookmaker: string;
  oddsType: string;
  matches: Array<{
    id: string;
    homeTeam: string;
    awayTeam: string;
    league: string;
    kickoffAt?: string;
    homeOdds: number | null;
    drawOdds: number | null;
    awayOdds: number | null;
  }>;
} {
  const out: ReturnType<typeof normalizeOddsPayload> = {
    bookmaker: "",
    oddsType: "prematch",
    matches: [],
  };

  const arr = extractOddsArray(payload);
  const rec = payload && typeof payload === "object" ? (payload as Record<string, unknown>) : {};
  out.bookmaker = String(rec.bookmakerName ?? rec.bookmaker ?? "");
  out.oddsType = String(rec.oddsType ?? "prematch");

  for (const raw of arr) {
    if (!raw || typeof raw !== "object") continue;
    const r = raw as Record<string, unknown>;
    const homeTeam = String(
      r.homeTeam ?? r.homeName ?? r.home_team ?? (r.home && typeof r.home === "object" ? (r.home as any).name : "") ?? "",
    );
    const awayTeam = String(
      r.awayTeam ?? r.awayName ?? r.away_team ?? (r.away && typeof r.away === "object" ? (r.away as any).name : "") ?? "",
    );
    if (!homeTeam && !awayTeam) continue;

    const { homeOdds, drawOdds, awayOdds } = extract1X2(r);

    out.matches.push({
      id: String(r.id ?? r.eventId ?? r.match_id ?? `${homeTeam}-${awayTeam}`),
      homeTeam,
      awayTeam,
      league: String(r.league ?? r.competition ?? r.tournamentName ?? (r.league && typeof r.league === "object" ? (r.league as any).name : "") ?? "Football"),
      kickoffAt: readOddsDate(r),
      homeOdds,
      drawOdds,
      awayOdds,
    });
  }

  return out;
}

function extractOddsArray(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (!value || typeof value !== "object") return [];
  const rec = value as Record<string, unknown>;
  for (const k of ["data", "matches", "events", "response", "result", "odds"]) {
    const v = (rec as any)[k];
    if (Array.isArray(v)) return v;
    if (v && typeof v === "object") return extractOddsArray(v);
  }
  return [];
}

function readOddsDate(r: Record<string, unknown>): string | undefined {
  for (const k of ["kickoffAt", "startTime", "startTimestamp", "date", "eventDate", "kickoff", "commence_time", "utcDate"]) {
    const v = (r as any)[k];
    if (typeof v === "string" && v) return v;
    if (typeof v === "number" && isFinite(v)) return new Date(v * (v < 1e12 ? 1000 : 1)).toISOString();
  }
  return undefined;
}

function parseOdd(v: unknown): number | null {
  if (v == null) return null;
  if (typeof v === "number") return isFinite(v) ? v : null;
  if (typeof v === "string") {
    const n = parseFloat(v.trim());
    return isFinite(n) ? n : null;
  }
  if (typeof v === "object") {
    const rec = v as Record<string, unknown>;
    for (const k of ["odd", "value", "price", "odds"]) {
      const parsed = parseOdd(rec[k]);
      if (parsed != null) return parsed;
    }
  }
  return null;
}

function extract1X2(r: Record<string, unknown>): { homeOdds: number | null; drawOdds: number | null; awayOdds: number | null } {
  // Try common layouts:
  //  odds: { "1X2": { home: x, draw: x, away: x } }
  //  odds: { "1": ..., "X": ..., "2": ... }
  //  homeOdds/drawOdds/awayOdds at the top level
  //  outcomes: [{type:"home", odd}, ...]
  let homeOdds = parseOdd((r as any).homeOdds ?? (r as any).home);
  let drawOdds = parseOdd((r as any).drawOdds ?? (r as any).draw);
  let awayOdds = parseOdd((r as any).awayOdds ?? (r as any).away);

  const oddsRec = (r as any).odds;
  if (oddsRec && typeof oddsRec === "object") {
    const oneXtwo = oddsRec["1X2"] ?? oddsRec["1x2"] ?? oddsRec.oneXtwo ?? oddsRec;
    if (oneXtwo && typeof oneXtwo === "object") {
      homeOdds = homeOdds ?? parseOdd(oneXtwo.home ?? oneXtwo["1"] ?? oneXtwo.homeOdds);
      drawOdds = drawOdds ?? parseOdd(oneXtwo.draw ?? oneXtwo["X"] ?? oneXtwo.drawOdds);
      awayOdds = awayOdds ?? parseOdd(oneXtwo.away ?? oneXtwo["2"] ?? oneXtwo.awayOdds);
    }
  }

  if (Array.isArray((r as any).outcomes)) {
    for (const o of (r as any).outcomes) {
      if (!o || typeof o !== "object") continue;
      const type = String(o.type ?? o.name ?? o.outcome ?? "").toLowerCase();
      if (/home|^1$|win1/.test(type)) homeOdds = homeOdds ?? parseOdd(o);
      else if (/draw|^x$/.test(type)) drawOdds = drawOdds ?? parseOdd(o);
      else if (/away|^2$|win2/.test(type)) awayOdds = awayOdds ?? parseOdd(o);
    }
  }

  return { homeOdds, drawOdds, awayOdds };
}

// Generic sport match listing endpoint backed by Highlightly
// (sport-highlights-api.p.rapidapi.com). The provider organises routes by
// sport prefix: /football/matches, /nba/matches, /mlb/matches, ... — we expose
// a single endpoint here and map the app's sport codes to the provider's
// prefix so callers don't hard-code RapidAPI host/path/key knowledge.
//
// Query params are forwarded verbatim except:
//   - `sport`  — app sport code (see SPORT_PREFIX_MAP below); default "nba"
//   - `season` — forced to 2026 when sport is nba (per product request)
//   - `timezone` defaults to Etc/UTC
//   - `limit` defaults to 100
//
// Returns { success, sport, providerPrefix, matches: [ normalized LiveMatch ] }
// where each entry is already shaped like the app's existing live-score feed
// so LiveScores/LiveScoreCard can render it alongside football with zero
// special cases.
app.get("/make-server-ed1dd9fb/sport-matches", async (c) => {
  try {
    const apiKey = Deno.env.get("RAPIDAPI_SPORT_HIGHLIGHTS_KEY");
    if (!apiKey) {
      return c.json({
        success: false,
        error: "Sport matches endpoint is not configured",
        missing: "RAPIDAPI_SPORT_HIGHLIGHTS_KEY",
      }, 503);
    }

    const sport = (c.req.query("sport") ?? "nba").toLowerCase();
    const prefix = SPORT_PREFIX_MAP[sport] ?? sport;

    const qs = new URLSearchParams();
    // Whitelist + forward known filters
    const forward = (name: string, fallback?: string) => {
      const v = c.req.query(name) ?? fallback;
      if (v != null && v !== "") qs.set(name, String(v));
    };
    forward("timezone", "Etc/UTC");
    forward("limit", "100");
    forward("offset", "0");
    forward("date");
    forward("league");
    forward("leagueId");
    forward("teamId");
    forward("homeTeamId");
    forward("awayTeamId");
    forward("homeTeamName");
    forward("awayTeamName");
    forward("homeTeamAbbreviation");
    forward("awayTeamAbbreviation");
    forward("homeTeamDisplayName");
    forward("awayTeamDisplayName");
    forward("status");
    forward("liveOnly");
    // Season: per request, NBA is pinned to 2026. Other sports honor the
    // client's season param if provided; otherwise omit (provider uses current).
    if (prefix === "nba") {
      qs.set("season", "2026");
    } else {
      forward("season");
    }

    const url = `https://sport-highlights-api.p.rapidapi.com/${prefix}/matches?${qs.toString()}`;
    console.log(`Sport matches [${sport} -> ${prefix}]: ${url}`);

    const response = await fetch(url, {
      method: "GET",
      headers: {
        "x-rapidapi-key": apiKey,
        "x-rapidapi-host": "sport-highlights-api.p.rapidapi.com",
        "Content-Type": "application/json",
      },
    });
    const text = await response.text();

    if (!response.ok) {
      return c.json({
        success: false,
        error: `Sport matches request failed with status ${response.status}`,
        details: text.slice(0, 500),
        sport,
      }, response.status >= 500 ? 502 : response.status);
    }

    let data;
    try { data = text ? JSON.parse(text) : null; }
    catch (parseError) {
      return c.json({
        success: false,
        error: "Sport matches returned a non-JSON response",
        details: String(parseError),
      }, 502);
    }

    const list = extractHighlightlyMatchArray(data);
    const matches = list
      .map((raw) => normalizeHighlightlyMatch(raw, prefix))
      .filter((m): m is ReturnType<typeof normalizeHighlightlyMatch> & {} => m !== null);

    return c.json({
      success: true,
      sport,
      providerPrefix: prefix,
      matches,
      count: matches.length,
    });
  } catch (error) {
    console.error(`Exception while fetching sport matches: ${error}`);
    return c.json({
      success: false,
      error: "Failed to fetch sport matches",
      details: String(error),
    }, 502);
  }
});

const SPORT_PREFIX_MAP: Record<string, string> = {
  nba: "nba",
  basketball: "nba",
  bball: "nba",
  football: "football",
  soccer: "football",
  epl: "football",
  mlb: "mlb",
  baseball: "mlb",
  nfl: "nfl",
  nhl: "nhl",
  tennis: "tennis",
};

function extractHighlightlyMatchArray(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (!value || typeof value !== "object") return [];
  const rec = value as Record<string, unknown>;
  for (const k of ["events", "matches", "data", "response", "result", "items"]) {
    const v = (rec as any)[k];
    if (Array.isArray(v)) return v;
    if (v && typeof v === "object") return extractHighlightlyMatchArray(v);
  }
  return [];
}

function teamName(team: unknown): string {
  if (!team) return "";
  if (typeof team === "string") return team;
  const r = team as Record<string, unknown>;
  return String(
    r.displayName ?? r.name ?? r.fullName ?? r.shortName ?? r.teamName ?? r.abbreviation ?? "",
  );
}

function teamAbbr(team: unknown, fallbackName: string): string {
  if (team && typeof team === "object") {
    const r = team as Record<string, unknown>;
    const ab = r.abbreviation ?? r.abbr ?? r.shortName;
    if (typeof ab === "string" && ab.trim()) return ab.trim().toUpperCase();
  }
  return fallbackName.slice(0, 3).toUpperCase();
}

function teamColor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash);
  const palette = ["#E31837","#00338D","#003594","#004687","#AA0000","#203731","#552583","#007A33","#98002E","#1D428A","#0E2240","#1D1160","#C60C30","#0851BA","#6CABDE","#EF0107","#C8102E","#0051BA","#0C2C56","#BD3039","#005A9C","#FD5000","#001F3F","#FF4136"];
  return palette[Math.abs(hash) % palette.length];
}

function readState(raw: Record<string, unknown>): {
  status: "scheduled" | "live" | "halftime" | "final";
  homeScore: number;
  awayScore: number;
  time?: string;
  minute?: string;
  kickoffAt?: string;
} {
  // Highlightly responses use state.description ("Not Started", "First Half",
  // "Finished", ...), state.clock ("Q2 5:42"), state.score.home/away.
  const state = (raw.state && typeof raw.state === "object" ? raw.state : {}) as Record<string, unknown>;
  const desc = String(state.description ?? raw.status ?? "").toLowerCase();

  const parseScore = (s: unknown) => {
    if (s == null) return 0;
    const n = typeof s === "number" ? s : parseInt(String(s), 10);
    return Number.isFinite(n) ? n : 0;
  };
  const scoreObj = (state.score && typeof state.score === "object" ? state.score : {}) as Record<string, unknown>;
  let homeScore = parseScore(scoreObj.home ?? scoreObj.homeScore ?? raw.homeScore ?? raw.home_score);
  let awayScore = parseScore(scoreObj.away ?? scoreObj.awayScore ?? raw.awayScore ?? raw.away_score);

  let status: ReturnType<typeof readState>["status"] = "scheduled";
  if (/\b(finished|final|ended|ft|after[-\s]?pen|full[\s-]?time)\b/.test(desc)) status = "final";
  else if (/\b(halftime|half[\s-]?time|ht|quarter[\s-]?break|intermission|break)\b/.test(desc)) status = "halftime";
  else if (/\b(live|in[\s-]?play|in[\s-]?progress|q[1-4]|first|second|third|fourth|overtime|ot|period)\b/.test(desc)) status = "live";
  else status = "scheduled";

  const kickoffAt = toIsoString(raw.date ?? raw.startTime ?? raw.startTimestamp ?? raw.utcDate ?? state.startTimestamp);
  const clock = typeof state.clock === "string" ? state.clock : undefined;
  const minute = typeof state.minute === "string" ? state.minute : (clock && /^\d+$/.test(clock) ? `${clock}'` : clock);

  return { status, homeScore, awayScore, time: status === "final" ? "FT" : (clock ?? (status === "scheduled" ? "" : undefined)), minute: status === "live" ? minute : undefined, kickoffAt };
}

function toIsoString(v: unknown): string | undefined {
  if (v == null) return undefined;
  if (typeof v === "number") {
    const ms = v < 1e12 ? v * 1000 : v;
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
  }
  if (typeof v === "string") {
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
  }
  return undefined;
}

function normalizeHighlightlyMatch(raw: unknown, prefix: string) {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const homeRaw = r.homeTeam ?? r.home ?? r.teams?.[0] ?? r.home;
  const awayRaw = r.awayTeam ?? r.away ?? r.teams?.[1] ?? r.away;
  const homeTeam = teamName(homeRaw);
  const awayTeam = teamName(awayRaw);
  if (!homeTeam && !awayTeam) return null;

  const s = readState(r);
  const leagueRaw = r.league ?? r.tournament ?? r.competition;
  const league = typeof leagueRaw === "object" && leagueRaw
    ? teamName(leagueRaw) || String((leagueRaw as Record<string, unknown>).name ?? (prefix === "nba" ? "NBA" : "Sports"))
    : String(leagueRaw ?? (prefix === "nba" ? "NBA" : prefix === "mlb" ? "MLB" : prefix === "nfl" ? "NFL" : prefix === "nhl" ? "NHL" : "Sports"));

  const sport =
    prefix === "nba" ? "basketball" :
    prefix === "mlb" ? "baseball" :
    prefix === "nfl" || prefix === "nhl" ? "football" :
    "football";

  const rawId = r.id ?? r.eventId ?? r.matchId;
  const numericId = typeof rawId === "number" ? rawId : parseInt(String(rawId), 10);
  const id = Number.isFinite(numericId) ? numericId : Math.abs(
    // deterministic fallback id
    (homeTeam + awayTeam + league).split("").reduce((h, c) => h * 31 + c.charCodeAt(0), 7),
  ) % 2000000000;

  return {
    id,
    sport,
    league: league || (prefix === "nba" ? "NBA" : "Sports"),
    homeTeam,
    awayTeam,
    homeScore: s.homeScore,
    awayScore: s.awayScore,
    time: s.time ?? (s.status === "scheduled" ? "TBD" : "LIVE"),
    status: s.status,
    minute: s.minute,
    kickoffAt: s.kickoffAt,
    homeColor: (homeRaw && typeof homeRaw === "object" && typeof (homeRaw as any).color === "string")
      ? (homeRaw as any).color : teamColor(homeTeam),
    awayColor: (awayRaw && typeof awayRaw === "object" && typeof (awayRaw as any).color === "string")
      ? (awayRaw as any).color : teamColor(awayTeam),
    homeAbbr: teamAbbr(homeRaw, homeTeam),
    awayAbbr: teamAbbr(awayRaw, awayTeam),
    homeLogo: homeRaw && typeof homeRaw === "object" ? ((homeRaw as any).logo ?? (homeRaw as any).image) : undefined,
    awayLogo: awayRaw && typeof awayRaw === "object" ? ((awayRaw as any).logo ?? (awayRaw as any).image) : undefined,
    leagueLogo: leagueRaw && typeof leagueRaw === "object" ? ((leagueRaw as any).logo ?? (leagueRaw as any).image) : undefined,
  };
}

// Fetch per-match team statistics (possession, shots, shots on target,
// corners, fouls, cards, passes, expected goals, ...) from the sport-highlights
// (Highlightly) football API. Returns a compact label -> [home, away] mapping
// so the client can render the same stats bars regardless of upstream shape.
//
// Route is proxied to keep the RapidAPI key on the server — the browser only
// ever sees anon-auth'd calls to the project's supabase.co domain.
app.get("/make-server-ed1dd9fb/match-statistics/:matchId", async (c) => {
  try {
    const apiKey = Deno.env.get("RAPIDAPI_SPORT_HIGHLIGHTS_KEY");

    if (!apiKey) {
      return c.json({
        success: false,
        error: "Match statistics endpoint is not configured",
        missing: "RAPIDAPI_SPORT_HIGHLIGHTS_KEY",
      }, 503);
    }

    const matchId = c.req.param("matchId");
    const url = `https://sport-highlights-api.p.rapidapi.com/football/statistics/${encodeURIComponent(matchId)}`;

    const response = await fetch(url, {
      method: "GET",
      headers: {
        "x-rapidapi-key": apiKey,
        "x-rapidapi-host": "sport-highlights-api.p.rapidapi.com",
        "Content-Type": "application/json",
      },
    });

    const text = await response.text();

    if (!response.ok) {
      return c.json({
        success: false,
        error: `Statistics request failed with status ${response.status}`,
        details: text.slice(0, 500),
        matchId,
      }, response.status >= 500 ? 502 : response.status);
    }

    let data;
    try {
      data = text ? JSON.parse(text) : null;
    } catch (parseError) {
      return c.json({
        success: false,
        error: "Statistics endpoint returned a non-JSON response",
        details: String(parseError),
      }, 502);
    }

    return c.json({
      success: true,
      matchId,
      statistics: normalizeMatchStatistics(data),
      raw: data,
    });
  } catch (error) {
    console.error(`Exception while fetching match statistics: ${error}`);
    return c.json({
      success: false,
      error: "Failed to fetch match statistics",
      details: String(error),
    }, 502);
  }
});

/**
 * Normalize the Highlightly /football/statistics/{id} response into a plain
 * `{ label: [home, away] }` shape the UI can render directly.
 *
 * The provider has returned several shapes across versions (see Highlightly
 * docs): a flat object with home/away sub-objects, an array of per-stat
 * entries with period ("all", "1h", "2h"), and a `statistics` envelope. This
 * extractor walks them all and merges by a canonical label so the UI never
 * needs to know which variant it got.
 */
function normalizeMatchStatistics(data: unknown): Record<string, [string, string]> {
  const out: Record<string, [string, string]> = {};
  if (!data || typeof data !== "object") return out;

  const add = (label: string, home: unknown, away: unknown) => {
    if (home == null && away == null) return;
    const key = label.trim();
    if (!key) return;
    out[key] = [formatStat(home), formatStat(away)];
  };

  // Shape 1: { home: { statistics: {...} }, away: { statistics: {...} } }
  const record = data as Record<string, unknown>;
  const homeRec = findTeamRecord(record, "home");
  const awayRec = findTeamRecord(record, "away");

  if (homeRec && awayRec) {
    // Recurse into whichever side the provider used for stat lists.
    mergeTeamObjects(add, homeRec, awayRec);
  }

  // Shape 2: { statistics: [ {name, period, home, away}, ... ] } or { data: [...] }
  for (const key of ["statistics", "data", "response", "result"]) {
    const v = (record as any)[key];
    if (Array.isArray(v)) {
      for (const entry of v) mergeStatEntry(add, entry);
    } else if (v && typeof v === "object") {
      // Nested { all: [...], "1h": [...], "2h": [...] } — prefer "all".
      const all = (v as any).all;
      const list = Array.isArray(all) ? all : (Array.isArray((v as any).regular) ? (v as any).regular : null);
      if (Array.isArray(list)) for (const entry of list) mergeStatEntry(add, entry);
    }
  }

  return out;
}

function findTeamRecord(root: Record<string, unknown>, side: "home" | "away"): Record<string, unknown> | null {
  const v = (root as any)[side];
  if (v && typeof v === "object") return v as Record<string, unknown>;
  const teams = (root as any).teams;
  if (teams && typeof teams === "object") {
    const t = (teams as any)[side];
    if (t && typeof t === "object") return t as Record<string, unknown>;
  }
  return null;
}

function mergeTeamObjects(
  add: (label: string, h: unknown, a: unknown) => void,
  home: Record<string, unknown>,
  away: Record<string, unknown>,
) {
  // Try statistics/homeStatistics/statistics.all first.
  const pickStats = (rec: Record<string, unknown>): Record<string, unknown> | null => {
    for (const k of ["statistics", "stats", "teamStatistics"]) {
      const v = (rec as any)[k];
      if (v && typeof v === "object" && !Array.isArray(v)) {
        // { all: {...} } vs flat
        if ((v as any).all && typeof (v as any).all === "object" && !Array.isArray((v as any).all)) {
          return (v as any).all;
        }
        return v;
      }
    }
    return rec;
  };
  const hStats = pickStats(home);
  const aStats = pickStats(away);
  if (!hStats || !aStats) return;

  const keys = new Set([...Object.keys(hStats), ...Object.keys(aStats)]);
  for (const rawKey of keys) {
    if (rawKey === "team" || rawKey === "teamId" || rawKey === "id" || rawKey === "name") continue;
    const hv = (hStats as any)[rawKey];
    const av = (aStats as any)[rawKey];
    add(humanizeStatKey(rawKey), hv, av);
  }
}

function mergeStatEntry(
  add: (label: string, h: unknown, a: unknown) => void,
  entry: unknown,
) {
  if (!entry || typeof entry !== "object") return;
  const e = entry as Record<string, unknown>;
  // Skip period-specific entries when a period is present and not "all"/"match"/"ft"/"regular"
  const period = String(e.period ?? e.periodName ?? "").toLowerCase();
  if (period && !/^(all|match|ft|full|regular|total|90|game)$/.test(period)) return;
  const label = String(e.name ?? e.statName ?? e.label ?? e.stat ?? e.type ?? "").trim();
  if (!label) return;
  add(humanizeStatKey(label), e.home ?? e.homeValue ?? e.homeTeam, e.away ?? e.awayValue ?? e.awayTeam);
}

/** Coerce a stat cell to string. Numbers get % appended for possession/accuracy stats by label later. */
function formatStat(value: unknown): string {
  if (value == null) return "—";
  if (typeof value === "number") return Number.isFinite(value) ? String(Math.round(value * 100) / 100) : "—";
  if (typeof value === "string") return value.trim() || "—";
  if (typeof value === "object") {
    const rec = value as Record<string, unknown>;
    for (const k of ["value", "total", "displayValue", "display", "count"]) {
      if (rec[k] != null) return formatStat(rec[k]);
    }
  }
  return String(value);
}

const STAT_KEY_ALIASES: Record<string, string> = {
  "ballpossession": "Possession",
  "ballpossessionpct": "Possession",
  "possession": "Possession",
  "ballpossession%": "Possession",
  "shots": "Shots",
  "shotstotal": "Shots",
  "totalshots": "Shots",
  "shotsontarget": "Shots on Target",
  "shotsongoal": "Shots on Target",
  "shotsofftarget": "Shots off Target",
  "corners": "Corners",
  "cornerkicks": "Corners",
  "fouls": "Fouls",
  "foulscommitted": "Fouls",
  "yellowcards": "Yellow Cards",
  "yellowcard": "Yellow Cards",
  "redcards": "Red Cards",
  "redcard": "Red Cards",
  "offsides": "Offsides",
  "passes": "Passes",
  "passesaccurate": "Passes Completed",
  "passaccuracy": "Pass Accuracy",
  "passaccuracy%": "Pass Accuracy",
  "expectedgoals": "Expected Goals (xG)",
  "xg": "Expected Goals (xG)",
  "saves": "Saves",
  "goalkeepersaves": "Saves",
  "tackles": "Tackles",
  "interceptions": "Interceptions",
  "dangerousattacks": "Dangerous Attacks",
  "attacks": "Attacks",
};

function humanizeStatKey(key: string): string {
  const normalized = key
    .toLowerCase()
    .replace(/[_-]/g, "")
    .replace(/\s+/g, "")
    .replace(/pct$/, "%")
    .replace(/%$/, "%");
  if (STAT_KEY_ALIASES[normalized]) return STAT_KEY_ALIASES[normalized];
  // Convert camelCase / kebab to Title Case.
  return key
    .replace(/[_-]+/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();
}

// Fetch a stream link for one live football match.
//
// The path segment is the `id` returned by the same provider's /all-match
// endpoint (e.g. "pxwrxlhyljyvryk"). Earlier revisions built a human-readable
// slug from team/league/id and passed that here, but the stream provider does
// not resolve such slugs — it only recognises the opaque ids it itself
// issued. The client now forwards the provider id unchanged.
app.get("/make-server-ed1dd9fb/stream/:matchId", async (c) => {
  const matchId = c.req.param("matchId");

  if (!matchId) {
    return c.json({ error: "A match id is required" }, 400);
  }

  try {
    const apiKey = Deno.env.get("RAPIDAPI_FOOTBALL_LIVE_STREAM_KEY");

    if (!apiKey) {
      console.log("Stream endpoint is not configured: RAPIDAPI_FOOTBALL_LIVE_STREAM_KEY is not set");
      return c.json(
        {
          error: "Stream endpoint is not configured",
          missing: "RAPIDAPI_FOOTBALL_LIVE_STREAM_KEY",
          matchId,
          message: "The server is missing its stream-provider API key.",
        },
        503,
      );
    }

    const url = `https://football-live-stream-api.p.rapidapi.com/link/${encodeURIComponent(matchId)}`;
    const response = await fetch(url, {
      method: "GET",
      headers: {
        "x-rapidapi-key": apiKey,
        "x-rapidapi-host": "football-live-stream-api.p.rapidapi.com",
        "Content-Type": "application/json",
      },
    });

    console.log(`Football Live Stream API response status: ${response.status} for id ${matchId}`);

    const responseText = await response.text();
    if (!response.ok) {
      // A 404 from the provider generally means "no stream yet" — most
      // providers only publish the HLS link a few minutes before kickoff.
      const isNoCoverage = response.status === 404 || response.status === 400;
      return c.json(
        {
          error: isNoCoverage
            ? "No live stream is available for this match yet."
            : `Stream API request failed with status ${response.status}`,
          details: responseText,
          matchId,
          upstreamStatus: response.status,
          message: isNoCoverage
            ? "The stream link is usually published 5–15 minutes before kickoff. Try again closer to start time, or pick a match that is already in play."
            : "The stream provider returned an error.",
        },
        response.status,
      );
    }

    if (!responseText.trim()) {
      return c.json(
        {
          error: "No stream data available for this match",
          matchId,
          message: "The stream provider returned an empty response for this match.",
        },
        404,
      );
    }

    // The provider returns { url: "https://..." } (JSON) on success. Keep the
    // raw payload intact too, so the client's URL extractor can fall back to
    // regex/iframe parsing if the provider ever changes shape.
    let streamUrl: string | null = null;
    try {
      const parsed = JSON.parse(responseText);
      if (parsed && typeof parsed === "object") {
        const candidate = (parsed as Record<string, unknown>).url;
        if (typeof candidate === "string") streamUrl = candidate;
      }
    } catch {
      // Plain-text URL responses are fine too.
    }

    return c.json({
      success: true,
      streamData: responseText,
      streamUrl,
      matchId,
    });
  } catch (error) {
    console.error(`Exception while fetching stream link: ${error}`);
    return c.json(
      {
        error: "Failed to fetch stream link",
        details: String(error),
        matchId,
        message: "An error occurred while trying to fetch the stream. Please try again later.",
      },
      502,
    );
  }
});

// Fetch live match candidates for the stream cards.
//
// IMPORTANT: This listing MUST come from the SAME provider that serves
// `/stream/:id` (football-live-stream-api.p.rapidapi.com). The per-match link
// endpoint requires the provider's own `id` field — constructing a slug from
// team names (as an earlier revision did) will never resolve because the IDs
// are opaque strings like "pxwrxlhyljyvryk", not human-readable slugs.
// Keeping the listing and the link call on one provider guarantees the id we
// pass to `/link/{id}` is the one the provider issued.
app.get("/make-server-ed1dd9fb/streams/live", async (c) => {
  try {
    const apiKey = Deno.env.get("RAPIDAPI_FOOTBALL_LIVE_STREAM_KEY");

    if (!apiKey) {
      // Fall back to the AllSports listing when the stream-provider key is
      // missing, but clearly label those cards as listing-only: they have no
      // usable stream id, so clicking Watch Live must show a friendly message
      // rather than a misleading 404 slug.
      const allSportsKey = Deno.env.get("RAPIDAPI_ALLSPORTS_KEY");
      if (allSportsKey) {
        console.log(
          "Stream link key missing; falling back to AllSports listing (stream links will be unavailable)."
        );
        const matchesResponse = await fetch(
          "https://allsportsapi2.p.rapidapi.com/api/matches/live",
          {
            method: "GET",
            headers: {
              "x-rapidapi-key": allSportsKey,
              "x-rapidapi-host": "allsportsapi2.p.rapidapi.com",
              "Content-Type": "application/json",
            },
          },
        );
        const responseText = await matchesResponse.text();
        if (!matchesResponse.ok) {
          return c.json(
            {
              error: "Failed to fetch live stream matches",
              details: responseText,
              upstreamStatus: matchesResponse.status,
            },
            matchesResponse.status,
          );
        }
        let matchesData: unknown;
        try {
          matchesData = responseText ? JSON.parse(responseText) : null;
        } catch (parseErr) {
          return c.json(
            { error: "Live streams upstream returned a non-JSON response", details: String(parseErr) },
            502,
          );
        }
        const matches = extractLiveMatchArray(matchesData).map((m) => ({
          ...(m && typeof m === "object" ? m : {}),
          // Tag these so the client knows the stream id is unavailable.
          _streamUnavailable: true,
        }));
        return c.json({
          success: true,
          matches,
          count: matches.length,
          streamLinksAvailable: false,
          note: "Listing provided by AllSports; stream links require RAPIDAPI_FOOTBALL_LIVE_STREAM_KEY.",
        });
      }

      console.log(
        "Streams listing is not configured: RAPIDAPI_FOOTBALL_LIVE_STREAM_KEY is not set"
      );
      return c.json(
        {
          error: "Streams listing is not configured",
          missing: "RAPIDAPI_FOOTBALL_LIVE_STREAM_KEY",
        },
        503,
      );
    }

    // Primary: fetch live + upcoming matches from the same provider that
    // issues stream ids, so each card carries a real id usable with /link/{id}.
    const matchesResponse = await fetch(
      "https://football-live-stream-api.p.rapidapi.com/all-match",
      {
        method: "GET",
        headers: {
          "x-rapidapi-key": apiKey,
          "x-rapidapi-host": "football-live-stream-api.p.rapidapi.com",
          "Content-Type": "application/json",
        },
      },
    );

    const responseText = await matchesResponse.text();
    if (!matchesResponse.ok) {
      console.log(`Error fetching matches for streams: ${matchesResponse.status}`);
      return c.json(
        {
          error: "Failed to fetch live stream matches",
          details: responseText,
          upstreamStatus: matchesResponse.status,
        },
        matchesResponse.status,
      );
    }

    let matchesData: unknown;
    try {
      matchesData = responseText ? JSON.parse(responseText) : null;
    } catch (error) {
      console.error(`Live streams parse error: ${error}`);
      return c.json(
        {
          error: "Live streams upstream returned a non-JSON response",
          details: String(error),
        },
        502,
      );
    }

    // Provider wraps the list in `{ result: [...] }`. Also accept a bare
    // array for resilience.
    let matches: unknown[] = [];
    if (Array.isArray(matchesData)) {
      matches = matchesData;
    } else if (matchesData && typeof matchesData === "object") {
      const rec = matchesData as Record<string, unknown>;
      if (Array.isArray(rec.result)) matches = rec.result;
      else matches = extractLiveMatchArray(matchesData);
    }

    console.log(`Found ${matches.length} stream-provider match candidates`);

    return c.json({
      success: true,
      matches,
      count: matches.length,
      streamLinksAvailable: true,
      note: "Use /stream/:id with the match's own `id` field to get the stream link.",
    });
  } catch (error) {
    console.error(`Exception while fetching live streams: ${error}`);
    return c.json({ error: "Failed to fetch live streams", details: String(error) }, 502);
  }
});

// Fetch video highlights for a single finished match.
//
// This uses the same Free Football highlights provider that powers the
// `/highlights` list endpoint (free-football-api-data.p.rapidapi.com). The
// previous implementation called `live-football-streaming-api.p.rapidapi.com`,
// which is a *live streaming* product — it only serves HLS links for in-play
// games and never returns the recap/goal clips users expect from a
// "Highlights" button on a finished match.
//
// The provider accepts `?matchId=<id>` to filter the global highlights feed to
// a single fixture. To stay defensive we also accept the caller's home/away
// names and do a fuzzy title match against the returned clips.
app.get("/make-server-ed1dd9fb/highlights/:matchId", async (c) => {
  try {
    const apiKey =
      Deno.env.get("RAPIDAPI_FREE_FOOTBALL_HIGHLIGHTS_KEY") ||
      Deno.env.get("RAPIDAPI_FREE_FOOTBALL_API_DATA_HIGHLIGHTS_KEY");

    if (!apiKey) {
      return c.json({
        success: false,
        error: "Highlights not configured",
        missing: "RAPIDAPI_FREE_FOOTBALL_HIGHLIGHTS_KEY",
        message: "The server is missing its highlights API key.",
      }, 503);
    }

    const matchId = c.req.param("matchId");
    const homeName = (c.req.query("home") || "").toLowerCase();
    const awayName = (c.req.query("away") || "").toLowerCase();

    const endpoint = `https://free-football-api-data.p.rapidapi.com/football-event-highlights${
      matchId ? `?matchId=${encodeURIComponent(matchId)}` : ""
    }`;

    const response = await fetch(endpoint, {
      method: "GET",
      headers: {
        "x-rapidapi-key": apiKey,
        "x-rapidapi-host": "free-football-api-data.p.rapidapi.com",
        "Content-Type": "application/json",
      },
    });

    const responseText = await response.text();

    if (!response.ok) {
      return c.json({
        success: false,
        error: `Highlights request failed with status ${response.status}`,
        details: responseText.slice(0, 500),
        matchId,
      }, response.status);
    }

    let data;
    try {
      data = responseText ? JSON.parse(responseText) : null;
    } catch (parseError) {
      return c.json({
        success: false,
        error: "Highlights returned a non-JSON response",
        details: String(parseError),
      }, 502);
    }

    // Pull clip list out of common envelopes: `data`, `highlights`, `response`, `events`, bare array.
    const clips = extractHighlightClips(data);

    // If a matchId was provided but the provider ignored it (some free-tier
    // keys always return the global feed), fall back to a team-name title
    // match so users still see the right game's goals.
    const filtered = (homeName || awayName)
      ? clips.filter((clip) => {
          const t = String(clip.title ?? clip.name ?? "").toLowerCase();
          return (homeName && fuzzyTeamInTitle(homeName, t)) ||
                 (awayName && fuzzyTeamInTitle(awayName, t));
        })
      : clips;

    const selected = filtered.length > 0 ? filtered : clips;

    return c.json({
      success: true,
      highlights: selected,
      matchId,
      count: selected.length,
    });
  } catch (error) {
    console.error(`Exception while fetching highlights for match: ${error}`);
    return c.json({
      success: false,
      error: "Failed to fetch highlights",
      details: String(error),
    }, 502);
  }
});

// Fetch a list of recently-finished matches with their highlights attached.
//
// Combines three signals so the Highlights page can show finished games even
// when the primary scores feed only lists live/scheduled matches:
//   1. The free-football highlights feed (video clips + match metadata).
//   2. Today's football-highlights-api `/matches` feed, filtered to finished state.
// Either source alone is enough to render the page; matches present in both
// have their highlight videos attached.
app.get("/make-server-ed1dd9fb/highlights/finished", async (c) => {
  const highlightsKey =
    Deno.env.get("RAPIDAPI_FREE_FOOTBALL_HIGHLIGHTS_KEY") ||
    Deno.env.get("RAPIDAPI_FREE_FOOTBALL_API_DATA_HIGHLIGHTS_KEY");
  const matchesKey = Deno.env.get("RAPIDAPI_FOOTBALL_HIGHLIGHTS_KEY");

  const [hlRes, matchesRes] = await Promise.all([
    highlightsKey
      ? fetch("https://free-football-api-data.p.rapidapi.com/football-event-highlights", {
          headers: {
            "x-rapidapi-key": highlightsKey,
            "x-rapidapi-host": "free-football-api-data.p.rapidapi.com",
          },
        }).catch((e) => ({ ok: false, error: String(e) }))
      : Promise.resolve(null),
    matchesKey
      ? fetch(`https://football-highlights-api.p.rapidapi.com/matches?date=${new Date().toISOString().split("T")[0]}`, {
          headers: {
            "x-rapidapi-key": matchesKey,
            "x-rapidapi-host": "football-highlights-api.p.rapidapi.com",
          },
        }).catch((e) => ({ ok: false, error: String(e) }))
      : Promise.resolve(null),
  ]);

  const out: FinishedMatchHighlight[] = [];
  const byKey = new Map<string, number>();
  const upsert = (m: Omit<FinishedMatchHighlight, "id"> & { id?: string }) => {
    const key = `${m.homeTeam.toLowerCase()}|${m.awayTeam.toLowerCase()}`;
    if (byKey.has(key)) {
      const idx = byKey.get(key)!;
      out[idx] = { ...out[idx], ...m, videos: [...(out[idx]!.videos || []), ...(m.videos || [])] };
    } else {
      byKey.set(key, out.length);
      out.push({ id: m.id || key, ...m, videos: m.videos || [] });
    }
  };

  if (hlRes && "ok" in hlRes && hlRes.ok) {
    try {
      const text = await (hlRes as Response).text();
      const data = text ? JSON.parse(text) : null;
      for (const clip of extractHighlightClips(data)) {
        upsert({
          id: String(clip.matchId ?? clip.id ?? ""),
          homeTeam: clip.homeTeam ?? clip.home ?? "",
          awayTeam: clip.awayTeam ?? clip.away ?? "",
          league: clip.league ?? clip.competition ?? "Football",
          homeScore: typeof clip.homeScore === "number" ? clip.homeScore : undefined,
          awayScore: typeof clip.awayScore === "number" ? clip.awayScore : undefined,
          finishedAt: clip.date ?? clip.publishedAt ?? undefined,
          videos: [
            {
              title: clip.title ?? "Match Highlights",
              url: clip.url ?? clip.videoUrl ?? clip.embedUrl ?? "",
              thumbnail: clip.thumbnail ?? clip.image ?? "",
              duration: clip.duration,
              category: clip.category,
            },
          ].filter((v) => v.url),
        });
      }
    } catch (e) {
      console.warn("Failed to parse highlights list:", e);
    }
  }

  if (matchesRes && "ok" in matchesRes && matchesRes.ok) {
    try {
      const text = await (matchesRes as Response).text();
      const data = text ? JSON.parse(text) : null;
      const arr = Array.isArray(data)
        ? data
        : (Array.isArray((data as any)?.data) ? (data as any).data : []);
      for (const raw of arr) {
        if (!raw || typeof raw !== "object") continue;
        // Only finished fixtures.
        const state = raw.state && typeof raw.state === "object" ? (raw.state as Record<string, unknown>) : {};
        const desc = String(state.description ?? raw.status ?? "").toLowerCase();
        if (!/\b(finished|final|ended|full[\s-]?time|ft|aet|after[\s-]?pen)\b/.test(desc)) continue;

        const home = raw.homeTeam?.name ?? raw.home?.name ?? raw.home_name ?? raw.homeTeam ?? "";
        const away = raw.awayTeam?.name ?? raw.away?.name ?? raw.away_name ?? raw.awayTeam ?? "";
        // Parse score "1 - 0" or "1-0"
        let homeScore = 0;
        let awayScore = 0;
        const scoreRaw = state?.score?.current;
        if (typeof scoreRaw === "string") {
          const parts = scoreRaw.split(/\s*[-–:]\s*/).map((s) => parseInt(s.trim(), 10));
          if (parts.length >= 2) {
            homeScore = Number.isFinite(parts[0]) ? parts[0] : 0;
            awayScore = Number.isFinite(parts[1]) ? parts[1] : 0;
          }
        } else {
          homeScore = parseInt(String(raw.homeScore ?? raw.home_score ?? "0"), 10) || 0;
          awayScore = parseInt(String(raw.awayScore ?? raw.away_score ?? "0"), 10) || 0;
        }

        upsert({
          id: String(raw.id ?? raw.match_id ?? ""),
          homeTeam: String(home),
          awayTeam: String(away),
          league: String(raw.league?.name ?? raw.tournament?.name ?? raw.league ?? "Football"),
          homeScore,
          awayScore,
          finishedAt: raw.date ?? raw.utcDate ?? state?.startTimestamp,
          videos: [],
        });
      }
    } catch (e) {
      console.warn("Failed to parse finished matches list:", e);
    }
  }

  return c.json({
    success: true,
    matches: out.filter((m) => m.homeTeam && m.awayTeam),
    count: out.length,
    note: !highlightsKey
      ? "Highlights provider key missing; only match metadata is returned."
      : undefined,
  });
});

interface HighlightVideo {
  title: string;
  url: string;
  thumbnail?: string;
  duration?: string;
  category?: string;
}

interface FinishedMatchHighlight {
  id: string;
  homeTeam: string;
  awayTeam: string;
  league: string;
  homeScore?: number;
  awayScore?: number;
  finishedAt?: string;
  videos: HighlightVideo[];
}

/** Walk arbitrary provider envelopes and collect highlight clip objects. */
function extractHighlightClips(value: unknown, out: Record<string, unknown>[] = []): Record<string, unknown>[] {
  if (!value) return out;
  if (Array.isArray(value)) {
    for (const v of value) extractHighlightClips(v, out);
    return out;
  }
  if (typeof value !== "object") return out;
  const rec = value as Record<string, unknown>;

  // Heuristic: an object with a url/embedUrl + title counts as a clip.
  const candidateUrl = rec.url ?? rec.videoUrl ?? rec.embedUrl ?? rec.link ?? rec.video_url;
  const candidateTitle = rec.title ?? rec.name ?? rec.headline;
  if (typeof candidateUrl === "string" && /^https?:/.test(candidateUrl)) {
    out.push(rec);
    return out;
  }
  // Otherwise descend into known container keys.
  for (const key of ["highlights", "data", "response", "events", "matches", "result", "videos", "clips"]) {
    if (key in rec) extractHighlightClips(rec[key], out);
  }
  // If there was a title but no direct URL, treat it as a clip entry anyway
  // (url may be nested inside `videos`/`links` which descent will find).
  if (typeof candidateTitle === "string" && (rec.videos || rec.links)) {
    // already descended
  }
  return out;
}

/** Very small fuzzy matcher — strip punctuation/accents and look for the
 *  shortest unique prefix of the team name inside the title. */
function fuzzyTeamInTitle(teamRaw: string, title: string): boolean {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, " ").replace(/\s+/g, " ").trim();
  const team = norm(teamRaw);
  const t = norm(title);
  if (!team) return false;
  if (t.includes(team)) return true;
  // First 4+ characters catch most club names ("Arsenal", "Chelsea", "Manche"
  // covers "Manchester City/United").
  if (team.length >= 4 && t.includes(team.slice(0, 5))) return true;
  return false;
}

// Fetch all available highlights from Free API Live Football Data
app.get("/make-server-ed1dd9fb/highlights", async (c) => {
  try {
    // Two spellings are in circulation for this provider: the code shipped with
    // RAPIDAPI_FREE_FOOTBALL_HIGHLIGHTS_KEY while FUNCTION_SECRET_CHECKLIST.md
    // documents RAPIDAPI_FREE_FOOTBALL_API_DATA_HIGHLIGHTS_KEY. Whichever one is
    // actually set should win, rather than 500ing on the other.
    const apiKey =
      Deno.env.get("RAPIDAPI_FREE_FOOTBALL_HIGHLIGHTS_KEY") ||
      Deno.env.get("RAPIDAPI_FREE_FOOTBALL_API_DATA_HIGHLIGHTS_KEY");

    if (!apiKey) {
      console.log(
        "Error fetching highlights list: set RAPIDAPI_FREE_FOOTBALL_HIGHLIGHTS_KEY " +
        "(or RAPIDAPI_FREE_FOOTBALL_API_DATA_HIGHLIGHTS_KEY)"
      );
      return c.json({ error: "API key not configured" }, 500);
    }

    console.log("Fetching football event highlights from Free API Live Football Data...");

    const response = await fetch("https://free-football-api-data.p.rapidapi.com/football-event-highlights", {
      method: "GET",
      headers: {
        "x-rapidapi-key": apiKey,
        "x-rapidapi-host": "free-football-api-data.p.rapidapi.com",
        "Content-Type": "application/json",
      },
    });

    console.log(`Free Football API highlights response status: ${response.status}`);

    if (!response.ok) {
      const errorText = await response.text();
      console.log(`Error fetching highlights from API: ${response.status} - ${errorText}`);
      return c.json({
        error: `Highlights API request failed with status ${response.status}`,
        details: errorText,
        message: "Highlights may not be available at this time."
      }, 200);
    }

    const contentType = response.headers.get("content-type");

    let data;
    try {
      const responseText = await response.text();

      if (contentType?.includes("application/json") || responseText.trim().startsWith("{") || responseText.trim().startsWith("[")) {
        data = JSON.parse(responseText);
      } else {
        console.log(`Non-JSON response received. Content type: ${contentType}`);
        return c.json({
          error: "Invalid API response format",
          message: "The highlights API returned an unexpected response format.",
        }, 200);
      }
    } catch (parseError) {
      console.log(`Failed to parse highlights response: ${parseError}`);
      return c.json({
        error: "Failed to parse highlights response",
        details: String(parseError),
        message: "Unable to process the highlights data. Please try again later."
      }, 200);
    }

    return c.json({
      success: true,
      highlights: data,
    });
  } catch (error) {
    console.log(`Exception while fetching highlights list: ${error}`);
    return c.json({ error: "Failed to fetch highlights list", details: String(error) }, 500);
  }
});

// Fetch league standings
app.get("/make-server-ed1dd9fb/standings/:leagueId", async (c) => {
  try {
    const apiKey = Deno.env.get("RAPIDAPI_FREE_FOOTBALL_STANDINGS_KEY");

    if (!apiKey) {
      console.log("Error fetching standings: RAPIDAPI_KEY environment variable not set");
      return c.json({ error: "API key not configured" }, 500);
    }

    const leagueId = c.req.param("leagueId");
    console.log(`Fetching standings for league ID: ${leagueId}`);

    const url = `https://free-api-live-football-data.p.rapidapi.com/football-get-standing-all?leagueid=${leagueId}`;
    console.log(`Standings API URL: ${url}`);

    const response = await fetch(url, {
      method: "GET",
      headers: {
        "x-rapidapi-key": apiKey,
        "x-rapidapi-host": "free-api-live-football-data.p.rapidapi.com",
        "Content-Type": "application/json",
      },
    });

    console.log(`Free API Live Football Data response status: ${response.status}`);

    if (!response.ok) {
      const errorText = await response.text();
      console.log(`Error fetching standings from API: ${response.status} - ${errorText}`);

      return c.json({
        error: `Standings API request failed with status ${response.status}`,
        details: errorText,
        leagueId: leagueId,
        message: "Standings may not be available for this league."
      }, 200);
    }

    // Try to parse as JSON, but handle non-JSON responses
    const contentType = response.headers.get("content-type");
    console.log(`Standings response content-type: ${contentType}`);

    let data;
    try {
      const responseText = await response.text();
      console.log(`Standings raw response (first 300 chars): ${responseText.substring(0, 300)}`);

      // Check if response looks like JSON
      if (contentType?.includes("application/json") || responseText.trim().startsWith("{") || responseText.trim().startsWith("[")) {
        data = JSON.parse(responseText);
        console.log(`Successfully parsed standings JSON:`, JSON.stringify(data).substring(0, 200));
      } else {
        // Non-JSON response (HTML, plain text, etc.)
        console.log(`Non-JSON response received. Content type: ${contentType}`);
        return c.json({
          error: "Invalid API response format",
          message: "The standings API returned an unexpected response format. Standings may not be available for this league.",
          leagueId: leagueId
        }, 200);
      }
    } catch (parseError) {
      console.log(`Failed to parse standings response: ${parseError}`);
      return c.json({
        error: "Failed to parse standings response",
        details: String(parseError),
        message: "Unable to process the standings data. Please try again later.",
        leagueId: leagueId
      }, 200);
    }

    return c.json({
      success: true,
      standings: data,
      leagueId: leagueId
    });
  } catch (error) {
    console.log(`Exception while fetching standings: ${error}`);
    return c.json({
      error: "Failed to fetch standings",
      details: String(error),
      message: "An error occurred while trying to fetch standings. Please try again later."
    }, 200);
  }
});

// Fetch football event detail by event ID
app.get("/make-server-ed1dd9fb/event/:eventId", async (c) => {
  try {
    const apiKey = Deno.env.get("RAPIDAPI_FREE_FOOTBALL_EVENT_KEY");

    if (!apiKey) {
      console.log("Error fetching event detail: RAPIDAPI_KEY environment variable not set");
      return c.json({ error: "API key not configured" }, 500);
    }

    const eventId = c.req.param("eventId");
    console.log(`Fetching event detail for event ID: ${eventId}`);

    const url = `https://free-football-api-data.p.rapidapi.com/football-event-detail?eventid=${eventId}`;
    console.log(`Event detail API URL: ${url}`);

    const response = await fetch(url, {
      method: "GET",
      headers: {
        "x-rapidapi-key": apiKey,
        "x-rapidapi-host": "free-football-api-data.p.rapidapi.com",
        "Content-Type": "application/json",
      },
    });

    console.log(`Free Football API event detail response status: ${response.status}`);

    if (!response.ok) {
      const errorText = await response.text();
      console.log(`Error fetching event detail from API: ${response.status} - ${errorText}`);

      return c.json({
        error: `Event detail API request failed with status ${response.status}`,
        details: errorText,
        eventId: eventId,
        message: "Event details may not be available."
      }, 200);
    }

    const contentType = response.headers.get("content-type");
    console.log(`Event detail response content-type: ${contentType}`);

    let data;
    try {
      const responseText = await response.text();
      console.log(`Event detail raw response (first 300 chars): ${responseText.substring(0, 300)}`);

      if (contentType?.includes("application/json") || responseText.trim().startsWith("{") || responseText.trim().startsWith("[")) {
        data = JSON.parse(responseText);
        console.log(`Successfully parsed event detail JSON:`, JSON.stringify(data).substring(0, 200));
      } else {
        console.log(`Non-JSON response received. Content type: ${contentType}`);
        return c.json({
          error: "Invalid API response format",
          message: "The event detail API returned an unexpected response format.",
          eventId: eventId
        }, 200);
      }
    } catch (parseError) {
      console.log(`Failed to parse event detail response: ${parseError}`);
      return c.json({
        error: "Failed to parse event detail response",
        details: String(parseError),
        message: "Unable to process the event detail data. Please try again later.",
        eventId: eventId
      }, 200);
    }

    return c.json({
      success: true,
      event: data,
      eventId: eventId
    });
  } catch (error) {
    console.log(`Exception while fetching event detail: ${error}`);
    return c.json({
      error: "Failed to fetch event detail",
      details: String(error),
      message: "An error occurred while trying to fetch event details. Please try again later."
    }, 200);
  }
});

Deno.serve(app.fetch);
