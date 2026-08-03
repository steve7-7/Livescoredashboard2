/**
 * Phase 1: refactor informational pages onto the shared PageShell primitive.
 * Converts: <div class="max-w-4xl mx-auto px-4 sm:px-6 py-16"><h1>…</h1>[<p subtitle>]
 * into:     <PageShell title="…" subtitle="…">…
 */
import { readFileSync, writeFileSync } from 'fs';

const PAGES = [
  'About', 'Careers', 'Press', 'Contact', 'Advertise', 'Partners',
  'HelpCenter', 'TermsOfService', 'PrivacyPolicy', 'CookiePolicy', 'AccessibilityStatement',
];

const WRAPPER_RE = /<div className="max-w-4xl mx-auto px-4 sm:px-6 py-16">\s*\n(\s*)<h1 className="text-4xl font-black text-white mb-\d+">([^<]+)<\/h1>\s*\n(?:(.*?))?/s;

for (const page of PAGES) {
  const path = `src/app/pages/${page}.tsx`;
  let s = readFileSync(path, 'utf8');
  const orig = s;

  // Extract title + optional subtitle from the wrapper header
  const m = s.match(/<div className="max-w-4xl mx-auto px-4 sm:px-6 py-16">\s*\n(\s*)<h1 className="text-4xl font-black text-white mb-\d+">([^<]+)<\/h1>\s*\n((?:\s*)<p className="text-gray-400[^"]*">([^<]+)<\/p>\s*\n)?/);
  if (!m) {
    console.log(`SKIP (no wrapper): ${page}`);
    continue;
  }
  const title = m[2].trim();
  const subtitle = (m[4] ?? '').trim();

  // Remove wrapper opening + h1 + subtitle
  s = s.replace(m[0], '');

  // Replace the wrapper's closing </div> (the last one before "  );") with </PageShell>
  s = s.replace(/\n(\s*)<\/div>\n(\s*\);\n\};)/, '\n$1</PageShell>\n$2');

  // Insert import (alphabetically after the first import block) and open PageShell after return (
  const importLine = `import { PageShell } from '../components/ui/PageShell';\n`;
  if (!s.includes('PageShell')) {
    s = s.replace(/(import .*\n)/, `$1${importLine}`);
  }
  s = s.replace(/return \(\n/, `return (\n    <PageShell${subtitle ? ` title="${title}" subtitle="${subtitle}"` : ` title="${title}"`}>\n`);

  writeFileSync(path, s);
  console.log(`✓ ${page} — title="${title}"${subtitle ? ` subtitle="${subtitle.slice(0, 40)}…"` : ''}`);
}
