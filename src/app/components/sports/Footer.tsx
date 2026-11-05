import React, { useState } from 'react';
import { useNavigate } from 'react-router';
import { TrendingUp, Send, CheckCircle, Twitter, Youtube, Instagram, Facebook } from 'lucide-react';

const Footer: React.FC = () => {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [subscribed, setSubscribed] = useState(false);
  const [emailError, setEmailError] = useState('');

  const [subscribing, setSubscribing] = useState(false);

  const handleSubscribe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email) {
      setEmailError('Please enter your email');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setEmailError('Please enter a valid email');
      return;
    }
    setEmailError('');
    setSubscribing(true);
    try {
      // POST to the subscribe-newsletter edge function (service-role upsert)
      const { projectId, publicAnonKey } = await import('/utils/supabase/info');
      const response = await fetch(
        `https://${projectId}.supabase.co/functions/v1/subscribe-newsletter`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${publicAnonKey}`,
          },
          body: JSON.stringify({ email }),
        }
      );
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(body?.error || `Request failed (${response.status})`);
      }
      setSubscribed(true);
      setEmail('');
      setTimeout(() => setSubscribed(false), 5000);
    } catch (error) {
      setEmailError(error instanceof Error ? error.message : 'Subscription failed. Please try again.');
    } finally {
      setSubscribing(false);
    }
  };

  const links = {
    sports: ['Football', 'Basketball', 'Soccer', 'Baseball', 'Tennis', 'Hockey', 'Golf', 'MMA', 'F1'],
    leagues: ['NFL', 'NBA', 'Premier League', 'MLB', 'La Liga', 'Serie A', 'Bundesliga', 'ATP Tour'],
    company: [
      { label: 'About Us', href: '/about' },
      { label: 'Careers', href: '/careers' },
      { label: 'Press', href: '/press' },
      { label: 'Contact', href: '/contact' },
      { label: 'Advertise', href: '/advertise' },
      { label: 'Partners', href: '/partners' },
    ],
    support: [
      { label: 'Help Center', href: '/help' },
      { label: 'Terms of Service', href: '/terms' },
      { label: 'Privacy Policy', href: '/privacy' },
      { label: 'Cookie Policy', href: '/cookies' },
      { label: 'Accessibility', href: '/accessibility' },
    ],
  };

  /**
   * The two sport centres imported from `src/nba-nfl`.
   *
   * They get their own line rather than joining `links.sports` below: that
   * list is one entry per scoreboard (`sportRoutes`), and these are hubs that
   * sit *above* a scoreboard — a competition directory, a filter bar and a
   * panel set per sport. Mixing the two would put "Basketball Center" next to
   * "Basketball" with no way to tell which is which.
   *
   * Both destinations are mounted `noindex` (see `seoMeta.ts`): they publish
   * demonstration scorelines. That makes this footer link a convenience, not
   * an SEO surface — nothing here claims crawlable coverage.
   */
  const hubRoutes: { label: string; href: string }[] = [
    { label: 'Basketball Center', href: '/basketball-center' },
    { label: 'NFL Center', href: '/nfl-center' },
  ];

  const sportRoutes: Record<string, string> = {
    Football: '/football-live-scores',
    Basketball: '/nba-scores',
    Soccer: '/premier-league-live-scores',
    Baseball: '/mlb-scores',
    Tennis: '/tennis-scores',
    Hockey: '/nhl-scores',
    Golf: '/golf-scores',
    MMA: '/mma-scores',
    F1: '/f1-scores',
  };

  const leagueRoutes: Record<string, string> = {
    NFL: '/nfl-scores',
    NBA: '/nba-scores',
    WNBA: '/wnba-scores',
    'College Basketball': '/college-basketball-scores',
    'Premier League': '/premier-league-live-scores',
    MLB: '/mlb-scores',
    'La Liga': '/football-live-scores',
    'Serie A': '/football-live-scores',
    Bundesliga: '/football-live-scores',
    'ATP Tour': '/tennis-scores',
  };

  // Only render social icons that are actually configured. The previous
  // defaults pointed at the bare platform homepages (https://twitter.com and
  // friends) — they looked like profile links but led nowhere useful.
  const socialLinks = [
    { Icon: Twitter, label: 'Twitter / X', url: import.meta.env.VITE_SOCIAL_TWITTER_URL },
    { Icon: Youtube, label: 'YouTube', url: import.meta.env.VITE_SOCIAL_YOUTUBE_URL },
    { Icon: Instagram, label: 'Instagram', url: import.meta.env.VITE_SOCIAL_INSTAGRAM_URL },
    { Icon: Facebook, label: 'Facebook', url: import.meta.env.VITE_SOCIAL_FACEBOOK_URL },
  ].filter((s) => typeof s.url === 'string' && s.url.trim().length > 0);

  return (
    <footer className="bg-background-deep border-t border-white/5">
      {/* Newsletter */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12">
        <div id="newsletter" className="relative mb-12 scroll-mt-24 overflow-hidden rounded-2xl border border-accent-deep/30 bg-surface p-6 shadow-lg shadow-accent-deep/5 sm:p-8">
          <img src="/home-stadium.jpg" alt="" loading="lazy" className="pointer-events-none absolute inset-0 h-full w-full object-cover object-[75%_60%] opacity-20" />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-surface via-surface/95 to-surface/65" />
          <div className="relative flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
            <div className="max-w-md">
              <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-accent">Stay in the game</p>
              <h3 className="font-display mt-1 text-2xl font-semibold uppercase tracking-wide text-foreground sm:text-3xl">Never miss a score.</h3>
              <p className="mt-2 text-sm leading-6 text-text-secondary">Get ScoreHub updates and sports stories in your inbox. Sign up with your email below.</p>
            </div>
            <form onSubmit={handleSubscribe} className="flex w-full flex-col gap-3 sm:flex-row lg:w-auto">
              <div className="min-w-0 flex-1">
                <input
                  type="email"
                  aria-label="Email address for ScoreHub updates"
                  aria-invalid={Boolean(emailError)}
                  aria-describedby={emailError ? 'newsletter-error' : undefined}
                  placeholder="Enter your email"
                  value={email}
                  onChange={(e) => { setEmail(e.target.value); setEmailError(''); }}
                  className={`w-full rounded-xl border bg-white/5 px-4 py-3 text-sm text-white placeholder-white/70 transition-all focus:outline-none sm:min-w-64 ${
                    emailError ? 'border-red-500/50' : 'border-white/10 focus:border-accent/50'
                  }`}
                />
                {emailError && <p id="newsletter-error" role="alert" className="mt-1 text-xs text-red-400">{emailError}</p>}
              </div>
              <button
                type="submit"
                disabled={subscribing}
                className="flex items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-accent px-6 py-3 font-semibold text-background transition-all hover:opacity-90 disabled:opacity-60"
              >
                {subscribing ? (
                  'Subscribing...'
                ) : subscribed ? (
                  <>
                    <CheckCircle className="w-4 h-4" />
                    Subscribed!
                  </>
                ) : (
                  <>
                    <Send className="w-4 h-4" />
                    Subscribe
                  </>
                )}
              </button>
            </form>
          </div>
        </div>

        {/* Links grid */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-8 mb-12">
          {/* Brand */}
          <div className="col-span-2 md:col-span-1">
            <div className="flex items-center gap-2 mb-4">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent">
                <TrendingUp className="w-4 h-4 text-background" />
              </div>
              <span className="text-lg font-bold text-white">
                Score<span className="text-accent">Hub</span>
              </span>
            </div>
            <p className="text-white text-sm leading-relaxed mb-4">
              Your ultimate destination for live sports scores, stats, and breaking news.
            </p>
            {socialLinks.length > 0 && (
              <div className="flex gap-2">
                {socialLinks.map(({ Icon, label, url }) => (
                  <a
                    key={label}
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-9 h-9 rounded-lg bg-white/5 flex items-center justify-center text-white hover:text-white hover:bg-white/10 transition-all"
                    aria-label={label}
                  >
                    <Icon className="w-4 h-4" />
                  </a>
                ))}
              </div>
            )}
          </div>

          {/* Sports */}
          <div>
            <h4 className="text-white font-semibold text-sm mb-4">Sports</h4>
            <ul className="space-y-2.5">
              <li>
                <button
                  type="button"
                  onClick={() => navigate('/matches')}
                  className="text-white text-sm hover:text-accent transition-colors"
                >
                  Match Center
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => navigate('/transfers')}
                  className="text-white text-sm hover:text-accent transition-colors"
                >
                  Transfer News
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => navigate('/streams')}
                  className="text-white text-sm hover:text-accent transition-colors"
                >
                  Live Streams
                </button>
              </li>
              {hubRoutes.map((hub) => (
                <li key={hub.href}>
                  <button
                    type="button"
                    onClick={() => navigate(hub.href)}
                    className="text-white text-sm hover:text-accent transition-colors"
                  >
                    {hub.label}
                  </button>
                </li>
              ))}
              {links.sports.map((link) => (
                <li key={link}>
                  <button
                    type="button"
                    onClick={() => navigate(sportRoutes[link] || '/matches')}
                    className="text-white text-sm hover:text-accent transition-colors"
                  >
                    {link}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          {/* Leagues */}
          <div>
            <h4 className="text-white font-semibold text-sm mb-4">Leagues</h4>
            <ul className="space-y-2.5">
              {links.leagues.map((link) => (
                <li key={link}>
                  <button
                    type="button"
                    onClick={() => navigate(leagueRoutes[link] || '/matches')}
                    className="text-white text-sm hover:text-accent transition-colors"
                  >
                    {link}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          {/* Company */}
          <div>
            <h4 className="text-white font-semibold text-sm mb-4">Company</h4>
            <ul className="space-y-2.5">
              {links.company.map((item) => (
                <li key={item.label}>
                  <button
                    type="button"
                    onClick={() => navigate(item.href)}
                    className="text-white text-sm hover:text-accent transition-colors"
                  >
                    {item.label}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          {/* Support */}
          <div>
            <h4 className="text-white font-semibold text-sm mb-4">Support</h4>
            <ul className="space-y-2.5">
              {links.support.map((item) => (
                <li key={item.label}>
                  <button
                    type="button"
                    onClick={() => navigate(item.href)}
                    className="text-white text-sm hover:text-accent transition-colors"
                  >
                    {item.label}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Bottom bar */}
        <div className="pt-8 border-t border-white/5 flex flex-col sm:flex-row items-center justify-between gap-4">
          <p className="text-white text-xs">
            &copy; 2026 ScoreHub. All rights reserved. Scores are provided for informational purposes only.
          </p>
          <div className="flex items-center gap-4">
            <span className="text-white text-xs">Made with passion for sports fans worldwide</span>
          </div>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
