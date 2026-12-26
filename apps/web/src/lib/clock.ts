import type { MatchView } from '@inside-man/contracts';

/** How far the server's clock is ahead of this browser's, measured when a view arrives. */
export const clockOffset = (serverTime: string, receivedAt = Date.now()) =>
  Date.parse(serverTime) - receivedAt;

/** Milliseconds left in the phase, or null when it has no deadline. */
export function remainingMs(
  match: Pick<MatchView, 'endsAt' | 'paused'>,
  offset: number,
  now = Date.now(),
): number | null {
  if (match.paused) return match.paused.remainingMs;
  if (!match.endsAt) return null;
  return Math.max(0, Date.parse(match.endsAt) - (now + offset));
}

export function formatClock(ms: number): string {
  const seconds = Math.ceil(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
