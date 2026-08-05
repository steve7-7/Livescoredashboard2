import React from 'react';

interface PageContainerProps {
  children: React.ReactNode;
  className?: string;
}

/** Standard page wrapper: centered max-width column with vertical padding. */
export function PageContainer({ children, className = '' }: PageContainerProps) {
  return <div className={`mx-auto max-w-7xl px-4 py-8 sm:px-6 ${className}`}>{children}</div>;
}
