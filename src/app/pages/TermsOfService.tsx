import React from 'react';
import { Link } from 'react-router';
import { PageShell } from '../components/ui/PageShell';
import { setPageMeta } from '@/utils/seoMeta';

const TermsOfService: React.FC = () => {
  React.useEffect(() => {
    setPageMeta('terms');
  }, []);

  return (
    <PageShell title="Terms of Service" subtitle="Last updated: September 2026">
      <section>
        <h2 className="mb-4 text-2xl font-bold text-foreground">1. Acceptance of terms</h2>
        <p className="leading-relaxed text-text-secondary">
          By accessing or using the ScoreHub website (the &quot;Service&quot;), you agree to be
          bound by these Terms of Service and our{' '}
          <Link to="/privacy" className="font-semibold text-accent hover:underline">
            Privacy Policy
          </Link>
          . If you do not agree, please do not use the Service.
        </p>
      </section>

      <section>
        <h2 className="mb-4 text-2xl font-bold text-foreground">2. The service</h2>
        <p className="leading-relaxed text-text-secondary">
          ScoreHub provides live sports scores, fixtures, results, standings, sports news,
          highlights listings, transfer coverage, predictions and related features. Most of the
          Service is free to browse without an account. An account is only required for features
          that need to remember you across devices — followed teams, saved predictions, alerts and
          premium access.
        </p>
      </section>

      <section>
        <h2 className="mb-4 text-2xl font-bold text-foreground">3. Accounts</h2>
        <ul className="ml-4 list-inside list-disc space-y-2 text-text-secondary">
          <li>You must provide accurate account information and keep your sign-in credentials secure.</li>
          <li>You are responsible for activity that happens under your account.</li>
          <li>Tell us promptly at{' '}
            <a href="mailto:support@scorehub.app" className="font-semibold text-accent hover:underline">
              support@scorehub.app
            </a>{' '}
            if you believe your account has been used without permission.
          </li>
          <li>You must be at least 13 years old to hold an account; premium purchases are limited to adults (18+).</li>
        </ul>
      </section>

      <section>
        <h2 className="mb-4 text-2xl font-bold text-foreground">4. Acceptable use</h2>
        <p className="mb-3 leading-relaxed text-text-secondary">You agree not to:</p>
        <ul className="ml-4 list-inside list-disc space-y-2 text-text-secondary">
          <li>Misuse the Service, attempt to break into it, or interfere with other users&apos; access</li>
          <li>Scrape, bulk-download or resell the Service or its data in a way that exceeds normal personal use</li>
          <li>Impersonate others, or use the Service for unlawful, fraudulent or abusive purposes</li>
          <li>Reverse-engineer the Service except where applicable law expressly allows it</li>
          <li>Use automated systems to place bets or gambling transactions based on content on the Service</li>
        </ul>
      </section>

      <section>
        <h2 className="mb-4 text-2xl font-bold text-foreground">5. Predictions, odds and betting</h2>
        <div className="rounded-lg border border-accent/30 bg-accent/5 p-6">
          <p className="leading-relaxed text-text-secondary">
            <span className="font-semibold text-foreground">Important:</span> predictions, picks,
            odds and statistics on ScoreHub are informational content and analysis. They are
            <span className="font-semibold text-foreground"> not betting advice</span> and no
            outcome is guaranteed. You are solely responsible for any decision you make based on
            this content. Betting involves risk — never stake more than you can afford to lose, and
            only through licensed operators where you are legally permitted to do so. The Service is
            not available to anyone under 18.
          </p>
        </div>
      </section>

      <section>
        <h2 className="mb-4 text-2xl font-bold text-foreground">6. Premium pass</h2>
        <ul className="ml-4 list-inside list-disc space-y-2 text-text-secondary">
          <li>
            Premium access is a one-time <span className="font-semibold text-foreground">24-hour pass</span>{' '}
            (KSh 100 or $0.99, shown at checkout) that unlocks pending prediction selections.
          </li>
          <li>The pass does <span className="font-semibold text-foreground">not auto-renew</span>; there is nothing to cancel.</li>
          <li>
            Payments are processed by Paystack. Available payment methods are shown at checkout, and
            ScoreHub never collects or stores your full card details.
          </li>
          <li>
            If a payment is taken in error or your pass is not activated, contact{' '}
            <a href="mailto:support@scorehub.app" className="font-semibold text-accent hover:underline">
              support@scorehub.app
            </a>{' '}
            with your transaction reference and we will review it. Your statutory rights regarding
            refunds are unaffected.
          </li>
          <li>Pass status and payment history are visible in your account settings.</li>
        </ul>
      </section>

      <section>
        <h2 className="mb-4 text-2xl font-bold text-foreground">7. Third-party content and providers</h2>
        <p className="leading-relaxed text-text-secondary">
          Scores, statistics and news come from external providers — including ESPN&apos;s public
          feeds — and news stories link through to their original publishers. Provider availability
          varies by competition and region; when live data is unavailable we label cached or demo
          content rather than passing it off as live. We do not control third-party websites and are
          not responsible for their content, accuracy or availability.
        </p>
      </section>

      <section>
        <h2 className="mb-4 text-2xl font-bold text-foreground">8. Intellectual property</h2>
        <p className="leading-relaxed text-text-secondary">
          The ScoreHub name, logo, design and software are ours and are protected by intellectual
          property law. Sports data, statistics, headlines and media belong to their respective
          providers and publishers and are used subject to their terms. We grant you a limited,
          personal, non-transferable licence to use the Service for your own, non-commercial
          reference — not to republish its content as your own.
        </p>
      </section>

      <section>
        <h2 className="mb-4 text-2xl font-bold text-foreground">9. Disclaimer of warranties</h2>
        <p className="leading-relaxed text-text-secondary">
          The Service is provided &quot;as is&quot; and &quot;as available&quot;. We aim for accurate
          and timely data, but scores and schedules can change and feeds can fail, so we make no
          warranty that every figure will be complete, current or error-free. Always confirm
          critical information with the official competition source.
        </p>
      </section>

      <section>
        <h2 className="mb-4 text-2xl font-bold text-foreground">10. Limitation of liability</h2>
        <p className="leading-relaxed text-text-secondary">
          To the maximum extent permitted by law, ScoreHub and its operators are not liable for any
          indirect, incidental or consequential damages arising from your use of the Service —
          including losses related to betting decisions, missed information or interrupted access.
          Nothing in these terms limits liability that cannot legally be limited.
        </p>
      </section>

      <section>
        <h2 className="mb-4 text-2xl font-bold text-foreground">11. Suspension and termination</h2>
        <p className="leading-relaxed text-text-secondary">
          We may suspend or end accounts that abuse the Service, fraudulently use payments or
          violate these terms. You can stop using the Service and request account deletion at any
          time via{' '}
          <a href="mailto:support@scorehub.app" className="font-semibold text-accent hover:underline">
            support@scorehub.app
          </a>
          .
        </p>
      </section>

      <section>
        <h2 className="mb-4 text-2xl font-bold text-foreground">12. Changes to these terms</h2>
        <p className="leading-relaxed text-text-secondary">
          We may update these terms as the Service evolves. The updated version will be posted here
          with a revised &quot;Last updated&quot; date; continued use of the Service after changes
          take effect means you accept them.
        </p>
      </section>

      <section>
        <h2 className="mb-4 text-2xl font-bold text-foreground">13. Contact</h2>
        <p className="leading-relaxed text-text-secondary">
          Questions about these terms? Email{' '}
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

export default TermsOfService;
