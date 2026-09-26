type PredictionStatusLike = {
  status?: string | null;
  result?: unknown;
};

export function isFinishedPrediction(prediction: PredictionStatusLike): boolean {
  if (prediction.result) return true;
  const status = (prediction.status || '').toLowerCase();
  return ['won', 'lost', 'win', 'loss', 'expired', 'finished'].includes(status);
}

export function isPendingPrediction(prediction: PredictionStatusLike): boolean {
  return !isFinishedPrediction(prediction);
}
