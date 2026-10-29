import { describe, expect, it } from 'vitest';
import { SITE_URL } from './siteUrl';

// `?raw` pulls the public files in as source text without node:fs (this tree
// is typed as `vite/client` only), same pattern as routesSource in seo.test.ts.
import llmsTxt from '../../public/llms.txt?raw';
import aiCatalogRaw from '../../public/ai-catalog.json?raw';
import aiCatalogWellKnownRaw from '../../public/.well-known/ai-catalog.json?raw';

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
  const catalog = JSON.parse(aiCatalogRaw) as {
    specVersion?: string;
    host?: { displayName?: string; identifier?: string };
    entries?: Array<{
      identifier?: string;
      displayName?: string;
      type?: string;
      url?: string;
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
    expect(catalog.specVersion).toBeTruthy();
    expect(catalog.host?.displayName).toBe('ScoreHub');
    // Derived, not repeated: the catalogue must name whatever origin
    // `SITE_URL` publishes, so a domain move cannot leave it stale.
    expect(catalog.host?.identifier).toBe(new URL(SITE_URL).host);
  });

  it('lists entries with URN identifiers, types and URLs on this origin', () => {
    expect(catalog.entries && catalog.entries.length > 0).toBe(true);
    for (const entry of catalog.entries!) {
      expect(entry.identifier, `${entry.displayName} missing identifier`).toMatch(
        new RegExp(`^urn:ai:${new URL(SITE_URL).host.replace(/\./g, '\\.')}:`),
      );
      expect(entry.displayName).toBeTruthy();
      // IANA media type of the artifact the entry points at.
      expect(entry.type, `${entry.displayName} missing type`).toMatch(/^[a-z]+\/[\w.+-]+$/);
      expect(entry.url?.startsWith(`${SITE_URL}/`), `${entry.displayName} off-origin url`).toBe(true);
      expect(entry.description && entry.description.length > 20).toBe(true);
    }
  });

  it('carries representativeQueries so registries can match agent intents', () => {
    for (const entry of catalog.entries!) {
      expect(
        entry.representativeQueries && entry.representativeQueries.length > 0,
        `${entry.displayName} missing representativeQueries`,
      ).toBe(true);
    }
  });
});
