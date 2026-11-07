// Vercel treats source files under api/ as functions, including colocated tests.
// Keep entrypoints here and tests in tests/api/; never require a paid upgrade
// merely to deploy tests. Conservative source count matches this Node project.
import { readFileSync, readdirSync } from 'node:fs';
import { resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
export const HOBBY_FUNCTION_LIMIT = 12;
export function apiSourceFiles(root = process.cwd()) {
  const walk = (directory) => readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const path = resolve(directory, entry.name);
    return entry.isDirectory() ? walk(path) : [relative(root, path).replaceAll('\\', '/')];
  });
  return walk(resolve(root, 'api')).filter(file => /\.(?:[cm]?[jt]sx?|py|go|rb)$/.test(file)).sort();
}
export function validateApiFiles(files) {
  const errors = [];
  const tests = files.filter(file => /(?:^|\/)(?:__tests__|__mocks__|fixtures)(?:\/|$)|(?:^|\/)[^/]+\.(?:test|spec)\.[^/]+$/i.test(file));
  if (tests.length) errors.push(`Tests/fixtures must live outside api/: ${tests.join(', ')}`);
  if (files.length > HOBBY_FUNCTION_LIMIT) errors.push(`${files.length} potential functions exceeds the Hobby limit of ${HOBBY_FUNCTION_LIMIT}. Consolidate entrypoints rather than deploying test files.`);
  return errors;
}
export function validateFunctionPackaging(config) {
  return Object.entries(config.functions ?? {}).flatMap(([file, options]) =>
    options.includeFiles !== undefined && typeof options.includeFiles !== 'string'
      ? [`functions.${file}.includeFiles must be a glob string, not an array.`] : []);
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const files = apiSourceFiles();
  const config = JSON.parse(readFileSync(resolve(process.cwd(), 'vercel.json'), 'utf8'));
  const errors = [...validateApiFiles(files), ...validateFunctionPackaging(config)];
  if (errors.length) {
    console.error(errors.join('\n'));
    process.exitCode = 1;
  } else {
    console.log(`Vercel packaging OK — ${files.length}/${HOBBY_FUNCTION_LIMIT} function entrypoints; no API tests deployed.`);
  }
}
