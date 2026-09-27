import { useEffect, useState } from 'react';

/** Below Tailwind's `sm` breakpoint (640px) — the phone layout. */
const PHONE_QUERY = '(max-width: 639px)';

/**
 * True while the viewport is phone-sized. Used where the board changes shape
 * (row caps, show-all controls) rather than only CSS, so DOM size stays small
 * on phones. Falls back to desktop when `matchMedia` is unavailable (jsdom,
 * old browsers) — the safe direction: nothing hidden, nothing to tap past.
 */
export function useIsPhone(): boolean {
  const [isPhone, setIsPhone] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia(PHONE_QUERY).matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mql = window.matchMedia(PHONE_QUERY);
    const onChange = (event: MediaQueryListEvent) => setIsPhone(event.matches);
    setIsPhone(mql.matches);
    if (typeof mql.addEventListener === 'function') {
      mql.addEventListener('change', onChange);
      return () => mql.removeEventListener('change', onChange);
    }
    // Safari < 14 only ships the deprecated listener API.
    const legacy = mql as unknown as {
      addListener?: (listener: (event: MediaQueryListEvent) => void) => void;
      removeListener?: (listener: (event: MediaQueryListEvent) => void) => void;
    };
    if (typeof legacy.addListener === 'function') {
      legacy.addListener(onChange);
      return () => legacy.removeListener?.(onChange);
    }
    return undefined;
  }, []);

  return isPhone;
}

export default useIsPhone;
