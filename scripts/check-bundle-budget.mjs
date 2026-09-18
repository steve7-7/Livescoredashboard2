#!/usr/bin/env node
/**
 * Post-build guards. Run after `vite build` (see .github/workflows/ci.yml).
 *
 *   1. Bundle budget — the app shipped as one 810 kB chunk and was code-split
 *      down to ~224 kB gzip. Without a ceiling it quietly regrows, so this fails
 *      the build when a chunk creeps past the limit.
 *   2. Secret scan — nothing resembling a server secret may reach the browser.
 *      The Supabase anon key and Paystack *public* key are expected in the
 *      bundle (they are public by design); secret keys and service-role
 *      credentials are not.
 *
 * Usage: node scripts/check-bundle-budget.mjs [--max-kb=260]
 */

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join } from 'node:path';

const DIST = 'dist/assets';

// Largest single chunk, gzip. Current worst case is ~224 kB; the headroom
// absorbs normal feature growth while still catching an accidental
// un-splitting of the bundle (e.g. a static import of a lazy route).
const DEFAULT_MAX_KB = 260;

const maxKbArg = process.argv.find((a) => a.startsWith('--max-kb='));
const maxKb = maxKbArg ? Number(maxKbArg.split('=')[1]) : DEFAULT_MAX_KB;

if (!Number.isFinite(maxKb) || maxKb <= 0) {
  console.error(`Invalid --max-kb value: ${maxKbArg}`);
  process.exit(1);
}

let entries;
try {
  entries = readdirSync(DIST).filter((f) => f.endsWith('.js'));
} catch {
  console.error(`Could not read ${DIST} — run \`npm run build\` first.`);
  process.exit(1);
}

if (entries.length === 0) {
  console.error(`No JS assets found in ${DIST}.`);
  process.exit(1);
}

// ── 1. Bundle budget ─────────────────────────────────────────────────────────
const chunks = entries
  .map((file) => {
    const path = join(DIST, file);
    const raw = readFileSync(path);
    return {
      file,
      bytes: statSync(path).size,
      gzipBytes: gzipSync(raw).length,
      raw,
    };
  })
  .sort((a, b) => b.gzipBytes - a.gzipBytes);

const totalGzip = chunks.reduce((sum, c) => sum + c.gzipBytes, 0);
const largest = chunks[0];
const largestKb = largest.gzipBytes / 1024;

console.log(`Largest chunk: ${largest.file} — ${largestKb.toFixed(1)} kB gzip (limit ${maxKb} kB)`);
console.log(`All JS: ${(totalGzip / 1024).toFixed(1)} kB gzip across ${chunks.length} chunks`);

let failed = false;

if (largestKb > maxKb) {
  console.error(
    `\n❌ Bundle budget exceeded: ${largestKb.toFixed(1)} kB gzip > ${maxKb} kB.\n` +
      `   Split the route/feature you just added with React.lazy, or extend` +
      ` manualChunks in vite.config.ts.\n` +
      `   To raise the ceiling deliberately: node scripts/check-bundle-budget.mjs --max-kb=<n>`,
  );
  failed = true;
} else {
  console.log('✅ Bundle budget OK');
}

// ── 2. Secret scan ───────────────────────────────────────────────────────────
// Patterns that must never appear in client output. Kept narrow on purpose:
// a broad "key" match would flag the public anon/public keys, which belong here.
const FORBIDDEN = [
  { name: 'Paystack secret key', re: /sk_(live|test)_[A-Za-z0-9]/ },
  { name: 'Supabase service-role key', re: /service_role/ },
  { name: 'RapidAPI key assignment', re: /RAPIDAPI_[A-Z_]*KEY/ },
  { name: 'private key block', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
];

const findings = [];
for (const chunk of chunks) {
  const text = chunk.raw.toString('utf8');
  for (const { name, re } of FORBIDDEN) {
    if (re.test(text)) findings.push(`${name} in ${chunk.file}`);
  }
}

if (findings.length > 0) {
  console.error('\n❌ Secret-like values found in the client bundle:');
  for (const finding of findings) console.error(`   - ${finding}`);
  console.error('   Server secrets belong in edge-function env, never in VITE_* vars.');
  failed = true;
} else {
  console.log('✅ No secret-like values in the bundle');
}

process.exit(failed ? 1 : 0);
