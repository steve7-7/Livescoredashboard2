// Share kit — canvas share cards (1200x630 PNG), Web Share API with a
// download fallback, social deep links and copy-link plumbing.
//
// Pure helpers (shareLinks, shareFileName) are top-level and side-effect free
// for testability. The canvas/blob helpers only touch the DOM when called from
// a wired share section. copy-link itself reuses predictionShare's
// copyToClipboard so the async-clipboard + execCommand fallback exists once.

import { SITE_URL } from '../../utils/siteUrl';

/** Social deep-link share targets for a URL + message. */
export interface ShareLinkSet {
  whatsapp: string;
  x: string;
  facebook: string;
  telegram: string;
}

export function shareLinks(url: string, text: string): ShareLinkSet {
  const u = encodeURIComponent(url);
  const t = encodeURIComponent(text);
  return {
    whatsapp: `https://wa.me/?text=${t}%20${u}`,
    x: `https://twitter.com/intent/tweet?text=${t}&url=${u}`,
    facebook: `https://www.facebook.com/sharer/sharer.php?u=${u}`,
    telegram: `https://t.me/share/url?url=${u}&text=${t}`,
  };
}

/** Download-safe filename: slugified, capped at 60 chars, always .png. */
export function shareFileName(s: string | null | undefined): string {
  return (
    String(s || 'scorehub-card')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) + '.png'
  );
}

/** The five text slots painted on the share card. */
export interface ShareCardData {
  /** Small top line — usually the competition name. */
  kicker?: string;
  /** Main line — e.g. "Arsenal vs Chelsea". */
  title?: string;
  /** Centre line — scoreline or kickoff. */
  middle?: string;
  /** Line under the middle — venue/date context. */
  sub?: string;
  /** Bottom-right tag — status label, date, etc. */
  tag?: string;
}

/** Outcome of a share attempt. */
export type ShareOutcome = 'shared' | 'cancelled' | 'downloaded' | 'failed';

export interface ShareCardMeta {
  title: string;
  text: string;
  url: string;
  filename?: string;
}

/** Canonical hostname painted on the card footer. */
export function siteHost(): string {
  try {
    return new URL(SITE_URL).hostname;
  } catch {
    return 'ScoreHub';
  }
}

/**
 * Shrink a font until `text` fits `maxWidth`. Mutates ctx.font and returns
 * the final size so callers can position baselines consistently.
 */
export function fitFont(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  base: number,
  weight: number,
): number {
  let size = base;
  const fam = 'Arial, Helvetica, sans-serif';
  ctx.font = `${weight || 800} ${size}px ${fam}`;
  while (size > 20 && ctx.measureText(text).width > maxWidth) {
    size -= 4;
    ctx.font = `${weight || 800} ${size}px ${fam}`;
  }
  return size;
}

/**
 * Paint the 1200x630 share card. Returns false instead of throwing when a 2d
 * context is unavailable — getContext returns null when the canvas is blocked
 * (privacy/fingerprint-resistance settings), zero-sized, or already bound to
 * another context type. The card is decoration: bail out quietly instead of
 * taking the host page down with it.
 */
export function drawShareCard(
  canvas: HTMLCanvasElement | null | undefined,
  data: ShareCardData,
): boolean {
  if (!canvas || typeof canvas.getContext !== 'function') return false;
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;

  const W = canvas.width;
  const H = canvas.height;

  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#0b1526');
  bg.addColorStop(0.6, '#0e2233');
  bg.addColorStop(1, '#123047');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = '#00f2fe';
  ctx.fillRect(0, 0, W, 10);

  // Decorative corner glows.
  ctx.globalAlpha = 0.08;
  ctx.fillStyle = '#4facfe';
  ctx.beginPath();
  ctx.arc(W - 120, H - 60, 260, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(120, 120, 150, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;

  ctx.textAlign = 'center';
  ctx.fillStyle = '#00f2fe';
  fitFont(ctx, data.kicker || '', W - 160, 34, 700);
  ctx.fillText(data.kicker || '', W / 2, 110);

  ctx.fillStyle = '#ffffff';
  fitFont(ctx, data.title || '', W - 120, 84, 800);
  ctx.fillText(data.title || '', W / 2, 260);

  ctx.fillStyle = '#4facfe';
  fitFont(ctx, data.middle || '', W - 160, 64, 800);
  ctx.fillText(data.middle || '', W / 2, 360);

  ctx.fillStyle = '#cbd5e1';
  fitFont(ctx, data.sub || '', W - 160, 40, 600);
  ctx.fillText(data.sub || '', W / 2, 450);

  ctx.fillStyle = '#64748b';
  ctx.font = '600 30px Arial, Helvetica, sans-serif';
  ctx.fillText(siteHost(), W / 2, 540);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#00f2fe';
  ctx.font = '800 30px Arial, Helvetica, sans-serif';
  ctx.fillText('ScoreHub', 60, 585);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#64748b';
  ctx.font = '600 26px Arial, Helvetica, sans-serif';
  ctx.fillText(data.tag || '', W - 60, 585);

  ctx.textAlign = 'left';
  return true;
}

/** How long to wait for toBlob before declaring the export failed. A
 *  misbehaving/stubbed toBlob (privacy extensions, tainted canvases in some
 *  engines) can hang without ever invoking the callback — the share buttons
 *  must degrade to "failed" instead of spinning forever. */
const BLOB_TIMEOUT_MS = 5000;

/** PNG blob for a canvas; null when the browser cannot export it. */
export function canvasToBlob(canvas: HTMLCanvasElement | null | undefined): Promise<Blob | null> {
  return new Promise((resolve) => {
    if (!canvas || typeof canvas.toBlob !== 'function') {
      resolve(null);
      return;
    }
    let settled = false;
    const done = (b: Blob | null) => {
      if (!settled) {
        settled = true;
        resolve(b);
      }
    };
    const timer = setTimeout(() => done(null), BLOB_TIMEOUT_MS);
    // Never hold the event loop open just for this guard.
    if (timer && typeof timer === 'object' && typeof (timer as { unref?: () => void }).unref === 'function') {
      (timer as { unref: () => void }).unref();
    }
    try {
      canvas.toBlob((b) => {
        clearTimeout(timer);
        done(b);
      }, 'image/png');
    } catch {
      clearTimeout(timer);
      done(null);
    }
  });
}

/** Trigger a browser download for a blob. Returns false with no blob. */
export function downloadBlob(blob: Blob | null, filename?: string): boolean {
  if (!blob || typeof document === 'undefined') return false;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename || 'scorehub-card.png';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 1000);
  return true;
}

/**
 * Share the card image: native share sheet when the device supports sharing
 * files, otherwise fall back to a direct download. A dismissed share sheet is
 * reported as 'cancelled', not a failure.
 */
export async function shareCard(
  canvas: HTMLCanvasElement | null | undefined,
  meta: ShareCardMeta,
): Promise<ShareOutcome> {
  const blob = await canvasToBlob(canvas);
  const file =
    blob && typeof File !== 'undefined'
      ? new File([blob], meta.filename || 'scorehub-card.png', { type: 'image/png' })
      : null;
  if (file && typeof navigator !== 'undefined' && navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ title: meta.title, text: `${meta.text} ${meta.url}`, files: [file] });
      return 'shared';
    } catch (e) {
      if (e && (e as Error).name === 'AbortError') return 'cancelled';
    }
  }
  return downloadBlob(blob, meta.filename) ? 'downloaded' : 'failed';
}
