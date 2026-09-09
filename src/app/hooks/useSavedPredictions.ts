/**
 * Bookmarked predictions.
 *
 * The implementation moved to `SavedPredictionsContext` so that every consumer
 * shares one state. It used to live in this hook, which gave each caller its
 * own `useState`: `PredictionCard` and `PredictionsList` each mounted an
 * instance, so bookmarking a card wrote localStorage correctly but the
 * "Saved only" filter on the predictions page stayed stale until a reload.
 *
 * This module is kept as the public import path (and the mock target for the
 * existing tests). Consumers must render inside `<SavedPredictionsProvider>`,
 * which App mounts next to AuthProvider and AlertsProvider.
 */
export { useSavedPredictions } from '../context/SavedPredictionsContext';
