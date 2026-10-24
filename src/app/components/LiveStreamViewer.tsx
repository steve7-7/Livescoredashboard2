import { useState, useEffect, useCallback, useMemo } from "react";
import { Card } from "./ui/card";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import {
  Play,
  Loader2,
  X,
  Radio,
  AlertTriangle,
  RefreshCw,
  Sparkles,
  Clock,
  Tv,
} from "lucide-react";
import { Match } from "../data/mockData";
import { DemoStreamPlayer } from "./DemoStreamPlayer";
import { extractEmbeddableUrl, getStreamForMatch } from "../services/streamApi";
import { hasPlayableStream, isPlayableStreamUrl, type FallbackServer } from "../services/fallbackStreams";
import { HlsPlayer } from "./livestreams/HlsPlayer";
import { TeamCrest, teamColor } from "./livestreams/teamCrest";
import "./livestreams/shimmer.css";

interface LiveStreamViewerProps {
  match: Match;
  onClose?: () => void;
}

export function LiveStreamViewer({ match, onClose }: LiveStreamViewerProps) {
  const [loading, setLoading] = useState(true);
  const [streamData, setStreamData] = useState<unknown>(null);
  const [error, setError] = useState<string | null>(null);
  const [useDemoMode, setUseDemoMode] = useState(false);

  /**
   * Links from the backup provider arrive with the listing, so they need no
   * request. A match may carry a single `streamUrl` (older/shape-lighter
   * callers) or the full `streamServers` list the player can fall through.
   */
  const hlsServers: FallbackServer[] = useMemo(() => {
    // A card the coverage probe marked unavailable must not play — even if a
    // stale link is still attached to it.
    if (match.streamUnavailable) return [];
    const fromList = (match.streamServers ?? []).filter((server) =>
      isPlayableStreamUrl(server.url),
    );
    if (fromList.length > 0) return fromList;
    if (isPlayableStreamUrl(match.streamUrl)) {
      return [{ name: 'Live stream', type: 'direct', url: match.streamUrl as string }];
    }
    return [];
  }, [match.streamServers, match.streamUrl, match.streamUnavailable]);

  const canPlay = hasPlayableStream(match) || hlsServers.length > 0;

  const fetchStreamLink = useCallback(async () => {
    setError(null);
    setStreamData(null);

    // A direct HLS link needs no per-match lookup — the player handles it.
    if (hlsServers.length > 0) {
      setLoading(false);
      return;
    }

    setLoading(true);

    if (!canPlay) {
      setError(
        "Live stream links aren't available for this match yet. The listing came from a scores-only source — you can still explore the demo player to preview the interface.",
      );
      setLoading(false);
      return;
    }

    try {
      const data = await getStreamForMatch(match);
      setStreamData(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load stream");
    } finally {
      setLoading(false);
    }
  }, [match, canPlay, hlsServers.length]);

  useEffect(() => {
    fetchStreamLink();
  }, [fetchStreamLink]);

  if (useDemoMode) {
    return <DemoStreamPlayer match={match} onClose={onClose} />;
  }

  const embeddableUrl = streamData ? extractEmbeddableUrl(streamData) : null;

  return (
    <Card className="overflow-hidden border-slate-700 bg-slate-800/95">
      {/* Header */}
      <div className="bg-gradient-to-r from-accent to-accent-deep p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2">
              <Radio className="h-5 w-5 animate-pulse text-white" />
              <span className="font-semibold text-white">Live Stream</span>
            </div>
            <Badge className="animate-pulse bg-red-500 text-white">LIVE</Badge>
            {match.streamSource === "fallback" && (
              <Badge className="bg-slate-900/70 text-slate-200 ring-1 ring-white/15">
                Backup source
              </Badge>
            )}
          </div>
          {onClose && (
            <Button
              variant="ghost"
              size="sm"
              onClick={onClose}
              className="text-white hover:bg-white/20"
            >
              <X className="h-5 w-5" />
            </Button>
          )}
        </div>
        <div className="mt-2 text-white">
          <div className="text-lg font-bold">
            {match.homeTeam} vs {match.awayTeam}
          </div>
          <div className="text-sm text-blue-100">{match.league}</div>
        </div>
      </div>

      {/* Stream Container */}
      <div className="relative bg-slate-900">
        {loading && (
          <div className="flex aspect-video flex-col items-center justify-center gap-4 p-12">
            <Loader2 className="h-12 w-12 animate-spin text-accent" />
            <p className="text-white">Tuning in to the broadcast…</p>
          </div>
        )}

        {!loading && error && (
          <StreamUnavailablePreview
            match={match}
            error={error}
            onRetry={fetchStreamLink}
            onDemo={() => setUseDemoMode(true)}
            hasProviderStreamId={canPlay}
          />
        )}

        {!loading && !error && hlsServers.length > 0 && (
          <div className="relative aspect-video bg-black">
            <HlsPlayer
              servers={hlsServers}
              title={`${match.homeTeam} vs ${match.awayTeam} live stream`}
            />
          </div>
        )}

        {!loading && !error && hlsServers.length === 0 && streamData && embeddableUrl && (
          <div className="relative aspect-video bg-black">
            {/* Provider player pages open their own pop-out window for
                fullscreen/mirror selection, so the sandbox must allow popups. */}
            <iframe
              src={embeddableUrl}
              title={`${match.homeTeam} vs ${match.awayTeam} live stream`}
              className="absolute inset-0 h-full w-full"
              allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
              allowFullScreen
              sandbox="allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox"
              referrerPolicy="no-referrer"
            />
          </div>
        )}

        {!loading && !error && hlsServers.length === 0 && streamData && !embeddableUrl && (
          <StreamUnavailablePreview
            match={match}
            error="The provider returned stream data, but no embeddable HTTPS link was included."
            onRetry={fetchStreamLink}
            onDemo={() => setUseDemoMode(true)}
            hasProviderStreamId={canPlay}
          />
        )}
      </div>

      {/* Match Info Footer */}
      <div className="border-t border-slate-700 bg-slate-800/50 p-4">
        <div className="flex items-center justify-between text-sm">
          <div className="flex items-center gap-4">
            <div className="text-white">Score</div>
            <div className="text-2xl font-bold text-white">
              {match.homeScore} - {match.awayScore}
            </div>
          </div>
          <div className="text-white">{match.time}</div>
        </div>
      </div>
    </Card>
  );
}

/**
 * Premium "broadcast unavailable" panel. Looks like a TV "off-air" card
 * instead of a plain error message, and shows the teams/score/clock so the
 * user understands *which* match they're waiting for.
 */
function StreamUnavailablePreview({
  match,
  error,
  onRetry,
  onDemo,
  hasProviderStreamId,
}: {
  match: Match;
  error: string;
  onRetry: () => void;
  onDemo: () => void;
  hasProviderStreamId: boolean;
}) {
  const homeCol = teamColor(match.homeTeam);
  const awayCol = teamColor(match.awayTeam);

  return (
    <div className="relative overflow-hidden">
      <div className="relative aspect-video overflow-hidden bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950">
        {/* Pitch grid */}
        <div
          className="absolute inset-0 opacity-30"
          style={{
            backgroundImage:
              "url(\"data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iNDAiIGhlaWdodD0iNDAiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+PGRlZnM+PHBhdHRlcm4gaWQ9ImciIHdpZHRoPSI0MCIgaGVpZ2h0PSI0MCIgcGF0dGVyblVuaXRzPSJ1c2VyU3BhY2VPblVzZSI+PHBhdGggZD0iTSAwIDEwIEwgNDAgMTAgTSAxMCAwIEwgMTAgNDAgTSAwIDIwIEwgNDAgMjAgTSAyMCAwIEwgMjAgNDAgTSAwIDMwIEwgNDAgMzAgTSAzMCAwIEwgMzAgNDAiIGZpbGw9Im5vbmUiIHN0cm9rZT0icmdiYSgyNTUsMjU1LDI1NSwwLjA3KSIgc3Ryb2tlLXdpZHRoPSIxIi8+PC9wYXR0ZXJuPjwvZGVmcz48cmVjdCB3aWR0aD0iMTAwJSIgaGVpZ2h0PSIxMDAlIiBmaWxsPSJ1cmwoI2cpIi8+PC9zdmc+\")",
          }}
        />
        {/* Color glow from teams */}
        <div
          className="pointer-events-none absolute -left-16 -top-16 h-64 w-64 rounded-full opacity-25 blur-3xl"
          style={{ background: homeCol }}
        />
        <div
          className="pointer-events-none absolute -bottom-16 -right-16 h-64 w-64 rounded-full opacity-25 blur-3xl"
          style={{ background: awayCol }}
        />
        <div className="preview-shimmer pointer-events-none absolute inset-0" />

        {/* TV-noise style "no signal" bars at the very top */}
        <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-red-500 via-amber-400 to-blue-500 opacity-70" />

        {/* Badges */}
        <div className="absolute left-3 right-3 top-3 flex items-start justify-between sm:left-4 sm:right-4 sm:top-4">
          <Badge className="gap-1.5 bg-slate-900/70 text-slate-200 ring-1 ring-white/10 backdrop-blur">
            <Tv className="h-3 w-3" />
            OFF-AIR PREVIEW
          </Badge>
          <Badge className="bg-slate-900/70 text-white ring-1 ring-white/10 backdrop-blur">
            {match.league}
          </Badge>
        </div>

        <div className="absolute inset-0 flex flex-col items-center justify-center gap-5 px-6 text-center sm:gap-6">
          {/* Scoreboard */}
          <div className="flex w-full max-w-xl items-center justify-between gap-4 rounded-2xl border border-white/10 bg-black/40 p-4 backdrop-blur-sm sm:p-6">
            <div className="flex flex-1 flex-col items-center gap-2">
              <TeamCrest name={match.homeTeam} size="lg" />
              <p className="text-sm font-bold text-white sm:text-base">{match.homeTeam}</p>
            </div>

            <div className="flex flex-col items-center gap-1">
              <div className="flex items-center gap-3">
                <span className="font-display text-4xl font-black tabular-nums text-white sm:text-5xl">
                  {match.homeScore}
                </span>
                <span className="text-2xl font-light text-white">:</span>
                <span className="font-display text-4xl font-black tabular-nums text-white sm:text-5xl">
                  {match.awayScore}
                </span>
              </div>
              <div className="flex items-center gap-1.5 rounded-full bg-red-500/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest text-red-300 ring-1 ring-red-500/30">
                <Clock className="h-3 w-3" />
                {match.time}
              </div>
            </div>

            <div className="flex flex-1 flex-col items-center gap-2">
              <TeamCrest name={match.awayTeam} size="lg" />
              <p className="text-sm font-bold text-white sm:text-base">{match.awayTeam}</p>
            </div>
          </div>

          {/* Message + CTAs */}
          <div className="max-w-lg">
            <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full border border-blue-500/30 bg-blue-500/10">
              {hasProviderStreamId ? (
                <AlertTriangle className="h-7 w-7 text-blue-400" />
              ) : (
                <Sparkles className="h-7 w-7 text-blue-400" />
              )}
            </div>
            <h3 className="text-lg font-bold text-white sm:text-xl">Stream not live yet</h3>
            <p className="mt-1 text-sm text-white sm:text-base">{error}</p>
            <p className="mt-2 hidden text-xs text-white sm:block">
              Providers typically publish HLS links 5–15 minutes before kick-off. You can still
              preview the player experience below.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-3">
            {hasProviderStreamId && (
              <Button
                onClick={onRetry}
                variant="outline"
                className="gap-2 border-slate-600 bg-slate-800/60 text-slate-200 hover:bg-slate-700"
              >
                <RefreshCw className="h-4 w-4" />
                Try again
              </Button>
            )}
            <Button
              onClick={onDemo}
              className="gap-2 bg-accent text-background hover:bg-accent/90"
            >
              <Play className="h-4 w-4 fill-current" />
              Open demo player
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
