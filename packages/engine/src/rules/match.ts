/**
 * The match state machine. Each function returns a new state and leaves the old one untouched.
 * MatchState holds every secret, so it stays on the server; later layers build per-seat views.
 */
import { EngineError } from '../domain/errors.js';
import {
  isSeat,
  SEATS,
  type InsiderAssignment,
  type JobAssignment,
  type Route,
  type Seat,
} from '../domain/types.js';
import type { ValidatedMission } from '../missions/validate.js';
import { resolveBallots, type FinalRoutes, type Tally } from './ballots.js';
import { ROUND_COUNT, ROUNDS_PER_HALF } from './constants.js';
import type { RandomSource } from './random.js';
import { assignJobs, drawInitialInsider, drawReplacementInsider } from './roles.js';
import { scoreRound, scoreTeam, totalScores, type PlayerScore, type RoundScore, type TeamScore } from './scoring.js';
import { assessRoutes, correctRoute, type RouteAssessment } from './solver.js';

export type MatchStatus = 'round-open' | 'replay-pending' | 'handoff' | 'completed' | 'unranked';

export interface RoundResult {
  readonly roundNumber: number;
  readonly attempt: number;
  readonly chosenRoute: Route;
  readonly correctRoute: Route;
  readonly success: boolean;
  readonly tally: Tally;
  readonly tied: boolean;
  readonly scores: readonly RoundScore[];
}

export interface MatchState {
  readonly mission: ValidatedMission;
  readonly jobs: JobAssignment;
  readonly insiders: InsiderAssignment;
  readonly status: MatchStatus;
  /** 1 to 4: the round being played, or about to be. */
  readonly roundNumber: number;
  readonly attempt: number;
  readonly results: readonly RoundResult[];
}

function expectStatus(state: MatchState, ...allowed: MatchStatus[]): void {
  if (!allowed.includes(state.status)) {
    throw new EngineError('illegal-transition', `Not allowed while match is ${state.status}`);
  }
}

export function startMatch(
  mission: ValidatedMission,
  readySeats: readonly Seat[],
  random: RandomSource,
): MatchState {
  const unique = new Set(readySeats.filter(isSeat));
  if (readySeats.length !== SEATS.length || unique.size !== SEATS.length) {
    throw new EngineError('invalid-seats', 'All five seats must be occupied and ready');
  }
  return {
    mission,
    jobs: assignJobs(random),
    insiders: { first: drawInitialInsider(random) },
    status: 'round-open',
    roundNumber: 1,
    attempt: 1,
    results: [],
  };
}

export function currentInsider(state: MatchState): Seat {
  if (state.roundNumber <= ROUNDS_PER_HALF) return state.insiders.first;
  if (state.insiders.second === undefined) {
    throw new EngineError('illegal-transition', 'Handoff has not happened yet');
  }
  return state.insiders.second;
}

/** Closes the open round. Closing twice throws, so points cannot be awarded twice. */
export function closeRound(state: MatchState, routes: FinalRoutes): MatchState {
  expectStatus(state, 'round-open');
  const { mission, roundNumber, attempt } = state;
  const resolution = resolveBallots(routes, mission.priority, attempt);

  if (resolution.status === 'replay') return { ...state, status: 'replay-pending' };
  if (resolution.status === 'unranked') return { ...state, status: 'unranked' };

  const answer = correctRoute(mission.rounds[roundNumber - 1]!, mission.priority);
  const success = resolution.route === answer;
  const result: RoundResult = {
    roundNumber,
    attempt,
    chosenRoute: resolution.route,
    correctRoute: answer,
    success,
    tally: resolution.tally,
    tied: resolution.tied,
    scores: scoreRound(success, currentInsider(state)),
  };
  const results = [...state.results, result];

  if (roundNumber === ROUND_COUNT) return { ...state, results, status: 'completed' };
  return {
    ...state,
    results,
    roundNumber: roundNumber + 1,
    attempt: 1,
    status: roundNumber === ROUNDS_PER_HALF ? 'handoff' : 'round-open',
  };
}

export function startReplay(state: MatchState): MatchState {
  expectStatus(state, 'replay-pending');
  return { ...state, status: 'round-open', attempt: state.attempt + 1 };
}

/** Draws the second insider exactly once. Persist the result before briefing anyone. */
export function performHandoff(state: MatchState, random: RandomSource): MatchState {
  expectStatus(state, 'handoff');
  const second = drawReplacementInsider(state.insiders.first, random);
  return { ...state, insiders: { ...state.insiders, second }, status: 'round-open' };
}

export interface Debrief {
  readonly ranked: boolean;
  readonly jobs: JobAssignment;
  readonly insiders: InsiderAssignment;
  readonly rounds: readonly (RoundResult & { readonly evidence: readonly RouteAssessment[] })[];
  readonly players: readonly PlayerScore[];
  /** Null when the match ended unranked. */
  readonly team: TeamScore | null;
}

/** The first point at which assignments, answers and scores may leave the server. */
export function buildDebrief(state: MatchState): Debrief {
  expectStatus(state, 'completed', 'unranked');
  const { mission, results } = state;
  const ranked = state.status === 'completed';
  return {
    ranked,
    jobs: state.jobs,
    insiders: state.insiders,
    rounds: results.map((result) => ({
      ...result,
      evidence: assessRoutes(mission.rounds[result.roundNumber - 1]!, mission.priority),
    })),
    players: totalScores(results.map((result) => result.scores)),
    team: ranked ? scoreTeam(results.map((result) => result.success)) : null,
  };
}
