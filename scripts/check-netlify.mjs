// Use the host's actual function bundler rather than assuming TypeScript is enough.
import {zipFunctions} from '@netlify/zip-it-and-ship-it';
import {parse} from '@iarna/toml';
import {readFileSync, mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
const config = parse(readFileSync('netlify.toml', 'utf8'));
mkdirSync('.netlify/function-check', {recursive: true});
const options = {};
for (const [name, entry] of Object.entries(config.functions)) {
  if (typeof entry !== 'object') continue;
  options[name] = {nodeBundler: config.functions.node_bundler, externalNodeModules: entry.external_node_modules, includedFiles: entry.included_files};
}
options['*'] = {nodeBundler: config.functions.node_bundler};
const results = await zipFunctions(config.build.functions, '.netlify/function-check', {basePath: process.cwd(), config: options});
assert.equal(results.length, 9, 'All eight API wrappers and the unknown-route handler must bundle');
for (const result of results) assert.ok(result.path, `Missing function artifact: ${result.name}`);
console.log(`Netlify bundling OK — ${results.length} functions packaged. Host deployment/routing not verified.`);
