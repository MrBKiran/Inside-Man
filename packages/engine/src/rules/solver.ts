import { EngineError } from '../domain/errors.js';
import { ROUTE_INDEXES, type Round, type Route, type Triple } from '../domain/types.js';

export type RejectionReason = 'invalid-prefix' | 'over-budget' | 'too-slow';

/** The evidence for or against one route, used by the solver and the debrief. */
export interface RouteAssessment {
  readonly route: Route;
  readonly prefix: string;
  readonly cost: number;
  readonly minutes: number;
  readonly rejections: readonly RejectionReason[];
}

export type Solution =
  | { readonly status: 'solved'; readonly route: Route }
  | { readonly status: 'unsolvable' }
  | { readonly status: 'ambiguous'; readonly routes: readonly Route[] };

export function assessRoutes(round: Round, priority: Triple<Route>): RouteAssessment[] {
  return ROUTE_INDEXES.map((i) => {
    const prefix = round.prefixes[i];
    const cost = round.costs[i];
    const minutes = round.minutes[i];
    const rejections: RejectionReason[] = [];
    if (!round.valid.includes(prefix)) rejections.push('invalid-prefix');
    if (cost > round.budget) rejections.push('over-budget');
    if (minutes > round.limit) rejections.push('too-slow');
    return { route: priority[i], prefix, cost, minutes, rejections };
  });
}

export function solveRound(round: Round, priority: Triple<Route>): Solution {
  const routes = assessRoutes(round, priority)
    .filter((assessment) => assessment.rejections.length === 0)
    .map((assessment) => assessment.route);
  const [first, ...others] = routes;
  if (first === undefined) return { status: 'unsolvable' };
  if (others.length > 0) return { status: 'ambiguous', routes };
  return { status: 'solved', route: first };
}

/** The single correct route. Throws on a deck that validation should have rejected. */
export function correctRoute(round: Round, priority: Triple<Route>): Route {
  const solution = solveRound(round, priority);
  if (solution.status !== 'solved') {
    throw new EngineError('invalid-mission', `Round is ${solution.status}`);
  }
  return solution.route;
}
