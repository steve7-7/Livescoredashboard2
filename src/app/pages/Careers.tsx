import { PageShell } from '../components/ui/PageShell';

/** Open roles need a recruiting source, not placeholder job listings. */
export default function Careers() {
  return (
    <PageShell title="Careers at ScoreHub" subtitle="Information about joining the ScoreHub team.">
      <section className="rounded-xl border border-border bg-surface p-6" role="status">
        <h2 className="mb-3 text-xl font-semibold text-foreground">No verified open positions</h2>
        <p className="leading-7 text-text-secondary">
          We don&apos;t currently publish verified job openings on this site. If roles become
          available, we&apos;ll list their details and a working application route here.
          Please do not send personal application documents to an unverified contact.
        </p>
      </section>
    </PageShell>
  );
}
