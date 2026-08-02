/**
 * Phase 1 token sweep: replace hardcoded brand-hex Tailwind classes with
 * design tokens. 1:1 value mapping (no visual change) — see UPGRADE_PLAN §4.2.
 * Run: node scripts/token-sweep.mjs
 */
import { readdirSync, readFileSync, writeFileSync, statSync } from 'fs';
import { join, extname } from 'path';

const ROOT = new URL('../src/', import.meta.url).pathname;

const HEX_TO_TOKEN = {
  '0d1117': 'background',
  '0a0d12': 'background-deep',
  '0b1220': 'background-deep',
  '161b22': 'surface',
  '1c2333': 'surface-raised',
  '00d4ff': 'accent',
  '0066ff': 'accent-deep',
  '00ff88': 'accent-success',
  '00b8e6': 'accent',
  '00bbdd': 'accent',
  '00e6ff': 'accent',
  '50e3c2': 'accent-success',
  '85f509': 'accent-success',
};

const UTILS = [
  'bg', 'text', 'border', 'from', 'to', 'via', 'shadow', 'ring',
  'fill', 'stroke', 'decoration', 'divide', 'placeholder', 'outline', 'accent',
];

function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      if (name === 'node_modules' || name === 'dist') continue;
      out.push(...walk(full));
    } else if (extname(full) === '.tsx' || extname(full) === '.ts' || extname(full) === '.css') {
      out.push(full);
    }
  }
  return out;
}

let total = 0;
for (const file of walk(ROOT)) {
  let content = readFileSync(file, 'utf8');
  const before = content;
  for (const [hex, token] of Object.entries(HEX_TO_TOKEN)) {
    for (const util of UTILS) {
      const re = new RegExp(`((?:[a-z-]+:)*)${util}-\\[#${hex}\\](\\/[0-9]+)?`, 'g');
      content = content.replace(re, (_m, prefix, opacity) => {
        total++;
        return `${prefix}${util}-${token}${opacity ?? ''}`;
      });
    }
  }
  if (content !== before) writeFileSync(file, content);
}

console.log(`✓ Token sweep complete — ${total} class replacements across src/`);
