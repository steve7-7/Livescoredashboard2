import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import Advertise from './Advertise';
import Careers from './Careers';
import Contact from './Contact';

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
