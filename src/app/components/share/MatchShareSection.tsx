// Match share kit — a 1200x630 canvas share card plus Web Share API (with a
// download fallback), social deep links and copy-link, wired for one match on
// the Match Centre page. The painting/blob/social-link logic lives in
// services/shareKit (pure, unit-tested); clipboard reuses predictionShare's
// copyToClipboard so the execCommand fallback exists only once.

import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Download, Facebook, Send, Share2, Twitter } from 'lucide-react';
import type { LiveMatch } from '@/app/data/sportsData';
import { copyToClipboard } from '@/app/utils/predictionShare';
import {
  drawShareCard,
  downloadBlob,
  canvasToBlob,
  shareCard,
  shareFileName,
  shareLinks,
  siteHost,
  type ShareCardData,
  type ShareCardMeta,
} from '@/app/services/shareKit';
import { SITE_URL } from '@/utils/siteUrl';

const FLASH_MS = 1800;

export interface MatchShareMeta {
  /** Native-share sheet title + social message body. */
  title: string;
  text: string;
  /** Deep link back into this match on the current origin. */
  url: string;
  filename: string;
  card: ShareCardData;
}

function kickoffLabel(iso: string | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Everything the share section needs for one match: the card's five text
 * slots, the deep link and the download filename. Exported for tests.
 */
export function buildMatchShareMeta(match: LiveMatch, options: { demo?: boolean } = {}): MatchShareMeta {
  const origin =
    typeof window !== 'undefined' && window.location?.origin ? window.location.origin : SITE_URL;
  const url = `${origin}/match/${encodeURIComponent(String(match.id))}`;
  const kickoff = kickoffLabel(match.kickoffAt);

  let middle: string;
  let tag: string;
  if (match.status === 'final') {
    middle = `${match.homeScore} – ${match.awayScore}`;
    tag = 'Full time';
  } else if (match.status === 'live') {
    middle = `${match.homeScore} – ${match.awayScore} · ${match.time}`;
    tag = 'Live';
  } else {
    middle = kickoff || match.time || 'Kickoff TBC';
    tag = kickoff || match.time || 'Fixture';
  }
  if (options.demo) tag = `${tag} · sample`;

  const sub =
    match.status === 'scheduled'
      ? match.venue || ''
      : [match.venue, kickoff].filter(Boolean).join(' · ');

  return {
    title: `${match.homeTeam} vs ${match.awayTeam} — ${match.league}`,
    text: `${match.homeTeam} vs ${match.awayTeam} — ${match.league} | ScoreHub`,
    url,
    filename: shareFileName(`${match.homeTeam} vs ${match.awayTeam}`),
    card: {
      kicker: match.league,
      title: `${match.homeTeam}  vs  ${match.awayTeam}`,
      middle,
      sub,
      tag,
    },
  };
}

const BTN_PRIMARY =
  'inline-flex min-h-11 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-semibold text-background transition-opacity hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-wait disabled:opacity-60';
const BTN_SECONDARY =
  'inline-flex min-h-11 items-center gap-2 rounded-lg border border-border bg-card px-4 text-sm font-semibold text-foreground hover:bg-surface-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';

interface MatchShareSectionProps {
  match: LiveMatch;
  /** Demo matches are shareable but labelled as sample data on the card. */
  demo?: boolean;
}

export function MatchShareSection({ match, demo }: MatchShareSectionProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);

  const meta = useMemo(() => buildMatchShareMeta(match, { demo }), [match, demo]);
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
      // 'cancelled' — the user dismissed the share sheet; stay quiet.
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
    <section aria-label="Share this match" className="mt-4 rounded-xl border border-border bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-foreground">Share this match</h2>
        <span className="text-xs text-muted-foreground">{siteHost()}</span>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">
        Generate a share card, send the match link, or copy it for chat apps.
      </p>

      <div className="mt-4 flex flex-col gap-4 xl:flex-row xl:items-start">
        <canvas
          ref={canvasRef}
          width={1200}
          height={630}
          role="img"
          aria-label={`Share card for ${match.homeTeam} vs ${match.awayTeam}`}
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

          <p aria-live="polite" className="min-h-5 text-sm font-semibold text-accent">
            {flash && (
              <span className="inline-flex items-center gap-1.5">
                <Check aria-hidden="true" className="h-4 w-4" />
                {flash}
              </span>
            )}
          </p>
        </div>
      </div>
    </section>
  );
}

export default MatchShareSection;
