// Team tints.
//
// The provider supplies no usable colour (V2's `teams.home.color` is `""` for
// every team; V1 has no field), so the hue is derived from the name. That makes
// determinism the property everything else rests on: the same team must look
// the same on every render and in every session, or the plate flickers between
// page loads and two rows of the same fixture disagree.

import { describe, expect, it } from 'vitest';
import {
  deriveHue,
  hashName,
  hueFromHex,
  plateGradient,
  resolveTeamTint,
  tintCss,
} from './teamTint';

describe('hashName', () => {
  it('is stable for the same input', () => {
    expect(hashName('River Plate')).toBe(hashName('River Plate'));
  });

  it('does not collide on names that differ by one character', () => {
    // Adjacent rows are usually related clubs; identical plates look like a bug.
    expect(hashName('Inter')).not.toBe(hashName('Inter Miami'));
    expect(hashName('Manchester United')).not.toBe(hashName('Manchester City'));
  });

  it('stays inside 32 bits', () => {
    for (const name of ['', 'a', 'River Plate', 'Urawa Red Diamonds', '1234567890']) {
      const hash = hashName(name);
      expect(Number.isInteger(hash)).toBe(true);
      expect(hash).toBeGreaterThanOrEqual(0);
      expect(hash).toBeLessThanOrEqual(0xffffffff);
    }
  });
});

describe('deriveHue', () => {
  it('produces a hue in range', () => {
    for (const name of ['Arsenal', 'Chelsea', 'Fenerbahçe', 'Grêmio', '']) {
      const hue = deriveHue(name);
      expect(hue).toBeGreaterThanOrEqual(0);
      expect(hue).toBeLessThan(360);
      expect(Number.isInteger(hue)).toBe(true);
    }
  });

  it('is case- and whitespace-insensitive, so a name variant keeps its colour', () => {
    expect(deriveHue('  river plate ')).toBe(deriveHue('River Plate'));
  });

  it('spreads distinct teams across the wheel', () => {
    const names = [
      'Arsenal',
      'Chelsea',
      'Liverpool',
      'Everton',
      'Barcelona',
      'Real Madrid',
      'Bayern Munich',
      'Dortmund',
    ];
    const hues = new Set(names.map(deriveHue));

    // Not a statistical claim — just that we are not collapsing many teams onto
    // a handful of hues.
    expect(hues.size).toBeGreaterThanOrEqual(6);
  });

  it('has a deliberate neutral for a nameless channel', () => {
    expect(deriveHue('')).toBe(214);
  });
});

describe('hueFromHex', () => {
  it('reads the hue of a real colour', () => {
    expect(hueFromHex('#ff0000')).toBe(0);
    expect(hueFromHex('#00ff00')).toBe(120);
    expect(hueFromHex('#0000ff')).toBe(240);
    expect(hueFromHex('#ffff00')).toBe(60);
  });

  it('expands short hex', () => {
    expect(hueFromHex('#f00')).toBe(hueFromHex('#ff0000'));
  });

  it('refuses greys, because a grey kit has no hue to paint', () => {
    // Returning 0 here would paint every grey-clad team red.
    expect(hueFromHex('#808080')).toBeUndefined();
    expect(hueFromHex('#000000')).toBeUndefined();
    expect(hueFromHex('#ffffff')).toBeUndefined();
  });

  it('refuses anything that is not a colour', () => {
    expect(hueFromHex('')).toBeUndefined();
    expect(hueFromHex('red')).toBeUndefined();
    // The value reaches a CSS declaration, so it must not be interpolatable.
    expect(hueFromHex('red; background: url(evil)')).toBeUndefined();
  });
});

describe('resolveTeamTint', () => {
  it('uses the derived hue when the provider sends no colour', () => {
    expect(resolveTeamTint('River Plate').hue).toBe(deriveHue('River Plate'));
    expect(resolveTeamTint('River Plate', '').hue).toBe(deriveHue('River Plate'));
  });

  it('prefers the provider’s colour when it is real', () => {
    // The day the provider starts sending colours, the plate follows with no
    // other change.
    expect(resolveTeamTint('River Plate', '#0000ff').hue).toBe(240);
  });

  it('falls back to the name when the provider sends a useless colour', () => {
    expect(resolveTeamTint('River Plate', '#ffffff').hue).toBe(deriveHue('River Plate'));
  });

  it('keeps saturation and lightness low enough for white text on top', () => {
    const tint = resolveTeamTint('Arsenal');
    expect(tint.lightness).toBeLessThanOrEqual(45);
    expect(tint.saturation).toBeGreaterThanOrEqual(50);
  });

  it('handles a nameless channel', () => {
    expect(resolveTeamTint(undefined).hue).toBe(214);
  });
});

describe('tintCss', () => {
  it('emits a CSS colour in the tint’s hue', () => {
    const css = tintCss({ hue: 210, saturation: 62, lightness: 38 });
    expect(css).toBe('hsl(210 62% 38% / 0.55)');
  });

  it('accepts an explicit alpha', () => {
    expect(tintCss({ hue: 210, saturation: 62, lightness: 38 }, 0.4)).toContain('/ 0.4)');
  });

  it('rounds fractional hues, so the string stays stable', () => {
    expect(tintCss({ hue: 210.6, saturation: 62, lightness: 38 })).toContain('hsl(211 ');
  });
});

describe('plateGradient', () => {
  const home = { hue: 10, saturation: 62, lightness: 38 };
  const away = { hue: 250, saturation: 62, lightness: 38 };

  it('puts home on the left and away on the right', () => {
    const gradient = plateGradient(home, away);

    expect(gradient.startsWith('linear-gradient(')).toBe(true);
    expect(gradient.indexOf('hsl(10 ')).toBeLessThan(gradient.indexOf('hsl(250 '));
    expect(gradient.trimEnd().endsWith('100%)')).toBe(true);
  });

  it('is a pure function of the two tints', () => {
    expect(plateGradient(home, away)).toBe(plateGradient(home, away));
    expect(plateGradient(home, away)).not.toBe(plateGradient(away, home));
  });
});
