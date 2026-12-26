import { EngineError } from '../domain/errors.js';
import { isRoute, ROUTES, type Mission, type Round, type Route, type Triple } from '../domain/types.js';
import { ROUND_COUNT } from '../rules/constants.js';
import { solveRound } from '../rules/solver.js';

declare const validated: unique symbol;
/** A mission that passed {@link parseMission}. Matches can only be started from one. */
export type ValidatedMission = Mission & { readonly [validated]: true };

export type MissionParseResult =
  | { readonly ok: true; readonly mission: ValidatedMission }
  | { readonly ok: false; readonly issues: readonly string[] };

const MISSION_KEYS = ['name', 'priority', 'rounds'];
const ROUND_KEYS = ['prefixes', 'valid', 'costs', 'budget', 'minutes', 'limit', 'power'];

type Fields = Record<string, unknown>;

function isObject(value: unknown): value is Fields {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const isText = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0;
const isPositiveInt = (value: unknown): value is number =>
  Number.isSafeInteger(value) && (value as number) > 0;
const isNonNegativeInt = (value: unknown): value is number =>
  Number.isSafeInteger(value) && (value as number) >= 0;

function isTripleOf<T>(value: unknown, guard: (item: unknown) => item is T): value is Triple<T> {
  return Array.isArray(value) && value.length === 3 && [...value].every(guard);
}

function unknownKeys(value: Fields, allowed: readonly string[], where: string): string[] {
  return Object.keys(value)
    .filter((key) => !allowed.includes(key))
    .map((key) => `${where}: unknown field "${key}"`);
}

function parseRound(input: unknown, where: string, issues: string[]): Round | undefined {
  if (!isObject(input)) {
    issues.push(`${where}: must be an object`);
    return undefined;
  }
  const before = issues.length;
  issues.push(...unknownKeys(input, ROUND_KEYS, where));

  const { prefixes, valid, costs, budget, minutes, limit, power } = input;
  if (!isTripleOf(prefixes, isText)) issues.push(`${where}: prefixes must be 3 non-empty strings`);
  if (!Array.isArray(valid) || valid.length === 0 || ![...valid].every(isText)) {
    issues.push(`${where}: valid must list at least one prefix`);
  }
  if (!isTripleOf(costs, isPositiveInt)) issues.push(`${where}: costs must be 3 positive integers`);
  if (!isNonNegativeInt(budget)) issues.push(`${where}: budget must be a non-negative integer`);
  if (!isTripleOf(minutes, isPositiveInt)) {
    issues.push(`${where}: minutes must be 3 positive integers`);
  }
  if (!isPositiveInt(limit)) issues.push(`${where}: limit must be a positive integer`);

  let parsedPower: Round['power'];
  if (power !== undefined) {
    if (!isObject(power) || !isNonNegativeInt(power.energy) || !isNonNegativeInt(power.reserve)) {
      issues.push(`${where}: power needs non-negative integer energy and reserve`);
    } else if (power.energy - power.reserve !== budget) {
      issues.push(`${where}: energy minus reserve must equal budget`);
    } else {
      issues.push(...unknownKeys(power, ['energy', 'reserve'], `${where}.power`));
      parsedPower = Object.freeze({ energy: power.energy, reserve: power.reserve });
    }
  }
  if (issues.length > before) return undefined;

  return Object.freeze({
    prefixes: Object.freeze([...(prefixes as Triple<string>)]) as Triple<string>,
    valid: Object.freeze([...(valid as string[])]),
    costs: Object.freeze([...(costs as Triple<number>)]) as Triple<number>,
    budget: budget as number,
    minutes: Object.freeze([...(minutes as Triple<number>)]) as Triple<number>,
    limit: limit as number,
    ...(parsedPower ? { power: parsedPower } : {}),
  });
}

/** Validates untrusted mission data and returns a frozen copy. */
export function parseMission(input: unknown): MissionParseResult {
  if (!isObject(input)) return { ok: false, issues: ['mission: must be an object'] };

  const issues = unknownKeys(input, MISSION_KEYS, 'mission');
  const { name, priority, rounds } = input;
  if (!isText(name)) issues.push('mission: name is required');

  const priorityOk = isTripleOf(priority, isRoute) && new Set(priority).size === ROUTES.length;
  if (!priorityOk) issues.push(`mission: priority must order ${ROUTES.join(', ')} once each`);

  const parsedRounds: Round[] = [];
  if (!Array.isArray(rounds) || rounds.length !== ROUND_COUNT) {
    issues.push(`mission: exactly ${ROUND_COUNT} rounds are required`);
  } else {
    [...rounds].forEach((raw, index) => {
      const where = `round ${index + 1}`;
      const round = parseRound(raw, where, issues);
      if (!round) return;
      parsedRounds.push(round);
      if (!priorityOk) return;
      const solution = solveRound(round, priority as Triple<Route>);
      if (solution.status === 'unsolvable') issues.push(`${where}: no route qualifies`);
      if (solution.status === 'ambiguous') {
        issues.push(`${where}: several routes qualify (${solution.routes.join(', ')})`);
      }
    });
  }

  if (issues.length > 0) return { ok: false, issues };

  const mission: Mission = Object.freeze({
    name: name as string,
    priority: Object.freeze([...(priority as Triple<Route>)]) as Triple<Route>,
    rounds: Object.freeze(parsedRounds),
  });
  return { ok: true, mission: mission as ValidatedMission };
}

export function assertMission(input: unknown): ValidatedMission {
  const result = parseMission(input);
  if (!result.ok) throw new EngineError('invalid-mission', result.issues.join('; '));
  return result.mission;
}
