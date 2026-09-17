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

// Fetch a stream link for one live football match.
// The listing endpoint below only supplies live match candidates; this route
// remains the source of truth for whether a particular match has coverage.
app.get("/make-server-ed1dd9fb/stream/:matchSlug", async (c) => {
  const matchSlug = c.req.param("matchSlug");

  if (!matchSlug) {
    return c.json({ error: "A match slug is required" }, 400);
  }

  try {
    const apiKey = Deno.env.get("RAPIDAPI_FOOTBALL_LIVE_STREAM_KEY");

    if (!apiKey) {
      console.log("Stream endpoint is not configured: RAPIDAPI_FOOTBALL_LIVE_STREAM_KEY is not set");
      return c.json(
        {
          error: "Stream endpoint is not configured",
          missing: "RAPIDAPI_FOOTBALL_LIVE_STREAM_KEY",
          matchSlug,
        },
        503,
      );
    }

    const url = `https://football-live-stream-api.p.rapidapi.com/link/${encodeURIComponent(matchSlug)}`;
    const response = await fetch(url, {
      method: "GET",
      headers: {
        "x-rapidapi-key": apiKey,
        "x-rapidapi-host": "football-live-stream-api.p.rapidapi.com",
        "Content-Type": "application/json",
      },
    });

    console.log(`Football Live Stream API response status: ${response.status}`);

    const responseText = await response.text();
    if (!response.ok) {
      return c.json(
        {
          error: `Stream API request failed with status ${response.status}`,
          details: responseText,
          matchSlug,
          upstreamStatus: response.status,
          message: "Stream may not be available for this match. The provider might not have coverage for this specific game.",
        },
        response.status,
      );
    }

    if (!responseText.trim()) {
      return c.json(
        {
          error: "No stream data available for this match",
          matchSlug,
          message: "The stream provider returned an empty response for this match.",
        },
        404,
      );
    }

    // Keep the provider payload intact. Some provider plans return a URL as
    // plain text while others return JSON containing an embed URL; the client
    // handles both forms without exposing the RapidAPI key.
    return c.json({
      success: true,
      streamData: responseText,
      matchSlug,
    });
  } catch (error) {
    console.error(`Exception while fetching stream link: ${error}`);
    return c.json(
      {
        error: "Failed to fetch stream link",
        details: String(error),
        matchSlug,
        message: "An error occurred while trying to fetch the stream. Please try again later.",
      },
      502,
    );
  }
});

// Fetch live match candidates for the stream cards. A card calls
// `/stream/:matchSlug` only after the user chooses Watch Live.
app.get("/make-server-ed1dd9fb/streams/live", async (c) => {
  try {
    const apiKey = Deno.env.get("RAPIDAPI_ALLSPORTS_KEY");

    if (!apiKey) {
      console.log("Streams listing is not configured: RAPIDAPI_ALLSPORTS_KEY is not set");
      return c.json(
        {
          error: "Streams listing is not configured",
          missing: "RAPIDAPI_ALLSPORTS_KEY",
        },
        503,
      );
    }

    const matchesResponse = await fetch("https://allsportsapi2.p.rapidapi.com/api/matches/live", {
      method: "GET",
      headers: {
        "x-rapidapi-key": apiKey,
        "x-rapidapi-host": "allsportsapi2.p.rapidapi.com",
        "Content-Type": "application/json",
      },
    });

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

    const matches = extractLiveMatchArray(matchesData);
    console.log(`Found ${matches.length} live match candidates for streams`);

    return c.json({
      success: true,
      matches,
      count: matches.length,
      note: "Use /stream/:matchSlug to get the stream link for a selected match",
    });
  } catch (error) {
    console.error(`Exception while fetching live streams: ${error}`);
    return c.json({ error: "Failed to fetch live streams", details: String(error) }, 502);
  }
});

// Fetch highlights for a specific match
app.get("/make-server-ed1dd9fb/highlights/:matchId", async (c) => {
  try {
    const apiKey = Deno.env.get("RAPIDAPI_LIVE_FOOTBALL_STREAMING_KEY");
    
    if (!apiKey) {
      console.log("Error fetching highlights: RAPIDAPI_KEY environment variable not set");
      return c.json({ error: "API key not configured" }, 500);
    }

    const matchId = c.req.param("matchId");
    console.log(`Fetching highlights for match ID: ${matchId}`);
    
    const url = `https://live-football-streaming-api.p.rapidapi.com/api/v1/match/streamlinks/${matchId}`;
    
    const response = await fetch(url, {
      method: "GET",
      headers: {
        "x-rapidapi-key": apiKey,
        "x-rapidapi-host": "live-football-streaming-api.p.rapidapi.com",
        "Content-Type": "application/json",
      },
    });

    console.log(`Live Football Streaming API response status: ${response.status}`);

    if (!response.ok) {
      const errorText = await response.text();
      console.log(`Error fetching highlights from API: ${response.status} - ${errorText}`);

      return c.json({
        error: `Highlights API request failed with status ${response.status}`,
        details: errorText,
        matchId: matchId,
        message: "Highlights may not be available for this match yet."
      }, 200);
    }

    // Try to parse as JSON, but handle non-JSON responses
    const contentType = response.headers.get("content-type");

    let data;
    try {
      const responseText = await response.text();

      // Check if response looks like JSON
      if (contentType?.includes("application/json") || responseText.trim().startsWith("{") || responseText.trim().startsWith("[")) {
        data = JSON.parse(responseText);
      } else {
        // Non-JSON response (HTML, plain text, etc.)
        console.log(`Non-JSON response received. Content type: ${contentType}`);
        return c.json({
          error: "Invalid API response format",
          message: "The highlights API returned an unexpected response format. Highlights may not be available for this match.",
          matchId: matchId
        }, 200);
      }
    } catch (parseError) {
      console.log(`Failed to parse highlights response: ${parseError}`);
      return c.json({
        error: "Failed to parse highlights response",
        details: String(parseError),
        message: "Unable to process the highlights data. Please try again later.",
        matchId: matchId
      }, 200);
    }

    return c.json({
      success: true,
      highlights: data,
      matchId: matchId
    });
  } catch (error) {
    console.log(`Exception while fetching highlights: ${error}`);
    return c.json({ 
      error: "Failed to fetch highlights", 
      details: String(error),
      message: "An error occurred while trying to fetch highlights. Please try again later."
    }, 200);
  }
});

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
