import { Link } from 'react-router';
import { PageShell } from '../components/ui/PageShell';

/** Do not invent audience figures or promise ad products that do not ship. */
export default function Advertise() {
  return (
    <PageShell
      title="Advertise With ScoreHub"
      subtitle="Ask about potential advertising opportunities on our web experience."
    >
      <section className="rounded-xl border border-border bg-surface p-6">
        <h2 className="mb-3 text-xl font-semibold text-foreground">Advertising enquiries</h2>
        <p className="leading-7 text-text-secondary">
          We don&apos;t publish unverified audience or engagement estimates. If you&apos;re
          interested in sponsoring sports content or exploring a placement on the site,
          contact us to discuss what is currently possible. Availability and reporting
          depend on the proposed campaign.
        </p>
      </section>

      <section className="rounded-2xl border border-accent/20 bg-gradient-to-r from-accent/10 to-accent-deep/10 p-6 sm:p-8">
        <h2 className="mb-3 text-xl font-bold text-foreground">Start a conversation</h2>
        <p className="mb-5 text-text-secondary">
          Describe your brand and the audience you hope to reach. Choose Partnership
          on the contact form so we can review the enquiry.
        </p>
        <Link
          to="/contact"
          className="inline-flex rounded-lg bg-accent px-5 py-3 text-sm font-semibold text-background transition-opacity hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          Contact us about advertising
        </Link>
      </section>
    </PageShell>
  );
}
