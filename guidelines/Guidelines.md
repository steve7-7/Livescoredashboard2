# ScoreHub Design Guidelines

Rules for generating/editing UI in this codebase. Follow these so every change looks
professional and classic — not neon and experimental.

## Brand & direction

- **Identity:** ScoreHub, a trusted live-sports platform. Reference feel: ESPN / BBC Sport /
  Sky Sports / FotMob — calm, editorial, scoreboard-like. Dark theme is the default.
- **One accent.** The brand accent is ScoreHub cyan (`#00d4ff`, token `--accent`). Use it
  sparingly: live indicators, active states, primary CTAs, links. Gradients
  (cyan→green) are reserved for the hero and premium moments — never for chrome/buttons
  in the nav or cards.

## Tokens (never hardcode colors)

Use the CSS variables in `src/styles/theme.css` via Tailwind theme colors:

| Token | Tailwind class | Purpose |
|---|---|---|
| `--background` | `bg-background` | page background (`#0d1117`) |
| `--surface` | `bg-surface` | cards, nav, panels (`#161b22`) |
| `--surface-raised` | `bg-surface-raised` | hover, dropdowns, modals (`#1c2128`) |
| `--border` | `border-border` | hairline dividers (`rgba(255,255,255,0.08)`) |
| `--accent` | `text-accent bg-accent border-accent` | ScoreHub cyan `#00d4ff` |
| `--accent-success` | `text-accent-success …` | "live" indicators, correct picks (`#3fb950`) |
| `--premium` | `text-premium …` | premium/gold accents only (`#d4a72c`) |
| text colors | `text-foreground`, `text-muted-foreground` | primary / secondary text |

Rules:
- Never write `bg-[#…]`, `text-[#…]`, `border-[#…]` with brand colors — use tokens.
- No inline `style={{…}}` for colors/shadows. Zero exceptions.
- Gray text on dark background must keep contrast ≥ 4.5:1 (`text-gray-400` on `#0d1117` is
  borderline — prefer `text-gray-300` for body copy on dark).

## Typography

- Headlines: `font-display` (condensed/serif display face). Section headers: uppercase,
  wide letter-spacing, small size (`text-xs tracking-widest uppercase`).
- Body/UI: the UI sans (Inter/Manrope stack). Base size 16px.
- **Scores always use `tabular-nums`** so digits don't jitter while updating.
- Headings weights: bold for display, medium for UI controls — do not invent weights.

## Components

- Cards: `rounded-lg`, `bg-surface`, `border border-border`, subtle shadow at most.
  Flat + hairline borders beat glow shadows. No neon drop shadows (`shadow-[#00d4ff]/…`).
- Buttons: primary = accent bg, dark text, `rounded-lg`; secondary = `bg-surface` +
  border. No gradient buttons except hero/premium.
- Live badge: small pill, `bg-accent-success/10 border border-accent-success/30
  text-accent-success` with a subtle pulsing dot.
- Team crests: circles with fallback (use `ImageWithFallback`); abbreviation fallbacks
  uppercase, max 3 letters.
- Navigation: one primary nav row maximum. Secondary items (settings, account) live in the
  user menu. Internal links use SPA navigation (`Link`/`useNavigate`) — never
  `window.location.href`.

## States & behavior

- Every async section needs loading, error, and empty states; on API failure show cached
  or demo data rather than a blank screen (existing pattern).
- Focus states: visible `focus-visible` rings on all interactive elements.
- Dialogs/modals: trap focus, close on Escape, `aria-modal`, labelled.
- Tab navigation: real `role="tablist"` / `aria-selected`, or plain links — pick one.
- No timed popups. No auto-playing modals for marketing.

## Hygiene

- Keep existing component props/exports when restyling — no demolition.
- No developer-facing text in production UI (data-source badges, API keys, "demo mode"
  labels belong in `import.meta.env.DEV` or Settings).
- No `console.log` in production data paths.
- Match/score data: prefer the canonical types in `src/app/data/sportsData.ts`; never add
  a third parallel data model.
