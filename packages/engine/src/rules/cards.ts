/** One job's share of a round's evidence. A player is only ever sent the card for their own job. */
import { EngineError } from '../domain/errors.js';
import { ROUTE_INDEXES, type Job, type Route } from '../domain/types.js';
import { CONSTRAINTS, OBJECTIVE, ROUND_BRIEFINGS } from '../missions/briefing.js';
import type { ValidatedMission } from '../missions/validate.js';

export type EvidenceCard =
  | {
      readonly job: 'communications';
      readonly messages: readonly { readonly route: Route; readonly prefix: string; readonly receivedAt: string }[];
    }
  | { readonly job: 'intelligence'; readonly window: string; readonly validPrefixes: readonly string[] }
  | {
      readonly job: 'systems';
      readonly energy: number;
      readonly reserve: number;
      readonly costs: readonly { readonly route: Route; readonly cost: number }[];
    }
  | {
      readonly job: 'navigation';
      readonly limit: number;
      readonly routes: readonly { readonly route: Route; readonly minutes: number }[];
    }
  | {
      readonly job: 'commander';
      readonly objective: string;
      readonly constraints: readonly string[];
      readonly tiePriority: readonly Route[];
    };

export function buildCard(mission: ValidatedMission, roundNumber: number, job: Job): EvidenceCard {
  const round = mission.rounds[roundNumber - 1];
  const briefing = ROUND_BRIEFINGS[roundNumber - 1];
  if (!round || !briefing) throw new EngineError('invalid-mission', `There is no round ${roundNumber}`);
  const { priority } = mission;

  switch (job) {
    case 'communications':
      return {
        job,
        messages: ROUTE_INDEXES.map((i) => ({
          route: priority[i],
          prefix: round.prefixes[i],
          receivedAt: briefing.receivedAt[i],
        })),
      };
    case 'intelligence':
      return { job, window: briefing.window, validPrefixes: [...round.valid] };
    case 'systems':
      if (!round.power) throw new EngineError('invalid-mission', `Round ${roundNumber} has no power reading`);
      return {
        job,
        energy: round.power.energy,
        reserve: round.power.reserve,
        costs: ROUTE_INDEXES.map((i) => ({ route: priority[i], cost: round.costs[i] })),
      };
    case 'navigation':
      return {
        job,
        limit: round.limit,
        routes: ROUTE_INDEXES.map((i) => ({ route: priority[i], minutes: round.minutes[i] })),
      };
    case 'commander':
      return { job, objective: OBJECTIVE, constraints: [...CONSTRAINTS], tiePriority: [...priority] };
  }
}
