import { ExternalLink, ShieldCheck } from 'lucide-react';

/**
 * Trust and responsible-use copy shared by public prediction surfaces.
 * Prediction pages are higher-risk content, so the methodology and limitations
 * stay visible instead of being hidden in a legal footer.
 */
export function PredictionTrustPanel({ compact = false }: { compact?: boolean }) {
  return (
    <section
      id="prediction-methodology"
      aria-labelledby="prediction-methodology-heading"
      className={`rounded-xl border border-accent/20 bg-accent/5 ${compact ? 'p-4' : 'p-5 sm:p-6'}`}
    >
      <div className="flex items-start gap-3">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-accent-success" aria-hidden="true" />
        <div className="min-w-0">
          <h2 id="prediction-methodology-heading" className="text-lg font-semibold text-foreground">
            How to read ScoreHub predictions
          </h2>
          <p className="mt-2 text-sm leading-6 text-text-secondary">
            Picks are estimates based on the available fixture, competition, form and market information. We show the published selection, confidence, odds and completed outcome where the data feed provides them so you can assess the record in context.
          </p>
          <ul className="mt-4 grid gap-2 text-sm text-text-secondary sm:grid-cols-2">
            <li>• Confidence is an estimate, not a probability guarantee.</li>
            <li>• Past results do not predict future outcomes.</li>
            <li>• Odds can move after a pick is published.</li>
            <li>• Data coverage can vary by competition and provider.</li>
          </ul>
          <div id="responsible-use" className="mt-4 border-t border-accent/15 pt-4 text-sm leading-6 text-text-secondary">
            <strong className="text-foreground">Responsible use:</strong> no pick is guaranteed and no return is risk-free. Only adults who are legally permitted to bet in their jurisdiction should consider wagering, and nobody should stake money they cannot afford to lose.
          </div>
          <a
            href="/predictions#responsible-use"
            className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-accent hover:underline"
          >
            Read prediction and responsible-use guidance <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </div>
      </div>
    </section>
  );
}

export default PredictionTrustPanel;
