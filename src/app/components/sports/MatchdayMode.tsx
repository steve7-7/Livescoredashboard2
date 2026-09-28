import { lazy, Suspense, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Expand, X } from 'lucide-react';
import type { LiveMatch } from '@/app/data/sportsData';
import type { MatchPin } from '@/app/hooks/usePinnedMatches';
import { ErrorBoundary } from '@/app/components/ErrorBoundary';

const MatchdayBoard = lazy(() => import('./MatchdayBoard'));
export interface MatchdayModeProps {
  matches: LiveMatch[];
  filteredMatches: LiveMatch[];
  pins: MatchPin[];
  source?: string;
  lastChecked?: number | null;
  loading?: boolean;
  error?: string | null;
  onOpenMatch: (match: LiveMatch) => void;
}


/** Keep the launcher, accessible title and exit available before the optional chunk loads. */
export function MatchdayMode(props: MatchdayModeProps) {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<'filtered' | 'pinned'>('filtered');
  const buttonClass = 'min-h-11 rounded-lg border border-border px-4 text-sm font-semibold text-foreground hover:bg-white/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-40';
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <button type="button" title="Fill the app window with scores" className={`${buttonClass} inline-flex items-center gap-2 text-xs`}>
          <Expand aria-hidden="true" className="h-4 w-4" />Matchday mode
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[80] bg-background" />
        <Dialog.Content className="fixed inset-0 z-[81] flex h-dvh min-h-0 flex-col bg-background text-foreground focus:outline-none">
          <header className="shrink-0 border-b border-border px-4 py-3 sm:px-6">
            <div className="flex items-center justify-between gap-3">
              <Dialog.Title className="text-xl font-bold sm:text-2xl">Matchday board</Dialog.Title>
              <Dialog.Close asChild><button type="button" className={`${buttonClass} inline-flex shrink-0 items-center gap-2`}><X aria-hidden="true" className="h-4 w-4" />Exit matchday</button></Dialog.Close>
            </div>
            <Dialog.Description className="mt-1 text-xs text-text-secondary">Big scores, less clutter. Updates use the same dashboard feed. Escape returns to your dashboard.</Dialog.Description>
          </header>
          <ErrorBoundary compact label="Matchday board">
            <Suspense fallback={<p role="status" className="p-6 text-sm text-text-secondary">Loading Matchday board…</p>}>
              <MatchdayBoard {...props} view={view} setView={setView}
                onOpenMatch={(match) => { setOpen(false); props.onOpenMatch(match); }} />
            </Suspense>
          </ErrorBoundary>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
