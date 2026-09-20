import { useEffect, useState } from "react";
import { Card } from "./ui/card";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import {
  Play,
  Pause,
  Maximize2,
  Volume2,
  VolumeX,
  Radio,
  Info,
  Settings,
  SkipBack,
  SkipForward,
  Camera,
} from "lucide-react";
import { Match } from "../data/mockData";
import { TeamCrest, teamColor } from "./livestreams/teamCrest";
import "./livestreams/shimmer.css";

interface DemoStreamPlayerProps {
  match: Match;
  onClose?: () => void;
}

/**
 * A polished demo player that looks and behaves like a real broadcast UI
 * (score bug, clock ticking, quality selector, play/pause, volume, progress
 * bar). The actual "video" is a stylised pitch/field canvas so it doesn't
 * pretend to be a stream but still feels like a real player.
 */
export function DemoStreamPlayer({ match, onClose }: DemoStreamPlayerProps) {
  const [isPlaying, setIsPlaying] = useState(true);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(75);
  const [elapsedMin, setElapsedMin] = useState(parseInitialMinute(match.minute ?? match.time));
  const [progress, setProgress] = useState(0); // 0..100 for the scrubber (demo-only)
  const [quality, setQuality] = useState<"Auto" | "720p" | "1080p" | "4K">("1080p");

  // Fake advancing clock when "playing" so the demo feels alive.
  useEffect(() => {
    if (!isPlaying) return;
    const t = setInterval(() => {
      setElapsedMin((m) => (m < 90 ? m + 1 : m));
      setProgress((p) => Math.min(100, p + 0.4));
    }, 2500);
    return () => clearInterval(t);
  }, [isPlaying]);

  const homeCol = teamColor(match.homeTeam);
  const awayCol = teamColor(match.awayTeam);

  return (
    <Card className="overflow-hidden border-slate-700 bg-slate-800/95 shadow-2xl">
      {/* Header */}
      <div className="bg-gradient-to-r from-emerald-600 to-teal-600 p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2">
              <Radio className="h-5 w-5 animate-pulse text-white" />
              <span className="font-semibold text-white">Live Stream</span>
            </div>
            <Badge className="animate-pulse bg-red-500 text-white">LIVE</Badge>
            <Badge className="bg-white/20 text-white ring-1 ring-white/30 backdrop-blur">
              DEMO MODE
            </Badge>
          </div>
          {onClose && (
            <Button
              variant="ghost"
              size="sm"
              onClick={onClose}
              className="text-white hover:bg-white/20"
            >
              ✕
            </Button>
          )}
        </div>
        <div className="mt-2 text-white">
          <div className="text-lg font-bold">
            {match.homeTeam} vs {match.awayTeam}
          </div>
          <div className="text-sm text-emerald-100">{match.league}</div>
        </div>
      </div>

      {/* Demo Stream Container */}
      <div className="relative aspect-video overflow-hidden bg-black">
        {/* Pitch/field canvas */}
        <div className="absolute inset-0 bg-gradient-to-b from-green-900/60 via-green-800/50 to-green-950/70">
          {/* Horizontal lines simulating a pitch */}
          <div className="absolute inset-x-0 top-1/2 h-px bg-white/10" />
          <div className="absolute left-1/2 top-0 h-full w-px -translate-x-1/2 bg-white/10" />
          <div className="absolute left-1/2 top-1/2 h-24 w-24 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/10" />
          <div className="preview-shimmer" />
        </div>

        {/* Team color glows */}
        <div
          className="pointer-events-none absolute -left-10 bottom-10 h-48 w-48 rounded-full opacity-30 blur-3xl"
          style={{ background: homeCol }}
        />
        <div
          className="pointer-events-none absolute -right-10 top-10 h-48 w-48 rounded-full opacity-30 blur-3xl"
          style={{ background: awayCol }}
        />

        {/* Top broadcast chrome */}
        <div className="absolute left-3 right-3 top-3 flex items-start justify-between sm:left-4 sm:right-4 sm:top-4">
          <div className="flex items-center gap-2">
            <Badge className="gap-1.5 bg-red-500/90 text-white shadow-lg shadow-red-900/40">
              <span className="h-2 w-2 animate-pulse rounded-full bg-white" />
              LIVE
            </Badge>
            <Badge className="hidden gap-1 bg-black/50 text-white ring-1 ring-white/20 backdrop-blur sm:inline-flex">
              <Camera className="h-3 w-3" />
              Main Camera
            </Badge>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const opts: Array<typeof quality> = ["Auto", "720p", "1080p", "4K"];
                setQuality(opts[(opts.indexOf(quality) + 1) % opts.length]);
              }}
              className="flex items-center gap-1 rounded-md bg-black/50 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-white ring-1 ring-white/20 backdrop-blur transition hover:bg-black/70 sm:text-xs"
            >
              <Settings className="h-3 w-3" />
              {quality}
            </button>
          </div>
        </div>

        {/* Score bug (bottom-left like a real broadcast) */}
        <div className="absolute bottom-16 left-3 flex overflow-hidden rounded-lg shadow-xl shadow-black/50 ring-1 ring-white/10 sm:bottom-20 sm:left-4">
          <div
            className="flex items-center gap-2 bg-black/80 px-2.5 py-1.5 backdrop-blur sm:px-3 sm:py-2"
            style={{ borderLeft: `3px solid ${homeCol}` }}
          >
            <TeamCrest name={match.homeTeam} size="xs" />
            <span className="text-xs font-bold text-white sm:text-sm">{match.homeTeam}</span>
            <span className="font-display text-base font-black tabular-nums text-white sm:text-lg">
              {match.homeScore}
            </span>
          </div>
          <div
            className="flex items-center gap-2 bg-black/80 px-2.5 py-1.5 backdrop-blur sm:px-3 sm:py-2"
            style={{ borderLeft: `1px solid rgba(255,255,255,0.1)`, borderRight: `3px solid ${awayCol}` }}
          >
            <span className="font-display text-base font-black tabular-nums text-white sm:text-lg">
              {match.awayScore}
            </span>
            <span className="text-xs font-bold text-white sm:text-sm">{match.awayTeam}</span>
            <TeamCrest name={match.awayTeam} size="xs" />
          </div>
          <div className="flex items-center gap-1 bg-red-600 px-2 py-1.5 sm:px-2.5 sm:py-2">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" />
            <span className="text-[10px] font-bold uppercase tracking-wider text-white sm:text-xs">
              {elapsedMin}&apos;
            </span>
          </div>
        </div>

        {/* Center play overlay when paused */}
        {!isPlaying && (
          <button
            type="button"
            onClick={() => setIsPlaying(true)}
            className="absolute inset-0 flex items-center justify-center bg-black/40 transition hover:bg-black/50"
            aria-label="Play demo"
          >
            <div className="flex h-20 w-20 items-center justify-center rounded-full bg-white/15 backdrop-blur-md ring-1 ring-white/30 transition-transform hover:scale-105">
              <Play className="ml-1 h-8 w-8 fill-white text-white" />
            </div>
          </button>
        )}

        {/* Video Controls */}
        <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/90 via-black/70 to-transparent px-3 pb-2 pt-8 sm:px-4 sm:pb-3">
          {/* Scrubber */}
          <div className="mb-2 h-1 w-full overflow-hidden rounded-full bg-white/20">
            <div
              className="h-full bg-emerald-400 transition-[width] duration-1000 ease-linear"
              style={{ width: `${progress}%` }}
            />
          </div>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1 sm:gap-2">
              <Button
                size="icon"
                variant="ghost"
                className="h-8 w-8 text-white hover:bg-white/10 sm:h-9 sm:w-9"
                onClick={() => setIsPlaying(!isPlaying)}
              >
                {isPlaying ? <Pause className="h-4 w-4 sm:h-5 sm:w-5" /> : <Play className="h-4 w-4 sm:h-5 sm:w-5" />}
              </Button>
              <Button
                size="icon"
                variant="ghost"
                className="hidden h-8 w-8 text-white hover:bg-white/10 sm:inline-flex sm:h-9 sm:w-9"
              >
                <SkipBack className="h-4 w-4" />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                className="hidden h-8 w-8 text-white hover:bg-white/10 sm:inline-flex sm:h-9 sm:w-9"
              >
                <SkipForward className="h-4 w-4" />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                className="h-8 w-8 text-white hover:bg-white/10 sm:h-9 sm:w-9"
                onClick={() => setIsMuted(!isMuted)}
              >
                {isMuted ? <VolumeX className="h-4 w-4 sm:h-5 sm:w-5" /> : <Volume2 className="h-4 w-4 sm:h-5 sm:w-5" />}
              </Button>
              <input
                type="range"
                min="0"
                max="100"
                value={isMuted ? 0 : volume}
                onChange={(e) => {
                  setVolume(Number(e.target.value));
                  if (Number(e.target.value) > 0) setIsMuted(false);
                }}
                className="hidden h-1 w-20 cursor-pointer appearance-none rounded-full sm:block"
                style={{
                  background: `linear-gradient(to right, #10b981 0%, #10b981 ${isMuted ? 0 : volume}%, rgba(255,255,255,0.25) ${isMuted ? 0 : volume}%, rgba(255,255,255,0.25) 100%)`,
                }}
              />
              <span className="hidden text-xs font-mono text-white/80 sm:inline">
                {formatClock(elapsedMin)} / {match.time}
              </span>
            </div>

            <div className="flex items-center gap-1 sm:gap-2">
              <Badge className="bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-400/30 text-[10px] sm:text-xs">
                HD {quality}
              </Badge>
              <Button
                size="icon"
                variant="ghost"
                className="h-8 w-8 text-white hover:bg-white/10 sm:h-9 sm:w-9"
              >
                <Maximize2 className="h-4 w-4 sm:h-5 sm:w-5" />
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* Info banner */}
      <div className="flex items-start gap-3 border-t border-blue-700/30 bg-blue-950/30 p-4">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-blue-300" />
        <div className="text-sm text-blue-200">
          <p className="font-semibold text-blue-100">You're viewing the demo player.</p>
          <p className="mt-0.5 text-blue-300/90">
            The controls, score bug, quality selector and ticking clock are all interactive. When a
            real stream link is available for a match, the same player frame will embed the HLS
            broadcast instead of this pitch canvas.
          </p>
        </div>
      </div>
    </Card>
  );
}

function parseInitialMinute(value: string | undefined): number {
  if (!value) return 0;
  const match = value.match(/(\d+)/);
  if (!match) return 0;
  const n = parseInt(match[1], 10);
  return Number.isFinite(n) ? Math.min(n, 90) : 0;
}

function formatClock(min: number): string {
  // Fake wallclock derived from minute: pretends kickoff was at the top of the hour.
  const total = min;
  const mm = String(total % 60).padStart(2, "0");
  return `${Math.floor(total / 60) || ""}${mm}:00`.replace(/^0/, "");
}
