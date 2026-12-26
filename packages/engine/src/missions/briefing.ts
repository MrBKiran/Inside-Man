/**
 * Story text shown on evidence cards. None of it affects which route is correct: every radio
 * message is timed inside its round's window, so timing never invalidates one.
 */
import type { Triple } from '../domain/types.js';

export interface RoundBriefing {
  readonly window: string;
  /** When each route's radio message arrived, ordered like the mission's `priority`. */
  readonly receivedAt: Triple<string>;
}

export const OBJECTIVE = 'Bring the stranded research crew out on exactly one route.';

export const CONSTRAINTS: readonly string[] = [
  "The route's radio prefix must be valid for this window.",
  'Its energy cost must fit the spendable budget: available energy minus the reserve.',
  'Its travel time must not exceed the time limit.',
];

export const ROUND_BRIEFINGS: readonly RoundBriefing[] = [
  { window: '21:00 to 21:15', receivedAt: ['21:03', '21:06', '21:11'] },
  { window: '21:15 to 21:30', receivedAt: ['21:22', '21:17', '21:26'] },
  { window: '21:30 to 21:45', receivedAt: ['21:41', '21:34', '21:32'] },
  { window: '21:45 to 22:00', receivedAt: ['21:47', '21:55', '21:51'] },
];
