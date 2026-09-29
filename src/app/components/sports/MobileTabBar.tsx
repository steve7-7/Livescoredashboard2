import React from 'react';
import { Link, useLocation } from 'react-router';
import { Activity, CalendarDays, Clapperboard, Target } from 'lucide-react';

const TABS = [
  { path: '/', label: 'Live', Icon: Activity },
  { path: '/matches', label: 'Matches', Icon: CalendarDays },
  { path: '/highlights', label: 'Highlights', Icon: Clapperboard },
  { path: '/predictions', label: 'Predictions', Icon: Target },
] as const;

/** The Live tab owns the dashboard root; the rest match their route prefix. */
function isActive(pathname: string, tabPath: string): boolean {
  if (tabPath === '/') return pathname === '/' || pathname === '/live-scores';
  return pathname === tabPath || pathname.startsWith(`${tabPath}/`);
}

/**
 * Persistent thumb-reach tab bar on phones: the app's core routes are always
 * one tap away, on every page. It sits at the very bottom (z-50); the
 * homepage's section jump bar stacks above it. Desktop keeps the header
 * navigation — this bar is `sm:hidden`.
 */
const MobileTabBar: React.FC = () => {
  const { pathname } = useLocation();
  return (
    <nav
      aria-label="Primary"
      className="fixed inset-x-0 bottom-0 z-50 border-t border-border bg-card/95 backdrop-blur [padding-bottom:env(safe-area-inset-bottom)] sm:hidden"
    >
      <div className="grid grid-cols-4">
        {TABS.map(({ path, label, Icon }) => {
          const active = isActive(pathname, path);
          return (
            <Link
              key={path}
              to={path}
              aria-current={active ? 'page' : undefined}
              className={`flex flex-col items-center gap-0.5 py-2 text-[10px] font-bold uppercase tracking-wide transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent ${
                active ? 'text-accent' : 'text-text-secondary hover:text-foreground active:bg-white/5'
              }`}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              {label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
};

export default MobileTabBar;
