#!/usr/bin/env node
/**
 * Design-token integrity check. Run after `vite build` (see .github/workflows/ci.yml).
 *
 * Why this exists: the Phase-1 sweep (scripts/token-sweep.mjs) rewrote hardcoded
 * brand hexes into token classes like `bg-surface`, and guidelines/Guidelines.md
 * documented them — but `--surface` / `--surface-raised` were never added to
 * `theme.css` or its `@theme` block. Tailwind therefore emitted no CSS for them,
 * and ~140 usages across 31 files silently rendered with no background.
 *
 * A class that compiles to nothing fails *silently*: no error, no warning, the
 * element just has no colour. So this asserts, against the real build output:
 *
 *   1. every custom colour utility used in `src/` compiles to a CSS rule;
 *   2. no brand hex is used in a utility class (they must go through tokens).
 *
 * Both are checked against the built CSS, so they describe what actually ships.
 *
 * Usage: node scripts/check-design-tokens.mjs
 */

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';

const SRC = 'src';
const THEME = 'src/styles/theme.css';
const SWEEP = 'scripts/token-sweep.mjs';

// Stock Tailwind colour families — these resolve with no theme config, so they
// are never "undefined tokens" and must not be reported.
const STOCK_COLORS = new Set([
  'inherit', 'current', 'transparent', 'black', 'white',
  'slate', 'gray', 'zinc', 'neutral', 'stone',
  'red', 'orange', 'amber', 'yellow', 'lime', 'green', 'emerald', 'teal',
  'cyan', 'sky', 'blue', 'indigo', 'violet', 'purple', 'fuchsia', 'pink', 'rose',
]);

// Tailwind's stock shade scale. Anything else (e.g. `slate-750`) is invalid and
// compiles to nothing — the same silent failure as an unregistered token.
const STOCK_SHADES = new Set(['50', '100', '200', '300', '400', '500', '600', '700', '800', '900', '950']);

const COLOR_UTILS = [
  'bg', 'text', 'border', 'from', 'to', 'via', 'ring', 'fill', 'stroke',
  'divide', 'outline', 'decoration', 'placeholder', 'shadow', 'accent', 'caret',
];

// ── Read the theme's declared tokens, and the sweep's brand-hex map ──────────
const themeCss = readFileSync(THEME, 'utf8');
const declared = new Set(
  [...themeCss.matchAll(/--color-([a-z0-9-]+)\s*:/g)].map((m) => m[1]),
);
if (declared.size === 0) {
  console.error(`No --color-* tokens found in ${THEME}.`);
  process.exit(1);
}

const sweepSrc = readFileSync(SWEEP, 'utf8');
const brandHexes = new Map(
  [...sweepSrc.matchAll(/'([0-9a-f]{6})':\s*'([a-z-]+)'/g)].map((m) => [m[1], m[2]]),
);

// ── Walk src/, skipping tests (they don't ship) ──────────────────────────────
function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      if (name === 'node_modules' || name === 'dist') continue;
      out.push(...walk(full));
    } else {
      const ext = extname(full);
      if (!['.tsx', '.ts'].includes(ext)) continue;
      if (/\.test\.tsx?$/.test(name)) continue;
      out.push(full);
    }
  }
  return out;
}

// Only inspect string literals: Tailwind classes always live in strings, and
// scanning raw file text picks up CSS property names (`border-radius: 6px`).
const STRING_RE = /"([^"\\]*(?:\\.[^"\\]*)*)"|'([^'\\]*(?:\\.[^'\\]*)*)'|`([^`\\]*(?:\\.[^`\\]*)*)`/g;
const classRe = new RegExp(`^(${COLOR_UTILS.join('|')})-(.+)$`);

const unregistered = new Map(); // token -> Set(files)
const badShades = new Map();    // shade -> Set(files)
const brandHexUse = new Map();  // hex -> Set(files)

/**
 * Strip comments before scanning. Comments don't render, and they legitimately
 * name classes for documentation ("this used to be `text-success-DEFAULT`") —
 * scanning them would flag the explanation rather than the code.
 */
function stripComments(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    // Line comments, but not the `//` in `https://`.
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1');
}

for (const file of walk(SRC)) {
  const content = stripComments(readFileSync(file, 'utf8'));

  for (const match of content.matchAll(STRING_RE)) {
    const literal = match[1] ?? match[2] ?? match[3] ?? '';
    // CSS box-sizing values are not Tailwind border colour utilities. Only
    // recognize this exact style-property context; className='border-box' must
    // still fail as an unregistered colour class, as must unknown tokens.
    if (/\bboxSizing\s*:\s*$/.test(content.slice(0, match.index)) &&
        ['border-box', 'content-box'].includes(literal)) continue;

    for (const word of literal.split(/\s+/)) {
      if (!word) continue;

      // Strip variant prefixes (`hover:`, `sm:`, `group-hover:` …).
      const body = word.replace(/^(?:[a-z-]+:)+/, '');
      // Skip CSS declarations, arbitrary values, interpolation, and anything
      // carrying punctuation — those are signs of a mis-paired string literal
      // (JSX text like "couldn't" throws single-quote pairing off), not classes.
      if (/[:;(){}$[\]'"<>=\\/]/.test(body)) continue;
      if (!/^[A-Za-z][A-Za-z0-9]*(-\S+)*$/.test(body)) continue;

      const cm = body.match(classRe);
      if (!cm) continue;

      const [, util, rest] = cm;
      const name = rest;

      // `slate-800`, `gray-400` … — check the shade number is real.
      if (STOCK_COLORS.has(name)) continue;
      if (/^[a-z]+-\d+$/.test(name)) {
        const [family, shade] = name.split('-');
        if (STOCK_COLORS.has(family) && !STOCK_SHADES.has(shade)) {
          if (!badShades.has(name)) badShades.set(name, new Set());
          badShades.get(name).add(`${file} (${util}-${name})`);
        }
        continue;
      }

      if (declared.has(name)) continue;

      if (!unregistered.has(name)) unregistered.set(name, new Set());
      unregistered.get(name).add(`${file} (${util}-${name})`);
    }
  }

  // Brand hexes must go through tokens (guidelines/Guidelines.md).
  for (const hexUse of content.matchAll(new RegExp(`(?:${COLOR_UTILS.join('|')})-\\[#([0-9a-fA-F]{6})\\]`, 'g'))) {
    const hex = hexUse[1].toLowerCase();
    if (!brandHexes.has(hex)) continue;
    if (!brandHexUse.has(hex)) brandHexUse.set(hex, new Set());
    brandHexUse.get(hex).add(file);
  }
}

// ── Verify candidates against the built CSS ──────────────────────────────────
let css = '';
try {
  const assets = join('dist', 'assets');
  css = readdirSync(assets)
    .filter((f) => f.endsWith('.css'))
    .map((f) => readFileSync(join(assets, f), 'utf8'))
    .join('\n');
} catch {
  console.error('Could not read dist/assets — run `npm run build` first.');
  process.exit(1);
}

// A candidate is only a real problem if it also compiles to nothing; that
// filters out utilities that resolve through Tailwind's own defaults.
const dead = [];
for (const [name, files] of unregistered) {
  const compiles = new RegExp(`\\.(?:[a-z-]+\\\\:)*(?:${COLOR_UTILS.join('|')})-${name}\\b`).test(css);
  if (!compiles) dead.push({ name, files: [...files] });
}

const shadeDead = [];
for (const [name, files] of badShades) {
  const compiles = new RegExp(`\\.(?:[a-z-]+\\\\:)*(?:${COLOR_UTILS.join('|')})-${name}\\b`).test(css);
  if (!compiles) shadeDead.push({ name, files: [...files] });
}

let failed = false;

if (dead.length > 0) {
  failed = true;
  console.error(`\n❌ ${dead.length} colour class(es) used but compiling to no CSS (unregistered tokens):\n`);
  for (const { name, files } of dead.sort((a, b) => b.files.length - a.files.length)) {
    console.error(`   ${name}  (${files.length} usage${files.length === 1 ? '' : 's'})`);
    for (const f of files.slice(0, 3)) console.error(`      - ${f}`);
    if (files.length > 3) console.error(`      … and ${files.length - 3} more`);
  }
  console.error(
    `\n   Fix in ${THEME}:\n` +
      `     1. add \`--<name>: <hex>;\` to :root (and .dark)\n` +
      `     2. add \`--color-<name>: var(--<name>);\` to the @theme inline block`,
  );
}

if (shadeDead.length > 0) {
  failed = true;
  console.error(`\n❌ ${shadeDead.length} class(es) use a shade that does not exist:\n`);
  for (const { name, files } of shadeDead) {
    console.error(`   ${name} — valid shades are ${[...STOCK_SHADES].join(', ')}`);
    for (const f of files) console.error(`      - ${f}`);
  }
}

if (brandHexUse.size > 0) {
  failed = true;
  console.error(`\n❌ ${brandHexUse.size} brand hex(es) used directly in utility classes:\n`);
  for (const [hex, files] of [...brandHexUse].sort((a, b) => b[1].size - a[1].size)) {
    console.error(`   #${hex}  →  should be the \`${brandHexes.get(hex)}\` token  (${files.size} file(s))`);
    for (const f of [...files].slice(0, 4)) console.error(`      - ${f}`);
    if (files.size > 4) console.error(`      … and ${files.size - 4} more`);
  }
  console.error(
    `\n   These are the exact replacements scripts/token-sweep.mjs performs — run it:\n` +
      `     node scripts/token-sweep.mjs\n`,
  );
}

if (failed) process.exit(1);

console.log(`✅ Design tokens OK — ${declared.size} tokens declared, all classes resolve, no brand hexes`);
