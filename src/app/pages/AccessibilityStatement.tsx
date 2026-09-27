import React from 'react';
import { Link } from 'react-router';
import { PageShell } from '../components/ui/PageShell';
import { setPageMeta } from '@/utils/seoMeta';

const AccessibilityStatement: React.FC = () => {
  React.useEffect(() => {
    setPageMeta('accessibility');
  }, []);

  return (
    <PageShell title="Accessibility Statement" subtitle="Last updated: September 2026">
      <section>
        <h2 className="mb-4 text-2xl font-bold text-foreground">Our commitment</h2>
        <p className="leading-relaxed text-text-secondary">
          ScoreHub is committed to making live sports information usable by everyone, including
          people with disabilities. Accessibility is part of how we build — not a finishing touch —
          and we improve it continuously as the product evolves.
        </p>
      </section>

      <section>
        <h2 className="mb-4 text-2xl font-bold text-foreground">Conformance status</h2>
        <p className="leading-relaxed text-text-secondary">
          We aim to conform to the{' '}
          <span className="font-semibold text-foreground">
            Web Content Accessibility Guidelines (WCAG) 2.1 Level AA
          </span>
          . The site is partially conformant today — we regularly review our own pages and fix
          issues as we find them, but we have not yet completed a formal third-party audit. Where we
          know of limitations, we list them below rather than overstate our status.
        </p>
      </section>

      <section>
        <h2 className="mb-4 text-2xl font-bold text-foreground">What we do</h2>
        <ul className="ml-4 list-inside list-disc space-y-2 text-text-secondary">
          <li>Semantic HTML structure with landmarks and headings in a logical order</li>
          <li>A &quot;Skip to main content&quot; link so keyboard users can bypass navigation</li>
          <li>Full keyboard operability for navigation, filters, tabs and dialogs</li>
          <li>Visible focus indicators on interactive elements</li>
          <li>ARIA labels, roles and live-region hints on dynamic components like score cards</li>
          <li>Text alternatives for meaningful images; decorative images are hidden from screen readers</li>
          <li>Layouts that reflow and remain usable at high zoom levels and on small screens</li>
          <li>Colour contrast checked against the WCAG AA thresholds in our design system</li>
        </ul>
      </section>

      <section>
        <h2 className="mb-4 text-2xl font-bold text-foreground">Browser and assistive technology support</h2>
        <p className="mb-3 leading-relaxed text-text-secondary">
          ScoreHub is designed to work with current versions of major browsers and common assistive
          technologies, including:
        </p>
        <ul className="ml-4 list-inside list-disc space-y-2 text-text-secondary">
          <li>NVDA and JAWS on Windows</li>
          <li>VoiceOver on macOS and iOS</li>
          <li>TalkBack on Android</li>
          <li>Windows Narrator</li>
        </ul>
      </section>

      <section>
        <h2 className="mb-4 text-2xl font-bold text-foreground">Keyboard navigation</h2>
        <ul className="ml-4 list-inside list-disc space-y-2 text-text-secondary">
          <li><span className="font-semibold text-foreground">Tab</span> — move to the next focusable element</li>
          <li><span className="font-semibold text-foreground">Shift + Tab</span> — move to the previous focusable element</li>
          <li><span className="font-semibold text-foreground">Enter</span> — activate a link or button</li>
          <li><span className="font-semibold text-foreground">Space</span> — toggle checkboxes or buttons</li>
          <li><span className="font-semibold text-foreground">Arrow keys</span> — move within tab lists, menus and sliders</li>
          <li><span className="font-semibold text-foreground">Escape</span> — close open dialogs and panels</li>
        </ul>
      </section>

      <section>
        <h2 className="mb-4 text-2xl font-bold text-foreground">Known limitations</h2>
        <ul className="ml-4 list-inside list-disc space-y-2 text-text-secondary">
          <li>
            <span className="font-semibold text-foreground">Live-updating scores:</span> score
            boards refresh automatically as matches progress; some screen readers may not announce
            every update without moving focus to the card.
          </li>
          <li>
            <span className="font-semibold text-foreground">Third-party video:</span> highlight
            clips and stream players come from external providers; captions and audio description
            are under their control, so availability varies.
          </li>
          <li>
            <span className="font-semibold text-foreground">External links:</span> news articles
            open on publisher websites (e.g. ESPN) whose accessibility we do not control.
          </li>
        </ul>
      </section>

      <section>
        <h2 className="mb-4 text-2xl font-bold text-foreground">How we assess progress</h2>
        <p className="leading-relaxed text-text-secondary">
          We review accessibility through self-evaluation during feature work, automated checks in
          our test suite (landmarks, labels, keyboard access), and the feedback we receive from
          users. When we learn of a barrier, we prioritise it alongside other product fixes.
        </p>
      </section>

      <section>
        <h2 className="mb-4 text-2xl font-bold text-foreground">Feedback and contact</h2>
        <p className="leading-relaxed text-text-secondary">
          Hit a barrier? Tell us — it helps everyone. Email{' '}
          <a href="mailto:support@scorehub.app" className="font-semibold text-accent hover:underline">
            support@scorehub.app
          </a>{' '}
          or use the{' '}
          <Link to="/contact" className="font-semibold text-accent hover:underline">
            contact page
          </Link>
          , and include the page and what went wrong if you can. We aim to respond to
          accessibility-related enquiries within <span className="font-semibold text-foreground">5 business days</span>.
        </p>
      </section>
    </PageShell>
  );
};

export default AccessibilityStatement;
