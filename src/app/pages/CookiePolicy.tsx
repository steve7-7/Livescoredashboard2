import React from 'react';
import { Link } from 'react-router';
import { PageShell } from '../components/ui/PageShell';
import { setPageMeta } from '@/utils/seoMeta';

type StorageRow = {
  name: string;
  purpose: string;
  duration: string;
  type: 'Essential' | 'Functional' | 'Analytics' | 'Third-party';
};

/**
 * The actual browser-storage inventory — kept honest on purpose. If you add
 * a new cookie or storage key in the code, list it here too.
 */
const STORAGE_ITEMS: StorageRow[] = [
  {
    name: 'sb-…-auth-token',
    purpose: 'Keeps you signed in (Supabase authentication session)',
    duration: 'Until sign-out',
    type: 'Essential',
  },
  {
    name: 'sidebar_state',
    purpose: 'Remembers whether the navigation sidebar is open',
    duration: '7 days',
    type: 'Functional',
  },
  {
    name: 'scorehub_favorite_teams',
    purpose: 'Your followed teams (synced to your profile when signed in)',
    duration: 'Until cleared',
    type: 'Functional',
  },
  {
    name: 'scorehub_alerts',
    purpose: 'Match alert state (which alerts you have seen or dismissed)',
    duration: 'Until cleared',
    type: 'Functional',
  },
  {
    name: 'scorehub.pinned-leagues / scorehub.pinned-sports',
    purpose: 'Pinned leagues and sports on your live board',
    duration: 'Until cleared',
    type: 'Functional',
  },
  {
    name: 'scorehub_matches_cache',
    purpose: 'Recent match data cache so the board loads faster on return visits',
    duration: 'Short-lived cache',
    type: 'Functional',
  },
  {
    name: 'saved_predictions_…',
    purpose: 'Predictions you have saved (per account, or "anon" when signed out)',
    duration: 'Until cleared',
    type: 'Functional',
  },
  {
    name: 'scorehub_referral_code',
    purpose: 'Remembers a referral code if you arrived via a referral link',
    duration: 'Until claimed or cleared',
    type: 'Functional',
  },
  {
    name: 'scorehub.coverage-ribbon-dismissed',
    purpose: 'Remembers that you dismissed the coverage notice',
    duration: 'Until cleared',
    type: 'Functional',
  },
  {
    name: 'streams:open-fixture / highlights:open-fixture (session storage)',
    purpose: 'One-time handoff when opening streams or highlights from a match card',
    duration: 'Browser session',
    type: 'Essential',
  },
  {
    name: '_ga, _ga_<container-id>',
    purpose: 'Google Analytics 4 — aggregate page views and feature usage (production hosts only)',
    duration: 'Up to 2 years',
    type: 'Analytics',
  },
];

const BADGE_CLASS: Record<StorageRow['type'], string> = {
  Essential: 'bg-red-500/20 text-red-300',
  Functional: 'bg-blue-500/20 text-blue-300',
  Analytics: 'bg-green-500/20 text-green-300',
  'Third-party': 'bg-purple-500/20 text-purple-300',
};

const CookiePolicy: React.FC = () => {
  React.useEffect(() => {
    setPageMeta('cookies');
  }, []);

  return (
    <PageShell title="Cookie Policy" subtitle="Last updated: September 2026">
      <section className="rounded-lg border border-border bg-card p-6">
        <p className="leading-relaxed text-text-secondary">
          This page lists everything ScoreHub stores in your browser — cookies, local storage and
          session storage — what each item is for, and how to manage it. ScoreHub does not use
          advertising cookies and does not sell browsing data.
        </p>
      </section>

      <section>
        <h2 className="mb-4 text-2xl font-bold text-foreground">1. What cookies and storage are</h2>
        <p className="leading-relaxed text-text-secondary">
          Cookies are small text files a website asks your browser to keep. Local storage and
          session storage work similarly but live in a different part of your browser. ScoreHub uses
          all three: cookies mainly for interface state and third-party measurement, and local
          storage for the things that make ScoreHub yours — your teams, pins, alerts and saved
          predictions.
        </p>
      </section>

      <section>
        <h2 className="mb-4 text-2xl font-bold text-foreground">2. What ScoreHub stores on your device</h2>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-border">
                <th className="px-3 py-3 text-left font-semibold text-accent">Name</th>
                <th className="px-3 py-3 text-left font-semibold text-accent">Purpose</th>
                <th className="px-3 py-3 text-left font-semibold text-accent">Duration</th>
                <th className="px-3 py-3 text-left font-semibold text-accent">Type</th>
              </tr>
            </thead>
            <tbody>
              {STORAGE_ITEMS.map((item) => (
                <tr key={item.name} className="border-b border-border/50">
                  <td className="px-3 py-3 text-foreground">
                    <code className="rounded bg-surface px-2 py-1 text-xs">{item.name}</code>
                  </td>
                  <td className="px-3 py-3 text-text-secondary">{item.purpose}</td>
                  <td className="px-3 py-3 text-text-secondary">{item.duration}</td>
                  <td className="px-3 py-3">
                    <span className={`rounded px-2 py-1 text-xs font-medium ${BADGE_CLASS[item.type]}`}>
                      {item.type}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <h2 className="mb-4 text-2xl font-bold text-foreground">3. Categories explained</h2>
        <div className="space-y-4">
          <div>
            <h3 className="mb-2 text-lg font-semibold text-accent">Essential</h3>
            <p className="text-text-secondary">
              Required for core functionality — keeping you signed in and passing a match you clicked
              through to the streams or highlights page. Without these, those features break.
            </p>
          </div>
          <div>
            <h3 className="mb-2 text-lg font-semibold text-accent">Functional</h3>
            <p className="text-text-secondary">
              Remember your choices — followed teams, pinned boards, dismissed notices, saved
              predictions. These make the site feel like yours between visits. Clearing them resets
              ScoreHub to defaults; nothing is lost from your account if you are signed in.
            </p>
          </div>
          <div>
            <h3 className="mb-2 text-lg font-semibold text-accent">Analytics</h3>
            <p className="text-text-secondary">
              Google Analytics 4 helps us understand, in aggregate, which pages and features are
              useful. It runs only on production hosts — never on development or preview
              environments — and we do not use it to build advertising profiles.
            </p>
          </div>
        </div>
      </section>

      <section>
        <h2 className="mb-4 text-2xl font-bold text-foreground">4. Third-party cookies</h2>
        <ul className="ml-4 list-inside list-disc space-y-2 text-text-secondary">
          <li>
            <span className="font-semibold text-foreground">Google Analytics</span> sets the{' '}
            <code className="rounded bg-surface px-2 py-1 text-xs">_ga</code> cookies described
            above. You can opt out with Google&apos;s analytics opt-out add-on.
          </li>
          <li>
            <span className="font-semibold text-foreground">Paystack</span> handles premium pass
            checkout on its own pages and may set its own cookies there, governed by Paystack&apos;s
            cookie and privacy policies.
          </li>
          <li>
            <span className="font-semibold text-foreground">News and media links</span> take you to
            external publishers (e.g. ESPN). Their sites set their own cookies once you leave
            ScoreHub.
          </li>
        </ul>
      </section>

      <section>
        <h2 className="mb-4 text-2xl font-bold text-foreground">5. Managing your storage</h2>
        <ul className="ml-4 list-inside list-disc space-y-2 text-text-secondary">
          <li>
            <span className="font-semibold text-foreground">Browser settings:</span> every modern
            browser lets you view, block and delete cookies and site data — usually under Settings
            → Privacy.
          </li>
          <li>
            <span className="font-semibold text-foreground">Sign out:</span> signing out clears your
            session token; deleting site data for ScoreHub clears everything in the table above.
          </li>
          <li>
            <span className="font-semibold text-foreground">Consequences:</span> blocking essential
            storage will prevent sign-in and some navigation features from working; functional
            storage only affects personalization.
          </li>
        </ul>
      </section>

      <section>
        <h2 className="mb-4 text-2xl font-bold text-foreground">6. Changes to this policy</h2>
        <p className="leading-relaxed text-text-secondary">
          If we add or remove cookies or storage items, we update this page and the &quot;Last
          updated&quot; date above. For how personal data is handled more broadly, see the{' '}
          <Link to="/privacy" className="font-semibold text-accent hover:underline">
            Privacy Policy
          </Link>
          .
        </p>
      </section>

      <section>
        <h2 className="mb-4 text-2xl font-bold text-foreground">7. Contact</h2>
        <p className="leading-relaxed text-text-secondary">
          Questions about cookies or storage? Email{' '}
          <a href="mailto:support@scorehub.app" className="font-semibold text-accent hover:underline">
            support@scorehub.app
          </a>{' '}
          or use the{' '}
          <Link to="/contact" className="font-semibold text-accent hover:underline">
            contact page
          </Link>
          .
        </p>
      </section>
    </PageShell>
  );
};

export default CookiePolicy;
