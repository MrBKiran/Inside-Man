import { describe, expect, it } from 'vitest';
import { scoreRound, scoreTeam, SEATS, totalScores, type Seat } from '../src/index.js';
import { ORDERED_PAIRS } from './helpers.js';

function playerTotals(outcomes: boolean[], first: Seat, second: Seat) {
  return totalScores(outcomes.map((ok, i) => scoreRound(ok, i < 2 ? first : second)));
}

const ALL_OUTCOMES = Array.from({ length: 16 }, (_, mask) =>
  [0, 1, 2, 3].map((bit) => Boolean(mask & (1 << bit))),
);

describe('round scoring', () => {
  it('gives loyal seats a point and the insider nothing when the route is right', () => {
    expect(scoreRound(true, 2).map((s) => [s.earned, s.available])).toEqual([
      [1, 1],
      [0, 2],
      [1, 1],
      [1, 1],
      [1, 1],
    ]);
  });

  it('gives the insider two points and loyal seats nothing when the route is wrong', () => {
    expect(scoreRound(false, 2).map((s) => [s.earned, s.available])).toEqual([
      [0, 1],
      [2, 2],
      [0, 1],
      [0, 1],
      [0, 1],
    ]);
  });
});

describe.each(ORDERED_PAIRS)('insiders %i then %i', (first, second) => {
  const isInsider = (seat: Seat) => seat === first || seat === second;

  it('scores 2/6 for either insider and 4/4 otherwise when all four routes are correct', () => {
    for (const row of playerTotals([true, true, true, true], first, second)) {
      const [earned, available] = isInsider(row.seat) ? [2, 6] : [4, 4];
      expect(row).toEqual({ seat: row.seat, earned, available, ratio: earned / available });
    }
  });

  it('scores 4/6 for either insider and 0/4 otherwise when all four routes are wrong', () => {
    for (const row of playerTotals([false, false, false, false], first, second)) {
      expect([row.earned, row.available]).toEqual(isInsider(row.seat) ? [4, 6] : [0, 4]);
    }
  });

  it('matches the scoring rules for all sixteen outcome patterns', () => {
    for (const outcomes of ALL_OUTCOMES) {
      for (const row of playerTotals(outcomes, first, second)) {
        let earned = 0;
        let available = 0;
        outcomes.forEach((correct, i) => {
          const insider = row.seat === (i < 2 ? first : second);
          available += insider ? 2 : 1;
          if (insider && !correct) earned += 2;
          if (!insider && correct) earned += 1;
        });
        expect([row.earned, row.available]).toEqual([earned, available]);
      }
    }
  });
});

describe('totals and team result', () => {
  it('has no ratio when no round was resolved', () => {
    expect(totalScores([])).toEqual(
      SEATS.map((seat) => ({ seat, earned: 0, available: 0, ratio: null })),
    );
  });

  it('counts only resolved rounds', () => {
    const [seatOne] = totalScores([scoreRound(true, 5)]);
    expect(seatOne).toEqual({ seat: 1, earned: 1, available: 1, ratio: 1 });
  });

  it.each<[boolean[], number, boolean]>([
    [[false, false, false, false], 0, false],
    [[true, false, true, false], 2, false],
    [[true, true, false, true], 3, true],
    [[true, true, true, true], 4, true],
  ])('%j gives %i correct routes, rescued %s', (outcomes, correctRoutes, rescued) => {
    expect(scoreTeam(outcomes)).toEqual({ correctRoutes, rescued });
  });
});
