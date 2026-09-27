import React from 'react';
import { Link } from 'react-router';
import { PageShell } from '../components/ui/PageShell';
import { setPageMeta } from '@/utils/seoMeta';

const About: React.FC = () => {
  React.useEffect(() => {
    setPageMeta('about');
  }, []);

  return (
    <PageShell
      title="About ScoreHub"
      subtitle="Free live scores, match data and sports news for fans who want the picture without the noise."
    >
      <section>
        <h2 className="mb-4 text-2xl font-bold text-foreground">Our mission</h2>
        <p className="leading-relaxed text-text-secondary">
          ScoreHub exists to give sports fans one place where the score, the context and the story
          are all easy to reach. Whether you are checking whether a late goal changed the table,
          reading the team news before kickoff, or reviewing how a prediction played out, we aim to
          show the full picture quickly — and to be honest about where every number comes from.
        </p>
      </section>

      <section>
        <h2 className="mb-4 text-2xl font-bold text-foreground">What we cover</h2>
        <p className="mb-4 leading-relaxed text-text-secondary">
          ScoreHub follows competitions across football (soccer), basketball, baseball, ice hockey,
          tennis, golf, MMA and Formula 1 — from the Premier League, La Liga, the Bundesliga, Serie A,
          Ligue 1 and the Champions League to the NBA, NFL, MLB and NHL, plus both tennis tours, the
          PGA and LPGA tours, the UFC and the Formula 1 grid.
        </p>
        <div className="mt-4 grid gap-6 md:grid-cols-2">
          <div className="rounded-lg border border-border bg-card p-6">
            <h3 className="mb-2 text-lg font-semibold text-foreground">Live scores &amp; match centre</h3>
            <p className="text-sm text-text-secondary">
              A live board that refreshes roughly every 30 seconds where providers are available,
              with a full match centre for statistics, line-ups, form, standings, tables and
              head-to-head context.
            </p>
          </div>
          <div className="rounded-lg border border-border bg-card p-6">
            <h3 className="mb-2 text-lg font-semibold text-foreground">Sports news &amp; team news</h3>
            <p className="text-sm text-text-secondary">
              Headlines aggregated from ESPN&apos;s public news feed, filterable by sport, league and
              club — plus dedicated club news pages for Arsenal, Chelsea, Liverpool, Manchester City,
              Manchester United and Tottenham Hotspur.
            </p>
          </div>
          <div className="rounded-lg border border-border bg-card p-6">
            <h3 className="mb-2 text-lg font-semibold text-foreground">Predictions &amp; analysis</h3>
            <p className="text-sm text-text-secondary">
              Match picks with confidence levels, odds context and published results — including a
              transparent record of won and lost predictions. Predictions are analysis, never a
              guarantee of outcomes.
            </p>
          </div>
          <div className="rounded-lg border border-border bg-card p-6">
            <h3 className="mb-2 text-lg font-semibold text-foreground">Highlights &amp; transfers</h3>
            <p className="text-sm text-text-secondary">
              Goal clips and full-time recaps for recently finished matches, plus a transfer feed
              following rumours and completed deals across the major football leagues.
            </p>
          </div>
          <div className="rounded-lg border border-border bg-card p-6">
            <h3 className="mb-2 text-lg font-semibold text-foreground">Personalization &amp; alerts</h3>
            <p className="text-sm text-text-secondary">
              Follow favourite teams, pin leagues and sports to your board, and get in-app match
              alerts and (where your browser supports them) browser notifications while the site is
              open.
            </p>
          </div>
          <div className="rounded-lg border border-border bg-card p-6">
            <h3 className="mb-2 text-lg font-semibold text-foreground">Premium pass</h3>
            <p className="text-sm text-text-secondary">
              Most of ScoreHub is free. A one-time 24-hour premium pass (KSh 100 / $0.99) unlocks
              pending prediction selections. It never auto-renews, and checkout is handled securely
              by Paystack.
            </p>
          </div>
        </div>
      </section>

      <section>
        <h2 className="mb-4 text-2xl font-bold text-foreground">How our data works</h2>
        <p className="mb-4 leading-relaxed text-text-secondary">
          Scores, fixtures, standings and news come from connected providers — including ESPN&apos;s
          public site feeds — and are normalized into one consistent view. We refresh the match board
          on a short cycle and cache shared feeds briefly so the site stays fast for everyone.
        </p>
        <ul className="ml-4 list-inside list-disc space-y-2 text-text-secondary">
          <li>
            <span className="font-semibold text-foreground">Live first, labelled honestly:</span>{' '}
            when a live provider is unavailable we fall back to cached or demo data and say so on the
            page — we never present sample data as live.
          </li>
          <li>
            <span className="font-semibold text-foreground">Source links included:</span> news
            stories link through to their original publisher, and match data can always be checked
            against the official competition source.
          </li>
          <li>
            <span className="font-semibold text-foreground">No invented figures:</span> we do not
            publish unverified audience numbers, statistics or claims anywhere on the site.
          </li>
        </ul>
        <p className="mt-4 leading-relaxed text-text-secondary">
          Curious about the finer details? The{' '}
          <Link to="/help" className="font-semibold text-accent hover:underline">
            Help Center
          </Link>{' '}
          answers common questions, and our{' '}
          <Link to="/contact" className="font-semibold text-accent hover:underline">
            contact form
          </Link>{' '}
          reaches a human.
        </p>
      </section>

      <section>
        <h2 className="mb-4 text-2xl font-bold text-foreground">Who ScoreHub is for</h2>
        <p className="leading-relaxed text-text-secondary">
          ScoreHub is built for everyday fans first: people who want to check a score in ten seconds,
          and people who want to linger on the story behind it. There is no paywall on live scores,
          and there is no account requirement to browse — sign in only when you want to keep your
          teams, predictions and alerts in sync across devices.
        </p>
      </section>

      <section>
        <h2 className="mb-4 text-2xl font-bold text-foreground">Get in touch</h2>
        <p className="mb-4 leading-relaxed text-text-secondary">
          Questions, corrections, data issues or partnership ideas — we read everything. Reach us at{' '}
          <a
            href="mailto:support@scorehub.app"
            className="font-semibold text-accent hover:underline"
          >
            support@scorehub.app
          </a>{' '}
          or through the contact page.
        </p>
        <div className="flex flex-wrap gap-3">
          <Link
            to="/contact"
            className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-background hover:opacity-90"
          >
            Contact us
          </Link>
          <Link
            to="/help"
            className="rounded-lg border border-border bg-surface px-4 py-2 text-sm font-semibold text-foreground hover:bg-surface-raised"
          >
            Help center
          </Link>
          <Link
            to="/sports-news"
            className="rounded-lg border border-border bg-surface px-4 py-2 text-sm font-semibold text-foreground hover:bg-surface-raised"
          >
            Latest news
          </Link>
        </div>
      </section>
    </PageShell>
  );
};

export default About;
