import { SEATS, type Allegiance, type Seat } from '../domain/types.js';
import { SUCCESSES_TO_RESCUE } from './constants.js';
import { allegianceOf } from './roles.js';

export type ScoreReason = 'route-correct' | 'route-wrong' | 'team-misled' | 'deception-failed';

export interface RoundScore {
  readonly seat: Seat;
  readonly allegiance: Allegiance;
  readonly earned: number;
  readonly available: number;
  readonly reason: ScoreReason;
}

export interface PlayerScore {
  readonly seat: Seat;
  readonly earned: number;
  readonly available: number;
  /** earned / available, or null when no round was resolved. */
  readonly ratio: number | null;
}

export interface TeamScore {
  readonly correctRoutes: number;
  readonly rescued: boolean;
}

/** Five score rows for one resolved round. Secret until the debrief. */
export function scoreRound(correct: boolean, insider: Seat): RoundScore[] {
  return SEATS.map((seat) => {
    const allegiance = allegianceOf(seat, insider);
    if (allegiance === 'insider') {
      return {
        seat,
        allegiance,
        earned: correct ? 0 : 2,
        available: 2,
        reason: correct ? 'deception-failed' : 'team-misled',
      };
    }
    return {
      seat,
      allegiance,
      earned: correct ? 1 : 0,
      available: 1,
      reason: correct ? 'route-correct' : 'route-wrong',
    };
  });
}

export function totalScores(rounds: readonly (readonly RoundScore[])[]): PlayerScore[] {
  const rows = rounds.flat();
  return SEATS.map((seat) => {
    let earned = 0;
    let available = 0;
    for (const row of rows) {
      if (row.seat !== seat) continue;
      earned += row.earned;
      available += row.available;
    }
    return { seat, earned, available, ratio: available === 0 ? null : earned / available };
  });
}

export function scoreTeam(outcomes: readonly boolean[]): TeamScore {
  const correctRoutes = outcomes.filter(Boolean).length;
  return { correctRoutes, rescued: correctRoutes >= SUCCESSES_TO_RESCUE };
}
