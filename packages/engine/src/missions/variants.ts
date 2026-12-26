import type { Mission, Round, Triple } from '../domain/types.js';
import { NIGHT_FERRY } from './nightFerry.js';
import { assertMission, type ValidatedMission } from './validate.js';

/** Moves each route's clue data to the next label: Amber to Blue, Blue to Cedar, Cedar to Amber. */
function rotate<T>([first, second, third]: Triple<T>): Triple<T> {
  return [third, first, second];
}

export function rotateRouteData(mission: Mission): Mission {
  return {
    ...mission,
    rounds: mission.rounds.map((round) => ({
      ...round,
      prefixes: rotate(round.prefixes),
      costs: rotate(round.costs),
      minutes: rotate(round.minutes),
    })),
  };
}

/** Variant C: round one gets one more unit of budget and a tighter time limit. */
function retuneRoundOne(mission: Mission): Mission {
  const change: Partial<Round> = { budget: 8, limit: 10, power: { energy: 10, reserve: 2 } };
  return {
    ...mission,
    rounds: mission.rounds.map((round, index) => (index === 0 ? { ...round, ...change } : round)),
  };
}

export const VARIANT_IDS = ['A', 'B', 'C'] as const;
export type VariantId = (typeof VARIANT_IDS)[number];

/** Every variant is validated when this module loads, so a broken deck cannot be served. */
export const NIGHT_FERRY_VARIANTS: Readonly<Record<VariantId, ValidatedMission>> = Object.freeze({
  A: assertMission(NIGHT_FERRY),
  B: assertMission(rotateRouteData(NIGHT_FERRY)),
  C: assertMission(retuneRoundOne(NIGHT_FERRY)),
});
