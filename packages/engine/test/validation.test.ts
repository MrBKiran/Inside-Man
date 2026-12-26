import { describe, expect, it } from 'vitest';
import { assertMission, EngineError, NIGHT_FERRY, parseMission } from '../src/index.js';

type Draft = {
  name: unknown;
  priority: unknown;
  rounds: Record<string, unknown>[];
  [key: string]: unknown;
};

const draft = (): Draft => structuredClone(NIGHT_FERRY) as unknown as Draft;

function issuesFor(mutate: (mission: Draft) => void): string {
  const mission = draft();
  mutate(mission);
  const result = parseMission(mission);
  return result.ok ? '' : result.issues.join('\n');
}

const roundOne = (change: Record<string, unknown>) => (mission: Draft) => {
  Object.assign(mission.rounds[0]!, change);
};

describe('mission validation', () => {
  it('accepts the fixture after a JSON round trip', () => {
    expect(parseMission(JSON.parse(JSON.stringify(NIGHT_FERRY))).ok).toBe(true);
  });

  it.each([null, undefined, 42, 'mission', []])('rejects %j as a mission', (input) => {
    expect(parseMission(input).ok).toBe(false);
  });

  it.each<[string, (mission: Draft) => void, RegExp]>([
    ['two solutions', roundOne({ budget: 9, power: undefined }), /round 1: several routes qualify \(Blue, Cedar\)/],
    ['no solution', roundOne({ budget: 6, power: undefined }), /round 1: no route qualifies/],
    ['blank name', (m) => { m.name = '  '; }, /name is required/],
    ['a repeated priority', (m) => { m.priority = ['Amber', 'Amber', 'Cedar']; }, /priority/],
    ['an unknown route', (m) => { m.priority = ['Amber', 'Blue', 'Delta']; }, /priority/],
    ['three rounds', (m) => { m.rounds.pop(); }, /exactly 4 rounds/],
    ['five rounds', (m) => { m.rounds.push(m.rounds[0]!); }, /exactly 4 rounds/],
    ['a non-object round', (m) => { m.rounds[1] = null as never; }, /round 2: must be an object/],
    ['two prefixes', roundOne({ prefixes: ['K', 'M'] }), /prefixes/],
    ['an empty prefix', roundOne({ prefixes: ['K', '', 'M'] }), /prefixes/],
    ['no valid prefix', roundOne({ valid: [] }), /valid must list/],
    ['a zero cost', roundOne({ costs: [0, 8, 7] }), /costs/],
    ['a fractional budget', roundOne({ budget: 7.5 }), /budget/],
    ['a negative budget', roundOne({ budget: -1 }), /budget/],
    ['text minutes', roundOne({ minutes: [8, '9', 11] }), /minutes/],
    ['a missing limit', roundOne({ limit: undefined }), /limit/],
    ['a sparse cost list', roundOne({ costs: new Array(3) }), /costs/],
    ['power that disagrees with budget', roundOne({ power: { energy: 9, reserve: 1 } }), /energy minus reserve/],
    ['a misspelled field', roundOne({ budjet: 7 }), /unknown field "budjet"/],
    ['a stored answer key', (m) => { m.answers = ['Cedar']; }, /unknown field "answers"/],
  ])('rejects %s', (_label, mutate, message) => {
    expect(issuesFor(mutate)).toMatch(message);
  });

  it('reports every broken round at once', () => {
    const issues = issuesFor((m) => {
      m.rounds[0]!.limit = 0;
      m.rounds[3]!.costs = [];
    });
    expect(issues).toMatch(/round 1/);
    expect(issues).toMatch(/round 4/);
  });

  it('returns a frozen copy that later edits cannot change', () => {
    const source = draft();
    const mission = assertMission(source);
    source.rounds[0]!.budget = 9;
    expect(mission.rounds[0]!.budget).toBe(7);
    expect(Object.isFrozen(mission.rounds[0]!.costs)).toBe(true);
  });

  it('assertMission throws an engine error', () => {
    expect(() => assertMission({})).toThrow(EngineError);
  });
});
