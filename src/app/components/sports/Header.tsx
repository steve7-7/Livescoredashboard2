import React, { useState } from 'react';
import { Link, useLocation } from 'react-router';
import { Search, Menu, X, User, LogOut, ChevronDown, Crown, Settings, CreditCard, LayoutGrid, LayoutDashboard, type LucideIcon } from 'lucide-react';
import { Sport } from '@/app/data/sportsData';
import { navSportIcon } from '@/app/data/sportCategoryIcons';
import { useAuth } from '@/app/context/AuthContext';
import { useSportFilter } from '@/app/hooks/useSportFilter';
import AuthModal from './AuthModal';
import NotificationsPanel from './NotificationsPanel';

/**
 * The header's sport tabs.
 *
 * Every sport carries an emoji — the same glyph vocabulary as the broadcasts
 * filter, by way of `navSportIcon`. Only `all` keeps an icon component: it is
 * navigation rather than a competition, and a sport glyph would misrepresent
 * "everything". That is why `icon` is optional here.
 */
const sports: { key: Sport; label: string; href: string; exactPathOnly?: boolean; icon?: LucideIcon }[] = [
  { key: 'all', label: 'All Sports', href: '/', icon: LayoutGrid },
  // One football tab: the general football page covers every competition,
  // and the Premier League (plus other leagues) is one click away from it.
  // It previously read "Soccer" next to a duplicate "Football" tab that set
  // the NFL-style sport filter — that confusion is why only this tab remains.
  { key: 'soccer', label: 'Football', href: '/football-live-scores' },
  { key: 'football', label: 'NFL', href: '/nfl-scores', exactPathOnly: true },
  { key: 'basketball', label: 'Basketball', href: '/nba-scores' },
  { key: 'baseball', label: 'Baseball', href: '/mlb-scores' },
  { key: 'tennis', label: 'Tennis', href: '/tennis-scores' },
  { key: 'hockey', label: 'Hockey', href: '/nhl-scores' },
  { key: 'golf', label: 'Golf', href: '/golf-scores' },
  { key: 'mma', label: 'MMA', href: '/mma-scores' },
  { key: 'motorsport', label: 'F1', href: '/f1-scores' },
];

/**
 * The two sport centres (`src/nba-nfl`), rendered after the sport tabs.
 *
 * They are not sports, so they are not in the list above: every entry there
 * carries a `Sport` key, feeds the dashboard's sport filter and wears that
 * sport's emoji. These are hubs *over* a sport — a competition directory, a
 * filter bar and a panel set — so they take a navigation glyph (like "All
 * Sports") rather than a competition emoji, and they never take part in the
 * dashboard's `activeSport` rule: on `/` with Basketball selected, only the
 * Basketball tab is the current page, not the centre behind it.
 */
const hubs: { label: string; href: string }[] = [
  { label: 'Basketball Center', href: '/basketball-center' },
  { label: 'NFL Center', href: '/nfl-center' },
];

const Header: React.FC = () => {
  const location = useLocation();
  const { user, signOut } = useAuth();
  const { sport: activeSport, searchQuery, setSport: onSportChange, setSearchQuery: onSearchChange } = useSportFilter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);

  const displayName = user?.name || user?.user_metadata?.display_name || user?.email?.split('@')[0] || 'User';
  const initials = displayName.slice(0, 2).toUpperCase();
  const isPremium = user?.plan === 'premium';
  const expiresLabel = isPremium && user?.plan_expires_at
    ? `Premium until ${new Date(user.plan_expires_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
    : null;

  const handleSignOut = async () => {
    setUserMenuOpen(false);
    await signOut();
  };

  return (
    <>
      <header className="sticky top-0 z-50 bg-background/95 backdrop-blur-xl border-b border-white/5">
        {/* Top bar */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="flex items-center justify-between h-16">
            {/* Logo */}
            <Link
              to="/"
              onClick={() => setMobileMenuOpen(false)}
              className="group flex min-w-0 items-center gap-2 sm:gap-3 text-left"
              aria-label="Go to dashboard"
            >
              <div className="relative hidden min-[400px]:block">
                <img
                  src="/icon-192.png"
                  alt=""
                  width={40}
                  height={40}
                  className="h-10 w-10 rounded-xl shadow-md ring-1 ring-white/10 transition-transform group-hover:scale-105"
                />
                <div className="absolute -top-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-background bg-accent-success animate-pulse" />
              </div>
              <div>
                <span className="font-display text-xl font-semibold uppercase tracking-wide text-foreground">
                  Score<span className="text-accent">Hub</span>
                </span>
                <p className="-mt-0.5 text-[10px] uppercase tracking-widest text-text-tertiary">Live Sports</p>
              </div>
            </Link>

            {/* Desktop Search */}
            <div className="hidden md:flex items-center flex-1 max-w-md mx-8">
              <div className="relative w-full">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white" />
                <input
                  type="text"
                  aria-label="Search teams, matches, leagues"
                  placeholder="Search teams, matches, leagues..."
                  value={searchQuery}
                  onChange={(e) => onSearchChange(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 bg-white/5 border border-white/10 rounded-xl text-sm text-white placeholder-white/80 focus:outline-none focus:border-accent/50 focus:bg-white/10 transition-all"
                />
              </div>
            </div>

            {/* Right actions */}
            <div className="flex shrink-0 items-center gap-1 sm:gap-2">
              <button
                onClick={() => setSearchOpen(!searchOpen)}
                aria-label={searchOpen ? "Close search" : "Open search"}
                aria-expanded={searchOpen}
                aria-controls="mobile-search"
                className="md:hidden min-h-11 min-w-11 p-2.5 rounded-xl bg-white/5 text-white hover:text-white hover:bg-white/10 transition-all"
              >
                <Search className="w-5 h-5" />
              </button>

              <NotificationsPanel />

              {user ? (
                <div className="relative">
                  <button
                    onClick={() => setUserMenuOpen(!userMenuOpen)}
                    aria-label="Account menu"
                    aria-expanded={userMenuOpen}
                    className={`flex min-h-11 min-w-11 items-center justify-center gap-2 px-2 py-1.5 rounded-xl hover:bg-white/10 border transition-all ${isPremium ? 'bg-amber-500/10 border-amber-500/30' : 'bg-white/5 border-white/10'}`}
                  >
                    <div className={`flex h-7 w-7 items-center justify-center rounded-lg text-xs font-bold ${isPremium ? 'bg-gradient-to-br from-amber-400 to-orange-500 text-white' : 'bg-accent text-background'}`}>
                      {isPremium ? <Crown className="w-3.5 h-3.5" /> : initials}
                    </div>
                    <span className="hidden sm:block text-sm text-white max-w-[100px] truncate">{displayName}</span>
                    <ChevronDown className={`hidden sm:block w-3.5 h-3.5 text-white transition-transform ${userMenuOpen ? 'rotate-180' : ''}`} />
                  </button>

                  {userMenuOpen && (
                    <>
                      <div className="fixed inset-0 z-10" onClick={() => setUserMenuOpen(false)} />
                      <div className="absolute right-0 top-full mt-2 w-56 bg-surface border border-white/10 rounded-xl shadow-2xl overflow-hidden z-20">
                        <div className="px-4 py-3 border-b border-white/5">
                          <p className="text-sm font-medium text-white truncate">{displayName}</p>
                          <p className="text-xs text-white truncate">{user.email}</p>
                          {isPremium ? (
                            <span className="inline-flex items-center gap-1 mt-1.5 px-2 py-0.5 bg-amber-500/15 border border-amber-500/30 rounded-full text-[10px] font-semibold text-amber-400">
                              <Crown className="w-3 h-3" /> Premium Active
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 mt-1.5 px-2 py-0.5 bg-white/5 border border-white/10 rounded-full text-[10px] text-white">
                              Free Plan
                            </span>
                          )}
                          {expiresLabel && (
                            <p className="text-[10px] text-amber-400/70 mt-0.5">{expiresLabel}</p>
                          )}
                        </div>
                        <div className="p-1">
                          <Link
                            to="/settings"
                            onClick={() => setUserMenuOpen(false)}
                            className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm text-white hover:text-white hover:bg-white/10 transition-all"
                          >
                            <Settings className="w-4 h-4" />
                            Settings
                          </Link>
                          <Link
                            to="/subscription"
                            onClick={() => setUserMenuOpen(false)}
                            className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm text-white hover:text-white hover:bg-white/10 transition-all"
                          >
                            <CreditCard className="w-4 h-4" />
                            My Premium Pass
                          </Link>
                          <button
                            onClick={handleSignOut}
                            className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm text-red-400 hover:text-red-300 hover:bg-red-500/10 transition-all"
                          >
                            <LogOut className="w-4 h-4" />
                            Sign Out
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              ) : (
                <button
                  onClick={() => setAuthOpen(true)}
                  aria-label="Sign in"
                  className="flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-xl bg-accent px-3 py-2 text-sm font-semibold text-background transition-all hover:opacity-90 active:scale-[0.97]"
                >
                  <User className="w-4 h-4" />
                  <span className="hidden sm:inline">Sign In</span>
                </button>
              )}

              <button
                onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                aria-label={mobileMenuOpen ? "Close sports menu" : "Open sports menu"}
                aria-expanded={mobileMenuOpen}
                aria-controls="sports-menu"
                className="lg:hidden min-h-11 min-w-11 p-2.5 rounded-xl bg-white/5 text-white hover:text-white hover:bg-white/10 transition-all"
              >
                {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
              </button>
            </div>
          </div>
        </div>

        {/* Mobile search */}
        {searchOpen && (
          <div id="mobile-search" className="md:hidden px-4 pb-3">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white" />
              <input
                type="text"
                aria-label="Search teams, matches, leagues"
                placeholder="Search teams, matches, leagues..."
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                autoFocus
                className="w-full pl-10 pr-4 py-2.5 bg-white/5 border border-white/10 rounded-xl text-sm text-white placeholder-white/80 focus:outline-none focus:border-accent/50 transition-all"
              />
            </div>
          </div>
        )}

        {/* Sport tabs */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div id="sports-menu" className={`${mobileMenuOpen ? 'flex flex-col gap-1 py-2' : 'hidden lg:flex'} max-h-[calc(100dvh-9rem)] overflow-y-auto overscroll-contain lg:max-h-none lg:flex-row lg:items-center lg:gap-1 lg:overflow-x-auto lg:overflow-y-visible lg:overscroll-x-contain items-start gap-0`}>
            {sports.map((sport) => {
              const isActive = location.pathname === sport.href || (!sport.exactPathOnly && location.pathname === '/' && activeSport === sport.key);
              // Sports carry an emoji; "All Sports" keeps its grid icon, since
              // it is navigation rather than a competition.
              const emoji = navSportIcon(sport.key);

              return (
                <Link
                  key={sport.href}
                  to={sport.href}
                  onClick={() => {
                    if (sport.key === 'all') onSportChange('all');
                    setMobileMenuOpen(false);
                  }}
                  aria-current={isActive ? 'page' : undefined}
                  className={`group flex min-h-11 shrink-0 items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg transition-all whitespace-nowrap w-full lg:w-auto text-left ${
                    isActive
                      ? 'text-accent bg-accent/10'
                      : 'text-white hover:text-white hover:bg-white/5'
                  }`}
                >
                  {emoji ? (
                    // Decoration, like the icon it replaces: the link's name is
                    // its label. Fixed width so the labels stay in a column on
                    // the mobile menu, where this sits in a vertical list.
                    <span
                      aria-hidden="true"
                      className={`inline-flex w-4 shrink-0 items-center justify-center text-base leading-none transition-opacity duration-200 ${
                        isActive ? 'opacity-100' : 'opacity-70 group-hover:opacity-100'
                      }`}
                    >
                      {emoji}
                    </span>
                  ) : (
                    <sport.icon
                      className={`h-4 w-4 shrink-0 transition-[opacity,filter] duration-200 ${
                        isActive
                          ? 'opacity-100 [filter:drop-shadow(0_0_6px_color-mix(in_srgb,var(--color-accent)_55%,transparent))]'
                          : 'opacity-55 group-hover:opacity-90'
                      }`}
                      aria-hidden="true"
                    />
                  )}
                  {sport.label}
                </Link>
              );
            })}

            {/* Desk-only rule: the centres are a different kind of
                destination from the sports, and the divider is what says so.
                On the phone menu a line would sit between two lists that are
                already stacked, so it is hidden there. */}
            <span
              aria-hidden="true"
              className="mx-1 hidden h-6 w-px shrink-0 self-center bg-white/10 lg:block"
            />
            {hubs.map((hub) => {
              const isActive = location.pathname === hub.href;
              return (
                <Link
                  key={hub.href}
                  to={hub.href}
                  onClick={() => setMobileMenuOpen(false)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`group flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg px-4 py-2.5 text-left text-sm font-medium transition-all w-full lg:w-auto ${
                    isActive
                      ? 'text-accent bg-accent/10'
                      : 'text-white hover:text-white hover:bg-white/5'
                  }`}
                >
                  <LayoutDashboard
                    className={`h-4 w-4 shrink-0 transition-[opacity,filter] duration-200 ${
                      isActive
                        ? 'opacity-100 [filter:drop-shadow(0_0_6px_color-mix(in_srgb,var(--color-accent)_55%,transparent))]'
                        : 'opacity-55 group-hover:opacity-90'
                    }`}
                    aria-hidden="true"
                  />
                  {hub.label}
                </Link>
              );
            })}
          </div>
        </div>
      </header>

      <AuthModal open={authOpen} onClose={() => setAuthOpen(false)} />
    </>
  );
};

export default Header;
