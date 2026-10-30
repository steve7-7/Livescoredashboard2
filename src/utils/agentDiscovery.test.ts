import { describe, expect, it } from 'vitest';
import { SITE_URL } from './siteUrl';

// `?raw` pulls the public files in as source text without node:fs (this tree
// is typed as `vite/client` only), same pattern as routesSource in seo.test.ts.
import llmsTxt from '../../public/llms.txt?raw';
import aiCatalogRaw from '../../public/ai-catalog.json?raw';
import aiCatalogWellKnownRaw from '../../public/.well-known/ai-catalog.json?raw';
import robotsTxt from '../../public/robots.txt?raw';
import indexHtml from '../../index.html?raw';

/**
 * The AI-discovery audit checks: /llms.txt must be real Markdown (an H1 and
 * links), and ai-catalog.json must be valid JSON conforming to the ARD /
 * AI Catalog manifest shape. The SPA catch-all rewrite serves index.html for
 * any unknown path, so a missing or malformed file is invisible until an
 * auditor complains — these tests fail first.
 */
describe('llms.txt', () => {
  it('starts with an H1 header', () => {
    expect(llmsTxt.startsWith('# ')).toBe(true);
    expect(llmsTxt).toMatch(/^# ScoreHub$/m);
  });

  it('opens with a summary blockquote, per the llmstxt.org format', () => {
    expect(llmsTxt).toMatch(/^> .+/m);
  });

  it('contains markdown links in H2 sections', () => {
    const links = [...llmsTxt.matchAll(/\[[^\]]+\]\((https?:[^)]+)\)/g)];
    expect(links.length).toBeGreaterThan(10);

    const sections = [...llmsTxt.matchAll(/^## .+$/gm)];
    expect(sections.length).toBeGreaterThanOrEqual(2);
    // Every link must sit inside some section (i.e. after the first H2).
    const firstSectionIndex = llmsTxt.indexOf('## ');
    for (const match of links) {
      expect(match.index!, `link outside a section: ${match[0]}`).toBeGreaterThan(firstSectionIndex);
    }
  });

  it('points every link at the canonical origin', () => {
    const links = [...llmsTxt.matchAll(/\[[^\]]+\]\((https?:[^)]+)\)/g)];
    for (const match of links) {
      expect(match[1].startsWith(`${SITE_URL}/`), `off-origin link: ${match[1]}`).toBe(true);
    }
  });
});

describe('ai-catalog.json', () => {
  /**
   * The manifest is validated by external registries against the ARD JSON
   * Schema (ards-project/ard-spec, `spec/schemas/ai-catalog.schema.json`), not
   * by anything in this repo — so a wrong field is invisible here and fatal
   * there. That is exactly how `urn:ai:` shipped in all four entries: the old
   * assertion in this file *pinned the wrong scheme*, so the test protecting
   * the manifest was the thing keeping it broken.
   *
   * ADR-0009 moved the namespace identifier from `ai` to `air`. The schema's
   * own pattern is the contract, so it is copied here verbatim.
   */
  const IDENTIFIER_PATTERN = /^urn:air:[a-zA-Z0-9.-]+(:[a-zA-Z0-9._-]+)+$/;

  /** `additionalProperties: false` on the host block, per the schema. */
  const HOST_KEYS = new Set(['displayName', 'identifier', 'documentationUrl', 'logoUrl', 'trustManifest']);

  const catalog = JSON.parse(aiCatalogRaw) as {
    specVersion?: string;
    host?: Record<string, unknown> & { displayName?: string; identifier?: string; documentationUrl?: string };
    entries?: Array<{
      identifier?: string;
      displayName?: string;
      type?: string;
      url?: string;
      data?: unknown;
      description?: string;
      capabilities?: string[];
      representativeQueries?: string[];
    }>;
  };

  it('is valid JSON at both hosted paths, byte-identical', () => {
    expect(() => JSON.parse(aiCatalogRaw)).not.toThrow();
    expect(() => JSON.parse(aiCatalogWellKnownRaw)).not.toThrow();
    expect(aiCatalogWellKnownRaw).toBe(aiCatalogRaw);
  });

  it('declares the host', () => {
    // The schema's specVersion enum is exactly ["1.0"].
    expect(catalog.specVersion).toBe('1.0');
    expect(catalog.host?.displayName).toBe('ScoreHub');
    // Derived, not repeated: the catalogue must name whatever origin
    // `SITE_URL` publishes, so a domain move cannot leave it stale.
    expect(catalog.host?.identifier).toBe(new URL(SITE_URL).host);
  });

  it('carries only host keys the schema allows', () => {
    for (const key of Object.keys(catalog.host ?? {})) {
      expect(HOST_KEYS.has(key), `host.${key} is not in the schema (additionalProperties: false)`).toBe(true);
    }
    // Documentation an agent can read before calling anything.
    expect(catalog.host?.documentationUrl?.startsWith(`${SITE_URL}/`)).toBe(true);
  });

  it('uses the urn:air: namespace, not the pre-ADR-0009 urn:ai:', () => {
    // Named separately from the pattern check so the failure message says what
    // to do. This is the exact defect an external validator reported.
    for (const entry of catalog.entries!) {
      expect(entry.identifier, `${entry.displayName} still uses the retired scheme`).not.toMatch(/^urn:ai:/);
    }
  });

  it('lists entries whose identifiers match the ARD schema pattern', () => {
    expect(catalog.entries && catalog.entries.length > 0).toBe(true);
    for (const entry of catalog.entries!) {
      expect(entry.identifier, `${entry.displayName} identifier`).toMatch(IDENTIFIER_PATTERN);
      // urn:air:<publisher>:<namespace>:<name> — the publisher segment must be
      // this host, so the catalog can only speak for a domain we control.
      expect(entry.identifier!.startsWith(`urn:air:${new URL(SITE_URL).host}:`)).toBe(true);
      expect(entry.displayName).toBeTruthy();
      // IANA media type of the artifact the entry points at.
      expect(entry.type, `${entry.displayName} missing type`).toMatch(/^[a-z]+\/[\w.+-]+$/);
      expect(entry.description && entry.description.length > 20).toBe(true);
    }
  });

  it('points every entry at a URL on this origin, never inline data', () => {
    for (const entry of catalog.entries!) {
      // The schema's `oneOf` requires exactly one of `url` / `data`.
      expect('data' in entry, `${entry.displayName} carries both url and data`).toBe(false);
      expect(entry.url?.startsWith(`${SITE_URL}/`), `${entry.displayName} off-origin url`).toBe(true);
    }
  });

  it('carries two to five representativeQueries so registries can match intents', () => {
    // minItems 2, maxItems 5 — one of the strictest rules in the schema, and
    // the easiest to break by adding "just one more" example query.
    for (const entry of catalog.entries!) {
      const queries = entry.representativeQueries ?? [];
      expect(queries.length, `${entry.displayName} has ${queries.length} representativeQueries`).toBeGreaterThanOrEqual(2);
      expect(queries.length, `${entry.displayName} has ${queries.length} representativeQueries`).toBeLessThanOrEqual(5);
      for (const query of queries) expect(query.trim().length).toBeGreaterThan(0);
    }
  });

  it('is also reachable through the discovery mechanisms the spec lists', () => {
    // The well-known file is the primary mechanism, but a crawler that never
    // guesses the path needs one of the others: the robots.txt Agentmap
    // directive, or the HTML <link rel="ai-catalog">.
    expect(robotsTxt).toMatch(/^Agentmap: https:\/\/\S+\/\.well-known\/ai-catalog\.json$/m);
    expect(indexHtml).toMatch(/<link[^>]+rel="ai-catalog"[^>]+href="[^"]*ai-catalog\.json"/);
  });
});
