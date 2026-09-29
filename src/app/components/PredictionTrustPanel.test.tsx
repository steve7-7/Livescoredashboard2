import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import PredictionTrustPanel from './PredictionTrustPanel';

afterEach(() => {
  cleanup();
  window.location.hash = '';
});

function detailsEl() {
  return screen.getByText('How to read ScoreHub predictions').closest('details');
}

describe('PredictionTrustPanel', () => {
  it('keeps the short responsible-use line visible while collapsed', () => {
    render(<PredictionTrustPanel />);
    expect(detailsEl()?.open).toBe(false);
    // The one-line version never hides behind the toggle.
    expect(screen.getByText(/Estimates, not guarantees/)).toBeTruthy();
    expect(screen.getByText('How to read ScoreHub predictions')).toBeTruthy();
  });

  it('expands on toggle and reveals the full methodology and responsible-use copy', () => {
    render(<PredictionTrustPanel compact />);
    fireEvent.click(screen.getByText('How to read ScoreHub predictions'));
    expect(detailsEl()?.open).toBe(true);
    expect(screen.getByText(/Confidence is an estimate, not a probability guarantee/)).toBeTruthy();
    expect(screen.getByText(/no pick is guaranteed and no return is risk-free/)).toBeTruthy();
    expect(document.getElementById('responsible-use')).toBeTruthy();
    expect(document.getElementById('prediction-methodology')).toBeTruthy();
  });

  it('starts open when the URL hash targets the panel anchors', () => {
    window.location.hash = '#responsible-use';
    render(<PredictionTrustPanel />);
    expect(detailsEl()?.open).toBe(true);
  });

  it('ignores unrelated hashes and stays collapsed', () => {
    window.location.hash = '#prediction-board';
    render(<PredictionTrustPanel />);
    expect(detailsEl()?.open).toBe(false);
  });
});
