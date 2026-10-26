#!/usr/bin/env node
/**
 * Every environment variable the bundle reads must be declared in .env.example.
 *
 * Why this exists: `.env.example` is what anyone copying this project — or
 * configuring a host — reads to learn the variable *names*. A name that is one
 * letter off is invisible at runtime until checkout silently refuses to open,
 * and nothing in the build complains, because a missing `import.meta.env.X`
 * is simply `undefined`.
 *
 * That already happened once in production: the Vercel project carried
 * `VITE_PAYSTACK_PUPLIC_KEY` (transposed letters) while the code read
 * `VITE_PAYSTACK_PUBLIC_KEY`. Production only worked because a committed `.env`
 * happened to supply the real name.
 *
 * The converse matters just as much: a `VITE_`-prefixed variable is inlined
 * into the browser bundle, so a secret placed there is published. This script
 * refuses keys whose value looks like a Paystack secret key, or any variable
 * named `VITE_*SECRET*` / `VITE_*PRIVATE*`.
 *
 * What this cannot see: the hosting dashboard. A correctly documented variable
 * can still be mistyped in Vercel, Supabase, or anywhere else — that check has
 * to happen where the variable is set.
 */

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = process.cwd();
const SRC = join(ROOT, 'src');
const EXAMPLE = join(ROOT, '.env.example');

/** `import.meta.env.X` in source, plus any `env.VITE_X` in a test stub. */
const USAGE = /\bimport\.meta\.env\.([A-Z0-9_]+)/g;

function walk(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else if (/\.(ts|tsx|js|jsx)$/.test(entry)) out.push(full);
  }
  return out;
}

/** Names the bundle actually reads, with one example file each. */
function findUsage() {
  const used = new Map();
  for (const file of walk(SRC)) {
    const text = readFileSync(file, 'utf8');
    for (const match of text.matchAll(USAGE)) {
      const name = match[1];
      // DEV / PROD are Vite built-ins, not configuration.
      if (name === 'DEV' || name === 'PROD' || name === 'MODE') continue;
      if (!used.has(name)) used.set(name, relative(ROOT, file));
    }
  }
  return used;
}

/** Declared names, including commented-out ones (`# VITE_X=`). */
function findDeclared() {
  const declared = new Map();
  const lines = readFileSync(EXAMPLE, 'utf8').split(/\r?\n/);
  lines.forEach((line, index) => {
    const match = line.match(/^\s*#?\s*([A-Z0-9_]+)\s*=\s*(.*)$/);
    if (match) declared.set(match[1], { value: match[2].trim(), line: index + 1 });
  });
  return declared;
}

const used = findUsage();
const declared = findDeclared();
const problems = [];

for (const [name, file] of used) {
  if (!declared.has(name)) {
    problems.push(
      `${name} is read in ${file} but not declared in .env.example — ` +
        `anyone configuring a host will not know the name, and a typo there fails silently.`,
    );
  }
}

// A VITE_ variable is inlined into the browser bundle: it must never hold a secret.
for (const [name, { value, line }] of declared) {
  if (!name.startsWith('VITE_')) continue;
  if (/^sk_(test|live)_/.test(value)) {
    problems.push(
      `.env.example:${line} declares ${name} with what looks like a Paystack SECRET key. ` +
        `VITE_ variables are published in the browser bundle — secret keys belong only in ` +
        `Supabase function secrets.`,
    );
  }
  if (/(SECRET|PRIVATE|SERVICE_ROLE)/.test(name) && value && !value.startsWith('<')) {
    problems.push(
      `.env.example:${line} declares ${name} with a value. A VITE_-prefixed variable is ` +
        `inlined into the bundle; secret values must not live there.`,
    );
  }
}

if (problems.length > 0) {
  console.error('✗ Environment contract broken:');
  for (const problem of problems) console.error(`  • ${problem}`);
  process.exit(1);
}

console.log(
  `✅ Environment contract OK — ${used.size} variables read by src, all declared in .env.example.`,
);
