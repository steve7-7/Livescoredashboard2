// Share kit for a match preview: a 1200x630 "PREVIEW" card with the verdict,
// plus Web Share, PNG download, copy-link and social deep links. Mirrors
// MatchShareSection but points at the preview URL and paints the preview's
// own kicker and verdict line. Painting and link logic live in services/shareKit.

import { useEffect, useMemo, useRef, useState } from 'react';
import { Copy, Download, Facebook, Send, Share2, Twitter } from 'lucide-react';
import { copyToClipboard } from '@/app/utils/predictionShare';
import {
  canvasToBlob,
  downloadBlob,
  drawShareCard,
  shareCard,
  shareFileName,
  shareLinks,
  siteHost,
} from '@/app/services/shareKit';
import { absoluteUrl } from '@/utils/siteUrl';

const FLASH_MS = 1800;

const BTN_PRIMARY =
  'inline-flex min-h-11 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-semibold text-background transition-opacity hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-wait disabled:opacity-60';
const BTN_SECONDARY =
  'inline-flex min-h-11 items-center gap-2 rounded-lg border border-border bg-card px-4 text-sm font-semibold text-foreground hover:bg-surface-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';

export interface PreviewShareSectionProps {
  /** Path of this preview, e.g. `/previews/eng.1/12345`, used when `window` is unavailable. */
  path: string;
  leagueName: string;
  home: { name: string; code: string };
  away: { name: string; code: string };
  /** Kickoff label painted on the card, e.g. "Sat, Oct 17, 17:30". */
  kickoffLabel: string;
  /** The verdict pick, e.g. "Arsenal to win". */
  pick: string;
  headline: string;
}

export function PreviewShareSection(props: PreviewShareSectionProps) {
  const { path, leagueName, home, away, kickoffLabel, pick, headline } = props;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);

  const meta = useMemo(() => {
    const url = typeof window !== 'undefined' && window.location ? window.location.href.split('#')[0] : absoluteUrl(path);
    const title = `${home.name} vs ${away.name} preview`;
    return {
      url,
      title,
      text: `${headline} — Says ${pick}.`,
      filename: shareFileName(`preview-${home.code}-vs-${away.code}`),
      card: {
        kicker: `${leagueName} · PREVIEW`.toUpperCase(),
        title: `${home.name} vs ${away.name}`,
        middle: kickoffLabel,
        sub: `Says: ${pick}`,
        tag: 'PREVIEW',
      },
    };
  }, [path, leagueName, home.name, home.code, away.name, away.code, kickoffLabel, pick, headline]);

  const links = useMemo(() => shareLinks(meta.url, meta.text), [meta.url, meta.text]);

  useEffect(() => {
    drawShareCard(canvasRef.current, meta.card);
  }, [meta]);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const show = (message: string) => {
    if (timer.current) clearTimeout(timer.current);
    setFlash(message);
    timer.current = setTimeout(() => setFlash(null), FLASH_MS);
  };

  const onShareCard = async () => {
    setSharing(true);
    try {
      const outcome = await shareCard(canvasRef.current, meta);
      if (outcome === 'shared') show('Share sheet opened');
      else if (outcome === 'downloaded') show('Card downloaded');
      else if (outcome === 'failed') show('Sharing unavailable — use Download');
    } finally {
      setSharing(false);
    }
  };

  const onDownload = async () => {
    const blob = await canvasToBlob(canvasRef.current);
    show(downloadBlob(blob, meta.filename) ? 'Card downloaded' : 'Download failed — try again');
  };

  const onCopy = async () => {
    show((await copyToClipboard(meta.url)) ? 'Link copied' : 'Copy failed — copy the URL manually');
  };

  return (
    <section aria-label="Share this preview" className="mt-8 rounded-xl border border-border bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-foreground">Share this preview</h2>
        <span className="text-xs text-muted-foreground">{siteHost()}</span>
      </div>

      <div className="mt-4 flex flex-col gap-4 xl:flex-row xl:items-start">
        <canvas
          ref={canvasRef}
          width={1200}
          height={630}
          role="img"
          aria-label={`Preview card for ${home.name} vs ${away.name}`}
          className="h-auto w-full max-w-xl shrink-0 rounded-lg border border-border bg-surface"
        />

        <div className="min-w-0 flex-1 space-y-3">
          <div className="flex flex-wrap gap-2">
            <button type="button" className={BTN_PRIMARY} onClick={() => void onShareCard()} disabled={sharing}>
              <Share2 aria-hidden="true" className="h-4 w-4" />
              {sharing ? 'Preparing…' : 'Share card'}
            </button>
            <button type="button" className={BTN_SECONDARY} onClick={() => void onDownload()}>
              <Download aria-hidden="true" className="h-4 w-4" />
              Download PNG
            </button>
            <button type="button" className={BTN_SECONDARY} onClick={() => void onCopy()}>
              <Copy aria-hidden="true" className="h-4 w-4" />
              Copy link
            </button>
          </div>

          <div className="flex flex-wrap gap-2">
            <a href={links.whatsapp} target="_blank" rel="noopener noreferrer" className={BTN_SECONDARY}>
              WhatsApp
            </a>
            <a href={links.x} target="_blank" rel="noopener noreferrer" className={BTN_SECONDARY}>
              <Twitter aria-hidden="true" className="h-4 w-4" />X
            </a>
            <a href={links.telegram} target="_blank" rel="noopener noreferrer" className={BTN_SECONDARY}>
              <Send aria-hidden="true" className="h-4 w-4" />
              Telegram
            </a>
            <a href={links.facebook} target="_blank" rel="noopener noreferrer" className={BTN_SECONDARY}>
              <Facebook aria-hidden="true" className="h-4 w-4" />
              Facebook
            </a>
          </div>

          <p role="status" aria-live="polite" className="min-h-5 text-sm text-muted-foreground">
            {flash ?? ''}
          </p>
        </div>
      </div>
    </section>
  );
}

export default PreviewShareSection;
