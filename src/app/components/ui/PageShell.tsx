import React from 'react';

interface PageShellProps {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}

/**
 * Shared shell for informational pages (About, Contact, Terms, …):
 * consistent page header + constrained editorial prose column.
 */
export function PageShell({ title, subtitle, children }: PageShellProps) {
  return (
    <div className="mx-auto max-w-4xl px-4 py-16 sm:px-6">
      <header className="mb-10 border-b border-border pb-6">
        <h1 className="section-title text-3xl text-foreground sm:text-4xl">{title}</h1>
        {subtitle && <p className="mt-3 text-text-secondary">{subtitle}</p>}
      </header>
      <div className="space-y-8">{children}</div>
    </div>
  );
}
