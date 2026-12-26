export const ROUND_COUNT = 4;
/** The handoff happens once this many rounds have resolved. */
export const ROUNDS_PER_HALF = 2;
export const MIN_BALLOTS = 3;
export const MAX_ATTEMPTS = 2;
export const SUCCESSES_TO_RESCUE = 3;

export const PHASE_SECONDS = {
  briefing: 20,
  discussion: 120,
  ballot: 30,
  result: 15,
  handoff: 30,
} as const;
