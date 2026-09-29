import { useEffect, useState } from 'react';
import { ChevronDown, ExternalLink, ShieldCheck } from 'lucide-react';

/**
 * Trust and responsible-use copy shared by public prediction surfaces.
 * Prediction pages are higher-risk content, so the methodology and limitations
 * stay one click away instead of being hidden in a legal footer — the summary
 * row always carries the short version, the full text expands below it.
 */

const OPEN_HASHES = new Set(['#responsible-use', '#prediction-methodology']);

function hashTargetsPanel(): boolean {
  if (typeof window === 'undefined') return false;
  return OPEN_HASHES.has(window.location.hash.toLowerCase());
}

export function PredictionTrustPanel({ compact = false }: { compact?: boolean }) {
  // Deep links (/predictions#responsible-use, e.g. from the Sure Bets page)
  // must land on visible content, so the panel starts open when the URL
  // targets it — and follows in-page hash navigation afterwards, since SPA
  // links don't remount this component.
  const [open, setOpen] = useState(hashTargetsPanel);

  useEffect(() => {
    const onHashChange = () => {
      if (hashTargetsPanel()) setOpen(true);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  return (
    <section
      id="prediction-methodology"
      aria-labelledby="prediction-methodology-heading"
      className={`rounded-xl border border-accent/20 bg-accent/5 ${compact ? 'p-3 sm:p-4' : 'p-4 sm:p-5'}`}
    >
      <details open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
        <summary className="group flex cursor-pointer list-none items-center gap-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent [&::-webkit-details-marker]:hidden">
          <ShieldCheck className="h-5 w-5 shrink-0 text-accent-success" aria-hidden="true" />
          <span className="min-w-0 flex-1">
            <h2 id="prediction-methodology-heading" className="text-base font-semibold text-foreground sm:text-lg">
              How to read ScoreHub predictions
            </h2>
            {/* Short version stays visible even when collapsed, so the
                responsible-use message never disappears behind the toggle. */}
            <span className="mt-0.5 block text-xs text-text-secondary">
              Estimates, not guarantees · Odds can move · 18+ — only stake what you can afford to lose.
            </span>
          </span>
          <ChevronDown
            className="h-4 w-4 shrink-0 text-text-secondary transition-transform group-open:rotate-180"
            aria-hidden="true"
          />
        </summary>

        <div className="mt-3 border-t border-accent/15 pt-3">
          <p className="text-sm leading-6 text-text-secondary">
            Picks are estimates based on the available fixture, competition, form and market information. We show the published selection, confidence, odds and completed outcome where the data feed provides them so you can assess the record in context.
          </p>
          <ul className="mt-3 grid gap-2 text-sm text-text-secondary sm:grid-cols-2">
            <li>• Confidence is an estimate, not a probability guarantee.</li>
            <li>• Past results do not predict future outcomes.</li>
            <li>• Odds can move after a pick is published.</li>
            <li>• Data coverage can vary by competition and provider.</li>
          </ul>
          <div id="responsible-use" className="mt-3 text-sm leading-6 text-text-secondary">
            <strong className="text-foreground">Responsible use:</strong> no pick is guaranteed and no return is risk-free. Only adults who are legally permitted to bet in their jurisdiction should consider wagering, and nobody should stake money they cannot afford to lose.
          </div>
          <a
            href="/predictions#responsible-use"
            className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-accent hover:underline"
          >
            Read prediction and responsible-use guidance <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </div>
      </details>
    </section>
  );
}

export default PredictionTrustPanel;
