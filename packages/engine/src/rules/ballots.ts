import { EngineError } from '../domain/errors.js';
import { isRoute, isSeat, ROUTES, type Route, type Seat, type Triple } from '../domain/types.js';
import { MAX_ATTEMPTS, MIN_BALLOTS } from './constants.js';

export interface Ballot {
  readonly route: Route;
  /** Starts at 1 and increases with each accepted change. */
  readonly revision: number;
  readonly acceptedAt: number;
}

/** Sealed ballots for one round attempt. Server only: never send it to a client. */
export interface BallotBox {
  readonly phaseId: string;
  /** Server time in milliseconds, or null in untimed mode. */
  readonly deadline: number | null;
  readonly ballots: Readonly<Partial<Record<Seat, Ballot>>>;
}

/** `seat` must come from the authenticated session; the rest is client input. */
export interface BallotSubmission {
  readonly seat: Seat;
  readonly phaseId: string;
  readonly route: unknown;
  /** Revision the player last saw; 0 before their first ballot. */
  readonly expectedRevision: number;
}

export type BallotRejection =
  | 'invalid-seat'
  | 'stale-phase'
  | 'deadline-passed'
  | 'invalid-route'
  | 'revision-conflict';

export type CastResult =
  | { readonly ok: true; readonly box: BallotBox; readonly ballot: Ballot }
  | { readonly ok: false; readonly reason: BallotRejection; readonly current?: Ballot };

export function openBallotBox(phaseId: string, deadline: number | null): BallotBox {
  if (deadline !== null && !Number.isFinite(deadline)) {
    throw new EngineError('invalid-ballot', 'Deadline must be a finite time or null');
  }
  return { phaseId, deadline, ballots: {} };
}

/** `now` is server time. Client timestamps are never accepted. */
export function castBallot(box: BallotBox, submission: BallotSubmission, now: number): CastResult {
  if (!Number.isFinite(now)) throw new EngineError('invalid-ballot', 'Server time must be finite');
  const { seat, phaseId, route, expectedRevision } = submission;

  if (!isSeat(seat)) return { ok: false, reason: 'invalid-seat' };
  if (phaseId !== box.phaseId) return { ok: false, reason: 'stale-phase' };
  if (box.deadline !== null && now >= box.deadline) return { ok: false, reason: 'deadline-passed' };
  if (!isRoute(route)) return { ok: false, reason: 'invalid-route' };

  const current = box.ballots[seat];
  if (expectedRevision !== (current?.revision ?? 0)) {
    return { ok: false, reason: 'revision-conflict', ...(current ? { current } : {}) };
  }

  const ballot: Ballot = { route, revision: expectedRevision + 1, acceptedAt: now };
  return { ok: true, ballot, box: { ...box, ballots: { ...box.ballots, [seat]: ballot } } };
}

/** At most one route per seat, so a seat cannot be counted twice. */
export type FinalRoutes = Readonly<Partial<Record<Seat, Route>>>;

export function finalRoutes(box: BallotBox): FinalRoutes {
  return Object.fromEntries(
    Object.entries(box.ballots).map(([seat, ballot]) => [seat, ballot.route]),
  );
}

export type Tally = Readonly<Record<Route, number>>;

export type Resolution =
  | { readonly status: 'decided'; readonly route: Route; readonly tally: Tally; readonly tied: boolean }
  | { readonly status: 'replay'; readonly ballotCount: number }
  | { readonly status: 'unranked'; readonly ballotCount: number };

/** The result depends only on the counts and `priority`, never on submission order. */
export function resolveBallots(
  routes: FinalRoutes,
  priority: Triple<Route>,
  attempt: number,
): Resolution {
  if (!Number.isInteger(attempt) || attempt < 1 || attempt > MAX_ATTEMPTS) {
    throw new EngineError('invalid-ballot', `Attempt must be 1 to ${MAX_ATTEMPTS}`);
  }
  const tally: Record<Route, number> = Object.fromEntries(
    ROUTES.map((route) => [route, 0]),
  ) as Record<Route, number>;

  const entries = Object.entries(routes);
  for (const [seat, route] of entries) {
    if (!isSeat(Number(seat)) || !isRoute(route)) {
      throw new EngineError('invalid-ballot', 'Unknown seat or route');
    }
    tally[route] += 1;
  }

  if (entries.length < MIN_BALLOTS) {
    const status = attempt < MAX_ATTEMPTS ? 'replay' : 'unranked';
    return { status, ballotCount: entries.length };
  }

  const best = Math.max(...Object.values(tally));
  const leaders = priority.filter((route) => tally[route] === best);
  return { status: 'decided', route: leaders[0]!, tally, tied: leaders.length > 1 };
}
