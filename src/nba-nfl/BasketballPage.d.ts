// Type surface for the JSX page next to this file.
//
// The pages arrived as plain JSX; the app is TypeScript, and `allowJs` stays
// off so the compiler does not start checking every .jsx in `src`. This
// declaration is the contract the router sees: a component that takes an
// optional set of already-resolved collections and renders itself.
import type { ComponentType } from 'react';

export interface SportCenterPageProps {
  source?: string;
  onSelectDay?: (day: string) => void;
  regions?: string[];
  conferences?: string[];
  games?: unknown[];
  competitions?: unknown[];
  countries?: string[];
  standings?: unknown[];
  leaders?: unknown[];
  stats?: unknown[];
  lastUpdated?: string;
}

declare const BasketballPage: ComponentType<Partial<SportCenterPageProps>>;
export default BasketballPage;
