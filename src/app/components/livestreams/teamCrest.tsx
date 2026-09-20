// Shared team-crest helpers used across the live-stream feature (cards,
// preview panels, demo player, unavailable screen) so colours/initials stay
// consistent everywhere.
export const TEAM_PALETTE = [
  "#E31837", "#00338D", "#003594", "#004687", "#AA0000", "#203731",
  "#552583", "#007A33", "#98002E", "#1D428A", "#0E2240", "#1D1160",
  "#C60C30", "#0851BA", "#6CABDE", "#EF0107", "#C8102E", "#0051BA",
  "#0C2C56", "#BD3039", "#005A9C", "#FD5000", "#001F3F", "#FF4136",
];

export function teamColor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
  }
  return TEAM_PALETTE[Math.abs(hash) % TEAM_PALETTE.length];
}

export function teamInitials(name: string): string {
  const parts = name.trim().split(/\s+/).slice(0, 2);
  return (
    parts.map((p) => p[0]?.toUpperCase() ?? "").join("").slice(0, 3) || "FC"
  );
}

interface TeamCrestProps {
  name: string;
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  className?: string;
}

const SIZE_MAP = {
  xs: "h-7 w-7 text-[9px]",
  sm: "h-9 w-9 text-[11px]",
  md: "h-11 w-11 text-xs",
  lg: "h-14 w-14 text-sm",
  xl: "h-20 w-20 text-lg",
} as const;

export function TeamCrest({ name, size = "md", className = "" }: TeamCrestProps) {
  const color = teamColor(name);
  return (
    <div
      className={`flex shrink-0 items-center justify-center rounded-xl font-black text-white shadow-lg ring-1 ring-white/10 ${SIZE_MAP[size]} ${className}`}
      style={{
        background: `linear-gradient(135deg, ${color}, ${color}cc)`,
      }}
    >
      {teamInitials(name)}
    </div>
  );
}
