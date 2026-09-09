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
    sports: ['Football', 'Basketball', 'Soccer', 'Baseball', 'Tennis', 'Hockey', 'Golf', 'MMA'],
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

  // Only render social icons that are actually configured. The previous
  // defaults pointed at the bare platform homepages (https://twitter.com and
  // friends) — they looked like profile links but led nowhere useful.
  const socialLinks = [
    { Icon: Twitter, label: 'Twitter / X', url: import.meta.env.VITE_SOCIAL_TWITTER_URL },
    { Icon: Youtube, label: 'YouTube', url: import.meta.env.VITE_SOCIAL_YOUTUBE_URL },
    { Icon: Instagram, label: 'Instagram', url: import.meta.env.VITE_SOCIAL_INSTAGRAM_URL },
    { Icon: Facebook, label: 'Facebook', url: import.meta.env.VITE_SOCIAL_FACEBOOK_URL },
  ].filter((s) => typeof s.url === 'string' && s.url.trim().length > 0);

  /**
   * Jump to a section that lives on another page.
   *
   * The old helper called getElementById on the current document, but
   * #live-scores and #standings only exist on /matches (LiveScores.tsx and
   * Standings.tsx). From any other page, all sixteen Sports and Leagues links
   * were silent no-ops. Navigate first, then scroll once the target has
   * actually rendered — /matches is lazy-loaded, so retry briefly.
   */
  const goToSection = (path: string, sectionId: string) => {
    navigate(path);
    let attempts = 0;
    const attempt = () => {
      const el = document.getElementById(sectionId);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else if (attempts++ < 40) {
        setTimeout(attempt, 50);
      }
    };
    setTimeout(attempt, 0);
  };

  return (
    <footer className="bg-background-deep border-t border-white/5">
      {/* Newsletter */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12">
        <div className="rounded-2xl border border-border bg-surface p-6 sm:p-8 mb-12">
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
            <div>
              <h3 className="font-display mb-1 text-2xl font-semibold uppercase tracking-wide text-foreground">Never Miss a Score</h3>
              <p className="text-gray-400 text-sm">Get live score alerts and breaking sports news delivered to your inbox.</p>
            </div>
            <form onSubmit={handleSubscribe} className="flex flex-col sm:flex-row gap-3 w-full md:w-auto">
              <div className="relative">
                <input
                  type="email"
                  placeholder="Enter your email"
                  value={email}
                  onChange={(e) => { setEmail(e.target.value); setEmailError(''); }}
                  className={`w-full sm:w-64 px-4 py-3 bg-white/5 border rounded-xl text-sm text-white placeholder-gray-500 focus:outline-none transition-all ${
                    emailError ? 'border-red-500/50' : 'border-white/10 focus:border-accent/50'
                  }`}
                />
                {emailError && <p className="text-red-400 text-xs mt-1 absolute">{emailError}</p>}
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
            <p className="text-gray-500 text-sm leading-relaxed mb-4">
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
                    className="w-9 h-9 rounded-lg bg-white/5 flex items-center justify-center text-gray-500 hover:text-white hover:bg-white/10 transition-all"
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
                  className="text-gray-500 text-sm hover:text-[#00d4ff] transition-colors"
                >
                  Match Center
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => navigate('/streams')}
                  className="text-gray-500 text-sm hover:text-[#00d4ff] transition-colors"
                >
                  Live Streams
                </button>
              </li>
              {links.sports.map((link) => (
                <li key={link}>
                  <button
                    type="button"
                    onClick={() => goToSection('/matches', 'live-scores')}
                    className="text-gray-500 text-sm hover:text-accent transition-colors"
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
                    onClick={() => goToSection('/matches', 'standings')}
                    className="text-gray-500 text-sm hover:text-accent transition-colors"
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
                    className="text-gray-500 text-sm hover:text-accent transition-colors"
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
                    className="text-gray-500 text-sm hover:text-accent transition-colors"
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
          <p className="text-gray-600 text-xs">
            &copy; 2026 ScoreHub. All rights reserved. Scores are provided for informational purposes only.
          </p>
          <div className="flex items-center gap-4">
            <span className="text-gray-600 text-xs">Made with passion for sports fans worldwide</span>
          </div>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
