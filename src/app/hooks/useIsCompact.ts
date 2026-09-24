import { useEffect, useState } from 'react';

/**
 * True while the viewport is phone-width (Tailwind's `sm:` cutoff at 640px),
 * kept in sync with media-query changes. The existing `useIsMobile` in
 * components/ui targets md (768) — the dashboard's density breakpoints all
 * live at sm, so this hook mirrors those exactly.
 *
 * Environments without matchMedia (SSR, plain jsdom) report desktop, which
 * means "render everything, never hide behind a disclosure" — the safe
 * default.
 */
const COMPACT_QUERY = '(max-width: 639px)';

export function useIsCompact(): boolean {
  const [compact, setCompact] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia(COMPACT_QUERY).matches
      : false
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mql = window.matchMedia(COMPACT_QUERY);
    const onChange = () => setCompact(mql.matches);
    onChange();
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, []);

  return compact;
}

/** scrollIntoView without the jsdom/old-browser crash. */
export function safeScrollIntoView(el: Element | null | undefined): void {
  if (el && typeof el.scrollIntoView === 'function') {
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}
