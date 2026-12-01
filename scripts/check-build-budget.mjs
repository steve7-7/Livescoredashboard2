// Run after `vite build --manifest`. Budgets are raw emitted JS bytes, matching
// Vite's chunk warning scale, not a claim about first-load transfer savings.
import { readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve('dist');
const manifest = JSON.parse(readFileSync(resolve(root, '.vite/manifest.json'), 'utf8'));
// 512 kB, raised from 500 kB when the NFL club registry landed (32 hubs,
// +13.5 kB of eager copy). The registry is deliberately reachable from the
// entry: `seoPages` builds the /teams link block and every club's definition
// from it, and `seoMeta` runs on every route change. The bytes are literal
// club names and blurbs, not logic — trimming them further would mean shipping
// stubs that read as the same page with a different noun, which is the
// duplicate cluster this registry already had to fix once. Headroom is now
// ~9 kB on purpose: the next league needs a real split, not another bump.
const MAX_CHUNK = 512_000;
const MAX_SCOREBOARD = 160_000;
const failures = [];
const chunks = [...new Set(Object.values(manifest).map((chunk) => chunk.file))]
  .filter((file) => file.endsWith('.js'))
  .map((file) => ({ file, bytes: statSync(resolve(root, file)).size }));
for (const chunk of chunks) {
  if (chunk.bytes > MAX_CHUNK) failures.push(`${chunk.file}: ${chunk.bytes} bytes exceeds ${MAX_CHUNK}`);
}
// Rollup may emit this shared dynamic chunk under a generated _LiveScores key.
const boardKey = Object.keys(manifest).find((key) => manifest[key].name === 'LiveScores');
const optionalKey = 'src/app/components/sports/MatchdayBoard.tsx';
const highlightsKey = 'src/app/components/sports/DashboardHighlights.tsx';
const board = boardKey && manifest[boardKey];
if (!board) failures.push('LiveScores chunk missing from manifest');
else if (statSync(resolve(root, board.file)).size > MAX_SCOREBOARD) failures.push(`LiveScores exceeds ${MAX_SCOREBOARD} bytes`);

function staticImports(key, visited = new Set()) {
  if (visited.has(key)) return visited;
  visited.add(key);
  for (const imported of manifest[key]?.imports ?? []) staticImports(imported, visited);
  return visited;
}
const entryKey = Object.keys(manifest).find((key) => manifest[key].isEntry && key.endsWith('.html'));
if (!entryKey) failures.push('Application entry missing from manifest');
if (!manifest[optionalKey]?.isDynamicEntry) failures.push('MatchdayBoard must remain a dynamic entry');
if (!manifest[highlightsKey]?.isDynamicEntry) failures.push('DashboardHighlights must remain a dynamic entry');
for (const key of [entryKey, boardKey].filter(Boolean)) {
  if (staticImports(key).has(optionalKey)) failures.push(`MatchdayBoard is eagerly reachable from ${key}`);
  if (staticImports(key).has(highlightsKey)) failures.push(`DashboardHighlights is eagerly reachable from ${key}`);
}
console.log('Largest JavaScript chunks (raw kB):');
for (const chunk of chunks.sort((a, b) => b.bytes - a.bytes).slice(0, 6)) {
  console.log(`  ${(chunk.bytes / 1000).toFixed(2)}  ${chunk.file}`);
}
if (failures.length) {
  console.error(`Build budget failed:\n${failures.join('\n')}`);
  process.exitCode = 1;
} else console.log('Build budgets passed; Matchday board and dashboard highlights remain on demand.');
