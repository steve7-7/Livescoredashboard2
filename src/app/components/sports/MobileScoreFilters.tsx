import type { ReactNode } from 'react';
import { Filter } from 'lucide-react';
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '@/app/components/ui/sheet';

interface Props {
  children: ReactNode;
  activeCount: number;
  matchCount: number;
  onClear: () => void;
}

/** One set of controlled filters, moved into a phone-sized sheet rather than duplicated. */
export function MobileScoreFilters({ children, activeCount, matchCount, onClear }: Props) {
  return (
    <Sheet>
      <SheetTrigger asChild>
        <button type="button" aria-label={`Filters, ${activeCount} active`} className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg border border-accent/30 bg-accent/10 px-3 text-xs font-semibold text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
          <Filter aria-hidden="true" className="h-4 w-4" />Filters
          {activeCount > 0 && <span aria-hidden="true" className="rounded-full bg-accent/15 px-1.5 py-0.5 tabular-nums">{activeCount}</span>}
        </button>
      </SheetTrigger>
      <SheetContent side="bottom" className="max-h-[85dvh] gap-0 overflow-hidden rounded-t-2xl border-border motion-reduce:animate-none motion-reduce:transition-none [&>button]:grid [&>button]:h-11 [&>button]:w-11 [&>button]:place-items-center">
        <SheetHeader className="shrink-0 pr-16">
          <SheetTitle>Score filters</SheetTitle>
          <SheetDescription>Filter by status, favorites, country and league. Changes apply immediately.</SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4">{children}</div>
        <div className="flex shrink-0 items-center justify-between gap-3 border-t border-border p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <button type="button" disabled={activeCount === 0} onClick={onClear} className="min-h-11 rounded-lg px-3 text-sm font-semibold text-text-secondary underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-40">Reset filters</button>
          <SheetClose asChild>
            <button type="button" className="min-h-11 rounded-lg bg-accent px-4 text-sm font-bold text-background focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">Show {matchCount} {matchCount === 1 ? 'match' : 'matches'}</button>
          </SheetClose>
        </div>
      </SheetContent>
    </Sheet>
  );
}
