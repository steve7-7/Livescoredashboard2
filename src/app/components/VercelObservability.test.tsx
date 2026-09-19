import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { VercelObservability } from './VercelObservability';

/**
 * Reporting must be production-only.
 *
 * Both Vercel packages inject a script tag on mount. Outside a Vercel
 * deployment that script points at a debug build on `va.vercel-scripts.com`
 * (`getScriptSrc` in each package), so mounting unconditionally would pull
 * third-party code into every local `npm run dev` and every test run, for data
 * that has nowhere to go.
 *
 * These assertions are about *our* gate, not about the packages' behaviour:
 * `import.meta.env.PROD` is false under Vitest, which is exactly the condition
 * a developer's machine runs under too.
 */

/** Any script the Vercel integrations would inject, in either environment. */
const INJECTED_SCRIPT_SELECTOR =
  'script[src*="vercel-scripts"], script[src*="vercel/insights"], script[src*="vercel/speed-insights"]';

const injectedScripts = () =>
  Array.from(document.head.querySelectorAll(INJECTED_SCRIPT_SELECTOR));

/** The globals the packages install on `window` when they run. */
const installedGlobals = () => {
  const w = window as unknown as Record<string, unknown>;
  return ['va', 'vaq', 'vam', 'si', 'siq'].filter((key) => key in w);
};

beforeEach(() => {
  injectedScripts().forEach((script) => script.remove());
  delete (window as unknown as Record<string, unknown>).va;
  delete (window as unknown as Record<string, unknown>).vam;
  delete (window as unknown as Record<string, unknown>).si;
});

afterEach(() => {
  cleanup();
  injectedScripts().forEach((script) => script.remove());
  vi.unstubAllEnvs();
});

describe('VercelObservability', () => {
  it('renders nothing and injects nothing outside a production build', () => {
    const { container } = render(<VercelObservability />);

    expect(container.innerHTML).toBe('');
    expect(injectedScripts()).toHaveLength(0);
  });

  it('installs no analytics globals outside a production build', () => {
    render(<VercelObservability />);

    // The packages set `window.va` / `window.si` on mount. If either appears
    // here, the production gate has been bypassed and local dev will start
    // reporting — or trying to.
    expect(installedGlobals()).toEqual([]);
  });

  it('mounts both integrations when the build is a production build', () => {
    vi.stubEnv('PROD', 'true' as unknown as boolean);

    const { container } = render(<VercelObservability />);

    // Still no markup of its own — both components render null by design.
    expect(container.innerHTML).toBe('');
    // But the integration is now live: the packages inject their loader script.
    // If this assertion ever fails, the wiring is a no-op and the production
    // site would ship silently unmonitored.
    expect(injectedScripts().length).toBeGreaterThan(0);
  });
});
