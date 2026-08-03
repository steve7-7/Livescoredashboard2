import React from 'react';

interface SectionHeadingProps {
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  /** Optional action node rendered on the right (e.g. "View All" link). */
  action?: React.ReactNode;
}

/**
 * Editorial section header — display face, uppercase, wide tracking.
 * The single source of truth for section headings across the dashboard.
 */
export function SectionHeading({ title, subtitle, icon, action }: SectionHeadingProps) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h2 className="section-title flex items-center gap-2.5 text-xl text-foreground sm:text-2xl">
          {icon && <span className="text-accent">{icon}</span>}
          {title}
        </h2>
        {subtitle && <p className="mt-1 text-sm text-text-secondary">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}
