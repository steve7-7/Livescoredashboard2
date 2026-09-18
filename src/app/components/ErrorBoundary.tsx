import React from "react";
import { useLocation } from "react-router";
import { AlertTriangle, RefreshCw, Home } from "lucide-react";
import { Button } from "./ui/button";

/**
 * Error boundaries.
 *
 * Before this existed, any render-time throw (a malformed API payload, an
 * undefined field, a corrupt localStorage value) unmounted the whole tree and
 * left a blank page with no message and no way back. The app consumes
 * third-party sports feeds, so that is its most likely failure mode.
 *
 * Two layers:
 *   <ErrorBoundary>        — outermost, catches a failure of the shell itself.
 *   <RouteErrorBoundary>   — one per route, so a crashed page keeps the header,
 *                            navigation and footer usable.
 *
 * Rendering intentionally stays dependency-light (no app contexts) — a fallback
 * that itself needs providers is a fallback that can fail.
 */

interface ErrorBoundaryProps {
  children: React.ReactNode;
  /**
   * Clears the error whenever this value changes. `RouteErrorBoundary` passes
   * the pathname so navigating away from a broken page recovers automatically.
   */
  resetKey?: unknown;
  /** Compact card, for wrapping one section rather than a whole page. */
  compact?: boolean;
  /** Identifies the failed area in the fallback copy, e.g. "live scores". */
  label?: string;
}

interface ErrorBoundaryState {
  error: Error | null;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps) {
    if (this.state.error && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ error: null });
    }
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    // Surface it for debugging. If an error reporter is ever added (see
    // UPGRADE_IDEAS.md §3.2), this is the hook to call it from.
    console.error("Unhandled UI error:", error, info.componentStack);
  }

  private reset = () => this.setState({ error: null });

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;

    const { compact = false, label } = this.props;
    const area = label ? `the ${label} section` : "this page";

    if (compact) {
      return (
        <div
          role="alert"
          className="rounded-lg border border-border bg-card p-4 text-left"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" aria-hidden="true" />
            <div className="min-w-0 space-y-2">
              <p className="text-sm font-semibold text-foreground">
                Couldn&apos;t load {area}
              </p>
              <p className="text-xs text-text-secondary">
                Something went wrong displaying this data. The rest of the page still works.
              </p>
              <button
                type="button"
                onClick={this.reset}
                className="text-xs font-medium text-accent underline-offset-2 hover:underline"
              >
                Try again
              </button>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="flex min-h-[60vh] items-center justify-center p-6">
        <div role="alert" className="w-full max-w-lg space-y-4 rounded-xl border border-border bg-card p-6 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-destructive/10">
            <AlertTriangle className="h-6 w-6 text-destructive" aria-hidden="true" />
          </div>

          <div className="space-y-2">
            <h1 className="section-title text-xl text-foreground">Something went wrong</h1>
            <p className="text-sm text-text-secondary">
              We couldn&apos;t display {area}. This is usually temporary — try again, and if it
              keeps happening let us know.
            </p>
          </div>

          {import.meta.env.DEV && (
            <pre className="max-h-40 overflow-auto rounded-lg border border-border bg-background p-3 text-left text-xs text-text-secondary">
              {error.message}
            </pre>
          )}

          <div className="flex flex-wrap items-center justify-center gap-2">
            <Button onClick={this.reset} size="sm">
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Try again
            </Button>
            <Button variant="outline" size="sm" onClick={() => window.location.reload()}>
              Reload page
            </Button>
            <Button variant="ghost" size="sm" asChild>
              <a href="/">
                <Home className="h-4 w-4" aria-hidden="true" />
                Go to live scores
              </a>
            </Button>
          </div>
        </div>
      </div>
    );
  }
}

/**
 * Per-route boundary. Resets when the pathname changes, so navigating away from
 * a page that crashed recovers without a full reload.
 */
export function RouteErrorBoundary({
  children,
  label,
}: {
  children: React.ReactNode;
  label?: string;
}) {
  const { pathname } = useLocation();
  return (
    <ErrorBoundary resetKey={pathname} label={label}>
      {children}
    </ErrorBoundary>
  );
}

export default ErrorBoundary;
