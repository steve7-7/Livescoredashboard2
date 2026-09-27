import React from 'react';
import { Link } from 'react-router';
import { PageShell } from '../components/ui/PageShell';
import { setPageMeta } from '@/utils/seoMeta';

const PrivacyPolicy: React.FC = () => {
  React.useEffect(() => {
    setPageMeta('privacy');
  }, []);

  return (
    <PageShell title="Privacy Policy" subtitle="Last updated: September 2026">
      <section>
        <h2 className="mb-4 text-2xl font-bold text-foreground">1. Introduction</h2>
        <p className="leading-relaxed text-text-secondary">
          ScoreHub (&quot;we&quot;, &quot;us&quot;, &quot;our&quot;) operates the ScoreHub website —
          live sports scores, match data, news, predictions and related features. This policy
          explains what personal information we collect when you use ScoreHub, why we collect it,
          who it is shared with, and the choices you have. It applies to the ScoreHub website and
          its features; it does not cover third-party websites we link to, such as news publishers
          or payment pages.
        </p>
      </section>

      <section>
        <h2 className="mb-4 text-2xl font-bold text-foreground">2. Information we collect</h2>
        <div className="space-y-4">
          <div>
            <h3 className="mb-2 text-lg font-semibold text-foreground">Account information</h3>
            <p className="mb-2 text-text-secondary">
              When you create an account we collect your email address and an authentication
              credential. Accounts are handled by Supabase, our authentication provider; passwords
              are stored in hashed form and are never visible to us.
            </p>
          </div>
          <div>
            <h3 className="mb-2 text-lg font-semibold text-foreground">Preferences and content you create</h3>
            <ul className="ml-4 list-inside list-disc space-y-1 text-text-secondary">
              <li>Favourite teams and pinned leagues or sports</li>
              <li>Saved predictions and prediction history linked to your account</li>
              <li>Alert and notification settings</li>
              <li>Referral codes and referral activity (if you take part in the referral program)</li>
            </ul>
          </div>
          <div>
            <h3 className="mb-2 text-lg font-semibold text-foreground">Payment information</h3>
            <p className="text-text-secondary">
              Premium passes are purchased through Paystack. We never see or store your full card
              details — Paystack processes the payment and sends us only what we need: a transaction
              reference, the payment status, and the pass you bought.
            </p>
          </div>
          <div>
            <h3 className="mb-2 text-lg font-semibold text-foreground">Usage and device data</h3>
            <p className="text-text-secondary">
              Like most websites, we receive technical information such as your browser type, device
              type, the pages you visit, and approximate location derived from your IP address. On
              production hosts we use Google Analytics 4 to understand aggregate page views and
              feature usage; analytics is disabled on preview and development hosts.
            </p>
          </div>
          <div>
            <h3 className="mb-2 text-lg font-semibold text-foreground">Communications</h3>
            <p className="text-text-secondary">
              If you contact us (contact form, support or accessibility feedback) we keep your email
              address and message so we can reply and keep a record of the issue.
            </p>
          </div>
          <div>
            <h3 className="mb-2 text-lg font-semibold text-foreground">Notifications</h3>
            <p className="text-text-secondary">
              If you enable browser notifications for match alerts, your browser stores that
              permission. Notifications are generated locally in your browser while ScoreHub is
              open; we do not run a push-messaging service and do not send email or SMS alerts.
            </p>
          </div>
        </div>
      </section>

      <section>
        <h2 className="mb-4 text-2xl font-bold text-foreground">3. How we use your information</h2>
        <ul className="ml-4 list-inside list-disc space-y-2 text-text-secondary">
          <li>To provide and maintain ScoreHub — live scores, news, alerts and match pages</li>
          <li>To sync your teams, predictions and preferences across devices when you are signed in</li>
          <li>To process premium pass purchases and prevent payment fraud</li>
          <li>To respond to support requests and investigate technical issues</li>
          <li>To understand, in aggregate, how ScoreHub is used so we can improve it</li>
          <li>To detect, prevent and address abuse or technical problems</li>
        </ul>
      </section>

      <section>
        <h2 className="mb-4 text-2xl font-bold text-foreground">4. Information stored on your device</h2>
        <p className="leading-relaxed text-text-secondary">
          ScoreHub stores small pieces of information in your browser&apos;s local storage — for
          example your followed teams, pinned boards, dismissed notices, cached match data and (for
          signed-in users) your session token. Clearing your browser storage or signing out removes
          these. The{' '}
          <Link to="/cookies" className="font-semibold text-accent hover:underline">
            Cookie Policy
          </Link>{' '}
          lists each item and how to manage it.
        </p>
      </section>

      <section>
        <h2 className="mb-4 text-2xl font-bold text-foreground">5. Sharing your information</h2>
        <p className="mb-3 leading-relaxed text-text-secondary">
          We do not sell your personal data. We share it only with the service providers that make
          ScoreHub work:
        </p>
        <ul className="ml-4 list-inside list-disc space-y-2 text-text-secondary">
          <li>
            <span className="font-semibold text-foreground">Supabase</span> — account
            authentication, profiles and saved preferences
          </li>
          <li>
            <span className="font-semibold text-foreground">Paystack</span> — payment processing
            for premium passes (governed by Paystack&apos;s own privacy policy)
          </li>
          <li>
            <span className="font-semibold text-foreground">Google Analytics</span> — aggregated
            usage measurement on production hosts
          </li>
          <li>
            <span className="font-semibold text-foreground">Sports data providers</span> — our
            scores and news come from public feeds such as ESPN; requests to them are made without
            your account details
          </li>
        </ul>
        <p className="mt-3 leading-relaxed text-text-secondary">
          We may also disclose information if required by law, or to protect the rights, property
          or safety of ScoreHub, our users or others.
        </p>
      </section>

      <section>
        <h2 className="mb-4 text-2xl font-bold text-foreground">6. Data retention</h2>
        <p className="leading-relaxed text-text-secondary">
          We keep account information while your account exists, and support correspondence for as
          long as we need it to resolve issues and demonstrate what was agreed. Payment records are
          retained only as long as needed for accounting and dispute handling. If you delete your
          account, we remove or anonymize personal data unless we are legally required to keep it.
        </p>
      </section>

      <section>
        <h2 className="mb-4 text-2xl font-bold text-foreground">7. Your rights and choices</h2>
        <ul className="ml-4 list-inside list-disc space-y-2 text-text-secondary">
          <li>
            <span className="font-semibold text-foreground">Access and correction:</span> review
            and update your profile, teams and security settings from Settings while signed in.
          </li>
          <li>
            <span className="font-semibold text-foreground">Deletion:</span> request account
            deletion at any time by emailing{' '}
            <a href="mailto:support@scorehub.app" className="font-semibold text-accent hover:underline">
              support@scorehub.app
            </a>{' '}
            from the address on the account.
          </li>
          <li>
            <span className="font-semibold text-foreground">Browser controls:</span> block or
            delete cookies and local storage from your browser settings, and revoke notification
            permission at any time.
          </li>
          <li>
            <span className="font-semibold text-foreground">Analytics opt-out:</span> install
            Google&apos;s analytics opt-out add-on to prevent Google Analytics from collecting your
            visits.
          </li>
        </ul>
      </section>

      <section>
        <h2 className="mb-4 text-2xl font-bold text-foreground">8. International transfers</h2>
        <p className="leading-relaxed text-text-secondary">
          ScoreHub is hosted on cloud infrastructure, so your information may be processed in
          countries other than your own. Where that happens we rely on the safeguards offered by our
          providers (for example standard contractual clauses used by Supabase and Paystack).
        </p>
      </section>

      <section>
        <h2 className="mb-4 text-2xl font-bold text-foreground">9. Children&apos;s privacy</h2>
        <p className="leading-relaxed text-text-secondary">
          ScoreHub is not directed at children under 13, and we do not knowingly collect personal
          data from them. Premium purchases are limited to adults (18+). If you believe a child has
          given us personal information, contact us and we will delete it.
        </p>
      </section>

      <section>
        <h2 className="mb-4 text-2xl font-bold text-foreground">10. Security</h2>
        <p className="leading-relaxed text-text-secondary">
          We use industry-standard measures — HTTPS encryption in transit, hashed passwords, and
          access controls on our services — to protect your data. No method of transmission or
          storage is perfectly secure, so we cannot guarantee absolute security, but we work to keep
          the risk as low as reasonably possible.
        </p>
      </section>

      <section>
        <h2 className="mb-4 text-2xl font-bold text-foreground">11. Changes to this policy</h2>
        <p className="leading-relaxed text-text-secondary">
          We may update this policy as ScoreHub evolves. We will post the new version here and
          update the &quot;Last updated&quot; date above. Significant changes will be highlighted on
          the site or communicated to account holders where appropriate.
        </p>
      </section>

      <section>
        <h2 className="mb-4 text-2xl font-bold text-foreground">12. Contact us</h2>
        <p className="leading-relaxed text-text-secondary">
          Questions about this policy or your personal data are welcome. Email{' '}
          <a href="mailto:support@scorehub.app" className="font-semibold text-accent hover:underline">
            support@scorehub.app
          </a>{' '}
          or use the{' '}
          <Link to="/contact" className="font-semibold text-accent hover:underline">
            contact page
          </Link>
          . For general product questions, the{' '}
          <Link to="/help" className="font-semibold text-accent hover:underline">
            Help Center
          </Link>{' '}
          is the fastest starting point.
        </p>
      </section>
    </PageShell>
  );
};

export default PrivacyPolicy;
