import { useEffect, useState } from 'react';
import { Activity } from 'lucide-react';
import type { LiveMatch } from '@/app/data/sportsData';
import { useScoreActivity } from '@/app/hooks/useScoreActivity';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '@/app/components/ui/sheet';

interface Props {
  matches: LiveMatch[];
  source?: string;
  scope: string;
  paused?: boolean;
}

export function ScoreActivityPanel({ matches, source, scope, paused }: Props) {
  const { entries, recording, clear } = useScoreActivity(matches, source, scope, paused);
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState(0);
  const newest = entries[0]?.id ?? 0;
  useEffect(() => { if (open) setSeen(newest); }, [open, newest]);
  const unread = open ? 0 : entries.filter((entry) => entry.id > seen).length;

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <button type="button" className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border bg-surface px-3 text-xs font-semibold text-foreground hover:bg-white/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
          <Activity aria-hidden="true" className="h-4 w-4 text-accent" />
          What changed?
          {unread > 0 && <span aria-label={`${unread} unread ${unread === 1 ? 'update' : 'updates'}`} className="rounded-full bg-accent/15 px-2 py-1 tabular-nums text-accent">{unread}</span>}
        </button>
      </SheetTrigger>
      <SheetContent className="w-full border-border motion-reduce:animate-none motion-reduce:transition-none sm:max-w-md [&>button]:grid [&>button]:h-11 [&>button]:w-11 [&>button]:place-items-center">
        <SheetHeader className="pr-16">
          <SheetTitle>What changed?</SheetTitle>
          <SheetDescription>Changes observed while this page is open, across the current feed—not just your filtered list. Times show when we noticed an update, not when it happened on the pitch.</SheetDescription>
        </SheetHeader>
        <div className="flex items-center justify-between gap-3 border-y border-border px-4 py-2">
          <p role="status" className={`text-xs ${recording ? 'text-text-secondary' : 'text-amber-300'}`}>
            {recording ? 'Tracking this feed · latest 50 updates' : 'Tracking paused · waiting for a live score feed'}
          </p>
          <button type="button" disabled={!entries.length} onClick={clear}
            className="min-h-11 shrink-0 rounded-lg px-3 text-xs text-text-secondary hover:bg-white/5 disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">Clear activity</button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-6">
          {!entries.length ? (
            <div className="rounded-xl border border-dashed border-border p-6 text-center">
              <Activity aria-hidden="true" className="mx-auto mb-3 h-6 w-6 text-text-tertiary" />
              <p className="text-sm font-semibold text-foreground">No changes recorded yet</p>
              <p className="mt-2 text-xs text-text-secondary">The first load establishes a baseline. New score and status changes appear here automatically. Demo, cached, date-view and stream-listing data do not create events.</p>
            </div>
          ) : (
            <ol aria-label="Recent score activity" className="space-y-3">
              {entries.map((entry) => (
                <li key={entry.id} className="rounded-xl border border-border bg-surface p-3">
                  <div className="mb-2 flex items-center justify-between gap-3 text-[11px] text-text-secondary">
                    <span className="min-w-0 truncate">{entry.league}</span>
                    <time className="shrink-0 tabular-nums" dateTime={new Date(entry.observedAt).toISOString()} title={new Date(entry.observedAt).toLocaleString()}>
                      {new Date(entry.observedAt).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                    </time>
                  </div>
                  <p className="break-words text-sm font-semibold text-foreground">{entry.homeTeam} vs {entry.awayTeam}</p>
                  <p className="mt-1 text-sm font-semibold tabular-nums text-accent">{entry.message}</p>
                </li>
              ))}
            </ol>
          )}
          <p className="mt-4 text-[11px] text-text-tertiary">A score change may include a correction. Switching feed or sport resets this log. Nothing is stored after leaving or reloading the page.</p>
        </div>
      </SheetContent>
    </Sheet>
  );
}
