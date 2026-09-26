import { describe, expect, it } from 'vitest';
import { isFinishedPrediction, isPendingPrediction } from './predictionStatus';

describe('prediction status helpers', () => {
  it('recognizes settled results and terminal status labels', () => {
    expect(isFinishedPrediction({ result: '2-1' })).toBe(true);
    for (const status of ['won', 'lost', 'win', 'loss', 'expired', 'finished']) {
      expect(isFinishedPrediction({ status })).toBe(true);
    }
  });

  it('treats other prediction statuses as pending', () => {
    expect(isPendingPrediction({ status: 'upcoming' })).toBe(true);
    expect(isPendingPrediction({})).toBe(true);
    expect(isPendingPrediction({ status: 'finished' })).toBe(false);
  });
});
