/**
 * Returns a stable polling interval for React Query.
 * Polling automatically pauses while the tab is hidden via `refetchIntervalInBackground: false`
 * in the global QueryClient defaults — no visibility toggling needed.
 */
export function useVisibilityPolling(intervalMs: number): number {
  return intervalMs;
}
