import React from 'react';
import { Link } from 'react-router';

const NotFound: React.FC = () => (
  <div className="mx-auto max-w-7xl px-4 py-24 text-center sm:px-6">
    <p className="section-title text-sm text-accent">404</p>
    <h1 className="section-title mt-2 text-4xl text-foreground">Page Not Found</h1>
    <p className="mt-4 text-text-secondary">The page you&apos;re looking for doesn&apos;t exist or has moved.</p>
    <Link
      to="/"
      className="mt-8 inline-block rounded-lg bg-accent px-5 py-2.5 font-semibold text-background transition-opacity hover:opacity-90"
    >
      Back to Live Scores
    </Link>
  </div>
);

export default NotFound;
