import { describe, expect, it } from 'vitest';
import {
  assessRoutes,
  correctRoute,
  EngineError,
  NIGHT_FERRY,
  solveRound,
  type Round,
} from '../src/index.js';

const { priority, rounds } = NIGHT_FERRY;
const roundOne = rounds[0]!;

describe('Night Ferry reference rounds', () => {
  it('produce Cedar, Amber, Blue and Cedar', () => {
    expect(rounds.map((round) => correctRoute(round, priority))).toEqual([
      'Cedar',
      'Amber',
      'Blue',
      'Cedar',
    ]);
  });

  it('round one rejects Amber for its prefix and Blue for its cost', () => {
    expect(assessRoutes(roundOne, priority).map((a) => [a.route, a.rejections])).toEqual([
      ['Amber', ['invalid-prefix']],
      ['Blue', ['over-budget']],
      ['Cedar', []],
    ]);
  });

  it('accepts a route that costs the whole budget and arrives exactly at the limit', () => {
    const cedar = assessRoutes(roundOne, priority)[2]!;
    expect([cedar.cost, roundOne.budget, cedar.minutes, roundOne.limit]).toEqual([7, 7, 11, 11]);
    expect(cedar.rejections).toEqual([]);
  });

  it('finds two solutions when the budget rises to nine', () => {
    const round: Round = { ...roundOne, budget: 9 };
    expect(solveRound(round, priority)).toEqual({ status: 'ambiguous', routes: ['Blue', 'Cedar'] });
    expect(() => correctRoute(round, priority)).toThrow(EngineError);
  });

  it('finds no solution when the budget falls to six', () => {
    const round: Round = { ...roundOne, budget: 6 };
    expect(solveRound(round, priority)).toEqual({ status: 'unsolvable' });
    expect(() => correctRoute(round, priority)).toThrow(EngineError);
  });
});
