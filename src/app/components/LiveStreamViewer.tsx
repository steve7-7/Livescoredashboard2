import { useState, useEffect, useCallback } from "react";
import { Card } from "./ui/card";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Play, Loader2, X, Radio, AlertTriangle } from "lucide-react";
import { Match } from "../data/mockData";
import { DemoStreamPlayer } from "./DemoStreamPlayer";
import { extractEmbeddableUrl, getStreamForMatch } from "../services/streamApi";

interface LiveStreamViewerProps {
  match: Match;
  onClose?: () => void;
}

export function LiveStreamViewer({ match, onClose }: LiveStreamViewerProps) {
  const [loading, setLoading] = useState(true);
  const [streamData, setStreamData] = useState<unknown>(null);
  const [error, setError] = useState<string | null>(null);
  const [useDemoMode, setUseDemoMode] = useState(false);

  const fetchStreamLink = useCallback(async () => {
    setLoading(true);
    setError(null);
    setStreamData(null);

    try {
      // The service builds the provider slug and URL-encodes it at the route
      // boundary. This keeps punctuation in team/league names from changing
      // which match the edge function receives.
      const data = await getStreamForMatch(match);
      setStreamData(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load stream");
    } finally {
      setLoading(false);
    }
  }, [match]);

  // Auto-load the stream as soon as a match is opened (extra click not needed),
  // and re-load whenever the selected match changes.
  useEffect(() => {
    fetchStreamLink();
  }, [fetchStreamLink]);

  // Show demo player if the user chooses demo mode
  if (useDemoMode) {
    return <DemoStreamPlayer match={match} onClose={onClose} />;
  }

  const embeddableUrl = streamData ? extractEmbeddableUrl(streamData) : null;

  return (
    <Card className="bg-slate-800/95 border-slate-700 overflow-hidden">
      {/* Header */}
      <div className="bg-gradient-to-r from-[#00d4ff] to-[#0066ff] p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2">
              <Radio className="w-5 h-5 text-white animate-pulse" />
              <span className="text-white font-semibold">Live Stream</span>
            </div>
            <Badge className="bg-red-500 text-white animate-pulse">LIVE</Badge>
          </div>
          {onClose && (
            <Button
              variant="ghost"
              size="sm"
              onClick={onClose}
              className="text-white hover:bg-white/20"
            >
              <X className="w-5 h-5" />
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
          <div className="flex flex-col items-center justify-center p-12 gap-4 aspect-video">
            <Loader2 className="w-12 h-12 text-[#00d4ff] animate-spin" />
            <p className="text-slate-400">Loading live stream...</p>
          </div>
        )}

        {!loading && error && (
          <div className="flex flex-col items-center justify-center p-12 gap-4">
            <div className="w-20 h-20 rounded-full bg-blue-600/20 flex items-center justify-center">
              <Radio className="w-10 h-10 text-blue-400" />
            </div>
            <div className="text-center max-w-md">
              <h3 className="text-xl font-semibold text-white mb-2">
                Stream Not Available
              </h3>
              <p className="text-slate-400 mb-4">
                {error || "Live stream coverage is not available for this match at the moment."}
              </p>
              <div className="bg-blue-900/20 border border-blue-700/30 rounded-lg p-3 mb-4">
                <p className="text-sm text-blue-300 flex items-start gap-2 text-left">
                  <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
                  Not all matches have live stream coverage. This is normal and doesn't indicate an error. Try the demo player to see how the streaming interface works.
                </p>
              </div>
            </div>
            <div className="flex gap-3">
              <Button
                onClick={fetchStreamLink}
                variant="outline"
                className="border-slate-600 text-slate-300 hover:bg-slate-700"
              >
                Try Again
              </Button>
              <Button
                onClick={() => setUseDemoMode(true)}
                className="bg-[#00d4ff] hover:bg-[#00b8e6] text-white"
              >
                <Play className="w-4 h-4 mr-2" />
                Use Demo Stream
              </Button>
            </div>
          </div>
        )}

        {!loading && !error && streamData && embeddableUrl && (
          <div className="relative aspect-video bg-black">
            <iframe
              src={embeddableUrl}
              title={`${match.homeTeam} vs ${match.awayTeam} live stream`}
              className="absolute inset-0 w-full h-full"
              allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
              allowFullScreen
              sandbox="allow-scripts allow-same-origin allow-presentation"
              referrerPolicy="no-referrer"
            />
          </div>
        )}

        {!loading && !error && streamData && !embeddableUrl && (
          <div className="flex flex-col items-center justify-center p-12 gap-4">
            <p className="max-w-md text-center text-white">
              The provider returned stream data, but not an embeddable HTTPS video link.
            </p>
            <Button
              onClick={() => setUseDemoMode(true)}
              className="bg-[#00d4ff] hover:bg-[#00b8e6] text-white"
            >
              <Play className="w-4 h-4 mr-2" />
              Use Demo Stream instead
            </Button>
          </div>
        )}
      </div>

      {/* Match Info Footer */}
      <div className="p-4 bg-slate-800/50 border-t border-slate-700">
        <div className="flex items-center justify-between text-sm">
          <div className="flex items-center gap-4">
            <div className="text-slate-400">Score</div>
            <div className="text-2xl font-bold text-white">
              {match.homeScore} - {match.awayScore}
            </div>
          </div>
          <div className="text-slate-400">
            {match.time}
          </div>
        </div>
      </div>
    </Card>
  );
}
