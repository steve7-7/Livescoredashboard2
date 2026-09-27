import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import Advertise from './Advertise';
import Careers from './Careers';
import Contact from './Contact';
import About from './About';
import PrivacyPolicy from './PrivacyPolicy';
import TermsOfService from './TermsOfService';
import CookiePolicy from './CookiePolicy';
import AccessibilityStatement from './AccessibilityStatement';

afterEach(cleanup);

describe('public information pages', () => {
  it('does not advertise made-up audience figures, apps or a dead contact button', () => {
    render(<MemoryRouter><Advertise /></MemoryRouter>);
    expect(screen.getByText(/don't publish unverified audience/)).toBeTruthy();
    expect(screen.queryByText(/10M\+|50M\+|95%|dedicated iOS/i)).toBeNull();
    expect(screen.getByRole('link', { name: 'Contact us about advertising' }).getAttribute('href')).toBe('/contact');
  });

  it('does not list placeholder jobs with inert application buttons', () => {
    render(<Careers />);
    expect(screen.getByText('No verified open positions')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /apply now|send your resume/i })).toBeNull();
    expect(screen.queryByText('Senior Full Stack Developer')).toBeNull();
  });

  it('shows the actual support address, without a placeholder phone or office', () => {
    render(<MemoryRouter><Contact /></MemoryRouter>);
    expect(screen.getByRole('link', { name: 'support@scorehub.app' }).getAttribute('href')).toBe('mailto:support@scorehub.app');
    expect(screen.queryByText(/555|Sports Avenue|New York, NY 10001/)).toBeNull();
  });
});

describe('about and policy pages', () => {
  const pages: Array<[string, React.ReactElement]> = [
    ['About', <About key="about" />],
    ['PrivacyPolicy', <PrivacyPolicy key="privacy" />],
    ['TermsOfService', <TermsOfService key="terms" />],
    ['CookiePolicy', <CookiePolicy key="cookies" />],
    ['AccessibilityStatement', <AccessibilityStatement key="a11y" />],
  ];

  it('use the real support address and never placeholder contact details', () => {
    for (const [name, page] of pages) {
      render(<MemoryRouter>{page}</MemoryRouter>);
      const mailto = document.querySelector('a[href="mailto:support@scorehub.app"]');
      expect(mailto, `${name} is missing the real support address`).toBeTruthy();
      expect(
        screen.queryByText(/@scorehub\.com|555-|Sports Avenue|New York, NY 10001/),
        `${name} contains placeholder contact details`,
      ).toBeNull();
      cleanup();
    }
  });

  it('keeps the cookie list to storage items that actually exist', () => {
    render(<MemoryRouter><CookiePolicy /></MemoryRouter>);
    // The old template listed invented cookies; the policy now mirrors the
    // real localStorage/sessionStorage keys used in the code.
    expect(screen.queryByText('scorehub_preferences')).toBeNull();
    expect(screen.queryByText('analytics_session')).toBeNull();
    expect(screen.queryByText('notification_consent')).toBeNull();
    expect(screen.getByText(/scorehub_favorite_teams/)).toBeTruthy();
    expect(screen.getByText(/sb-…-auth-token/)).toBeTruthy();
    expect(screen.getAllByText(/Google Analytics 4/).length).toBeGreaterThan(0);
  });

  it('states the betting disclaimer and the 24-hour pass terms honestly', () => {
    render(<MemoryRouter><TermsOfService /></MemoryRouter>);
    expect(screen.getByText(/not betting advice/i)).toBeTruthy();
    expect(screen.getByText(/no outcome is guaranteed/i)).toBeTruthy();
    expect(screen.getByText(/24-hour pass/i)).toBeTruthy();
    expect(screen.getByText(/not auto-renew/i)).toBeTruthy();
  });

  it('does not overstate accessibility conformance', () => {
    render(<MemoryRouter><AccessibilityStatement /></MemoryRouter>);
    expect(screen.getByText(/partially conformant/i)).toBeTruthy();
    expect(screen.getByText(/WCAG.*Level AA/i)).toBeTruthy();
    expect(screen.queryByText(/fully compliant|100% accessible/i)).toBeNull();
  });
});
