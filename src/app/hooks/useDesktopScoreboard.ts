import { useEffect, useState } from 'react';

/** Match the dashboard's three-column (xl) breakpoint. */
export function useDesktopScoreboard() {
  const [desktop, setDesktop] = useState(() =>
    typeof window.matchMedia === 'function' && window.matchMedia('(min-width: 1280px)').matches,
  );
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia('(min-width: 1280px)');
    const update = () => setDesktop(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return desktop;
}
