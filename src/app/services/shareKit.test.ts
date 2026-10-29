import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  canvasToBlob,
  downloadBlob,
  drawShareCard,
  fitFont,
  shareCard,
  shareFileName,
  shareLinks,
  siteHost,
} from './shareKit';
import { SITE_URL } from '@/utils/siteUrl';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  // Share tests attach navigator.share/canShare and clipboard stubs directly.
  for (const key of ['share', 'canShare'] as const) {
    try {
      delete navigator[key];
    } catch {
      /* some engines define these non-configurably; nothing to clean */
    }
  }
});

/* ------------------------------------------------------------------ */
/* Pure helpers                                                        */
/* ------------------------------------------------------------------ */

describe('shareLinks', () => {
  const url = 'https://example.com/match/700001';
  const text = 'Arsenal vs Chelsea — Premier League';

  it('encodes url and text into every provider deep link', () => {
    const links = shareLinks(url, text);
    const encUrl = encodeURIComponent(url);
    const encText = encodeURIComponent(text);
    expect(links.whatsapp).toBe(`https://wa.me/?text=${encText}%20${encUrl}`);
    expect(links.x).toBe(`https://twitter.com/intent/tweet?text=${encText}&url=${encUrl}`);
    expect(links.facebook).toBe(`https://www.facebook.com/sharer/sharer.php?u=${encUrl}`);
    expect(links.telegram).toBe(`https://t.me/share/url?url=${encUrl}&text=${encText}`);
  });

  it('handles empty inputs without throwing', () => {
    const links = shareLinks('', '');
    expect(links.whatsapp).toBe('https://wa.me/?text=%20');
    expect(links.facebook).toBe('https://www.facebook.com/sharer/sharer.php?u=');
  });
});

describe('shareFileName', () => {
  it('slugifies into a .png filename', () => {
    expect(shareFileName('Arsenal vs Chelsea!')).toBe('arsenal-vs-chelsea.png');
  });

  it('defaults when the input is empty', () => {
    expect(shareFileName('')).toBe('scorehub-card.png');
    expect(shareFileName(null)).toBe('scorehub-card.png');
  });

  it('trims edge dashes and caps the slug at 60 chars', () => {
    // A truthy-but-symbol-only input slugs down to an empty stem — matches
    // the original helper exactly (the default only applies to falsy input).
    expect(shareFileName('---')).toBe('.png');
    const long = 'a'.repeat(120);
    const name = shareFileName(long);
    expect(name).toBe(`${'a'.repeat(60)}.png`);
  });
});

describe('siteHost', () => {
  it('returns the canonical hostname', () => {
    expect(new URL(SITE_URL).host).toContain(siteHost());
  });
});

/* ------------------------------------------------------------------ */
/* Canvas painting                                                     */
/* ------------------------------------------------------------------ */

function makeCtx(width = 10) {
  const filled: string[] = [];
  return {
    filled,
    ctx: {
      font: '',
      fillStyle: '',
      textAlign: '',
      globalAlpha: 1,
      createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
      fillRect: vi.fn(),
      beginPath: vi.fn(),
      arc: vi.fn(),
      fill: vi.fn(),
      measureText: vi.fn(() => ({ width })),
      fillText: vi.fn((text: string) => filled.push(String(text))),
    },
  };
}

describe('drawShareCard', () => {
  const data = { kicker: 'Premier League', title: 'Arsenal vs Chelsea', middle: '2 – 1', sub: 'Emirates Stadium', tag: 'Full time' };

  it('returns false for a missing canvas or missing context', () => {
    expect(drawShareCard(null, data)).toBe(false);
    expect(drawShareCard({} as HTMLCanvasElement, data)).toBe(false);
    expect(drawShareCard({ getContext: () => null } as unknown as HTMLCanvasElement, data)).toBe(false);
  });

  it('returns false when the browser hands back a null 2d context', () => {
    // jsdom canvases return null for getContext('2d') without the canvas
    // package — exactly the fingerprint-resistance case the guard covers.
    const canvas = document.createElement('canvas');
    expect(drawShareCard(canvas, data)).toBe(false);
  });

  it('paints every text slot plus the branding and returns true', () => {
    const { filled, ctx } = makeCtx();
    const canvas = { width: 1200, height: 630, getContext: vi.fn(() => ctx) } as unknown as HTMLCanvasElement;
    expect(drawShareCard(canvas, data)).toBe(true);
    expect(canvas.getContext).toHaveBeenCalledWith('2d');
    expect(filled).toEqual(
      expect.arrayContaining([
        'Premier League',
        'Arsenal vs Chelsea',
        '2 – 1',
        'Emirates Stadium',
        'Full time',
        'ScoreHub',
        siteHost(),
      ]),
    );
  });

  it('tolerates missing slots', () => {
    const { ctx } = makeCtx();
    const canvas = { width: 1200, height: 630, getContext: () => ctx } as unknown as HTMLCanvasElement;
    expect(() => drawShareCard(canvas, {})).not.toThrow();
    expect(drawShareCard(canvas, {})).toBe(true);
  });
});

describe('fitFont', () => {
  it('keeps the base size when the text already fits', () => {
    const { ctx } = makeCtx(100);
    expect(fitFont(ctx as unknown as CanvasRenderingContext2D, 'short', 500, 84, 800)).toBe(84);
    expect(ctx.font).toBe('800 84px Arial, Helvetica, sans-serif');
  });

  it('shrinks in 4px steps until the text fits', () => {
    // measureText reports a width proportional to the current font size
    // (width = size * 10): 84→80→…→52 all measure > 500, 48 (480) fits.
    const ctx = {
      font: '',
      measureText: vi.fn(function (this: { font: string }) {
        const size = parseInt(this.font.split(' ')[1] || '84', 10);
        return { width: size * 10 };
      }),
    } as unknown as CanvasRenderingContext2D;
    expect(fitFont(ctx, 'a very long title', 500, 84, 800)).toBe(48);
  });

  it('stops at the 20px floor even when the text never fits', () => {
    const { ctx } = makeCtx(99999);
    expect(fitFont(ctx as unknown as CanvasRenderingContext2D, 'huge', 10, 84, 800)).toBe(20);
  });
});

/* ------------------------------------------------------------------ */
/* Blob plumbing                                                       */
/* ------------------------------------------------------------------ */

describe('canvasToBlob', () => {
  it('resolves null when the canvas is missing or has no toBlob', async () => {
    await expect(canvasToBlob(null)).resolves.toBeNull();
    await expect(canvasToBlob({} as HTMLCanvasElement)).resolves.toBeNull();
  });

  it('resolves null when toBlob throws synchronously', async () => {
    const canvas = document.createElement('canvas');
    canvas.toBlob = () => {
      throw new Error('tainted canvas');
    };
    await expect(canvasToBlob(canvas)).resolves.toBeNull();
  });

  it('resolves null when toBlob never calls back (stubbed engines)', async () => {
    vi.useFakeTimers();
    try {
      const canvas = document.createElement('canvas');
      canvas.toBlob = () => {
        /* never invokes the callback */
      };
      const pending = canvasToBlob(canvas);
      await vi.advanceTimersByTimeAsync(5000);
      await expect(pending).resolves.toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('resolves the blob produced by toBlob', async () => {
    const canvas = document.createElement('canvas');
    const blob = new Blob(['x'], { type: 'image/png' });
    canvas.toBlob = (cb: BlobCallback) => cb(blob);
    await expect(canvasToBlob(canvas)).resolves.toBe(blob);
  });
});

describe('downloadBlob', () => {
  it('returns false without a blob', () => {
    expect(downloadBlob(null)).toBe(false);
  });

  it('clicks a temporary anchor for a real blob', () => {
    const created: string[] = [];
    const revoked: string[] = [];
    vi.stubGlobal('URL', {
      createObjectURL: (b: Blob) => {
        created.push('blob:mock');
        return 'blob:mock';
      },
      revokeObjectURL: (u: string) => revoked.push(u),
    });
    const click = vi.fn();
    const originalCreate = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
      const el = originalCreate(tag) as HTMLElement;
      if (tag === 'a') el.click = click;
      return el;
    });

    expect(downloadBlob(new Blob(['x']), 'test.png')).toBe(true);
    expect(created).toHaveLength(1);
    expect(click).toHaveBeenCalledTimes(1);
  });
});

describe('shareCard', () => {
  const meta = { title: 'T', text: 'body', url: 'https://example.com/m', filename: 'card.png' };

  function canvasWithBlob(): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.toBlob = (cb: BlobCallback) => cb(new Blob(['png'], { type: 'image/png' }));
    return canvas;
  }

  it('uses the native share sheet when the device can share files', async () => {
    const share = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true });
    Object.defineProperty(navigator, 'share', { value: share, configurable: true });
    await expect(shareCard(canvasWithBlob(), meta)).resolves.toBe('shared');
    expect(share).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'T', text: 'body https://example.com/m' }),
    );
  });

  it('reports a dismissed share sheet as cancelled, not a failure', async () => {
    Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true });
    Object.defineProperty(navigator, 'share', {
      value: vi.fn(async () => {
        throw Object.assign(new Error('aborted'), { name: 'AbortError' });
      }),
      configurable: true,
    });
    await expect(shareCard(canvasWithBlob(), meta)).resolves.toBe('cancelled');
  });

  it('falls back to a download when file sharing is unsupported', async () => {
    vi.stubGlobal('URL', { createObjectURL: () => 'blob:mock', revokeObjectURL: () => undefined });
    Object.defineProperty(navigator, 'canShare', { value: () => false, configurable: true });
    await expect(shareCard(canvasWithBlob(), meta)).resolves.toBe('downloaded');
  });

  it('fails cleanly when no blob can be produced', async () => {
    const canvas = document.createElement('canvas');
    // toBlob reporting failure honestly: callback fires with null.
    canvas.toBlob = (cb: BlobCallback) => cb(null);
    await expect(shareCard(canvas, meta)).resolves.toBe('failed');
  });
});
