/**
 * Phase 1: dark-ify components that were written light-first with `dark:`
 * variants. The app is dark-only (`.dark` is never applied), so the light
 * classes render — white cards, dark text on dark backgrounds. This script
 * collapses `LIGHT dark:DARK` pairs to just DARK.
 * Run: node scripts/darkify.mjs
 */
import { readFileSync, writeFileSync } from 'fs';

const FILES = [
  'src/app/components/SlideResults.tsx',
  'src/app/pages/PremiumUpgrade.tsx',
  'src/app/pages/SubscriptionManagement.tsx',
  'src/app/components/RecentResultsSlider.tsx',
  'src/app/pages/PredictionsList.tsx',
];

const COLOR_RE = /(slate|gray|zinc|neutral|stone|white|black|green|red|emerald|amber|blue|cyan|teal)-/;

function pairPrefix(token) {
  const m = token.match(/^((?:[a-z-]+:)*)([a-z-]+?)-/);
  if (!m) return null;
  return m[1] + m[2] + '-';
}

function darkifyClass(str) {
  const tokens = str.split(/\s+/).filter(Boolean);
  const out = [];
  for (const t of tokens) {
    if (t.startsWith('dark:')) {
      const darkUtil = t.slice('dark:'.length);
      const prefix = pairPrefix(darkUtil);
      let replaced = false;
      if (prefix) {
        for (let i = out.length - 1; i >= 0; i--) {
          const light = out[i];
          if (light.startsWith('dark:')) continue;
          if (pairPrefix(light) === prefix && COLOR_RE.test(light)) {
            out[i] = darkUtil;
            replaced = true;
            break;
          }
        }
      }
      if (!replaced) out.push(darkUtil);
    } else {
      out.push(t);
    }
  }
  return out.join(' ');
}

let totalPairs = 0;
for (const file of FILES) {
  let s = readFileSync(file, 'utf8');
  const before = s;
  // className="..." strings
  s = s.replace(/className="([^"]*)"/g, (_m, cls) => {
    const next = darkifyClass(cls);
    if (next !== cls) totalPairs++;
    return `className="${next}"`;
  });
  // className={`...`} template literals (no ${} inside class part in these files)
  s = s.replace(/className=\{`([^`$]*)`\}/g, (_m, cls) => {
    const next = darkifyClass(cls);
    if (next !== cls) totalPairs++;
    return `className={\`${next}\`}`;
  });
  if (s !== before) writeFileSync(file, s);
  console.log(`✓ ${file}`);
}
console.log(`Total class strings transformed: ${totalPairs}`);
