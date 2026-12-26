import { describe, expect, it } from 'vitest';
import {
  assessRoutes,
  correctRoute,
  NIGHT_FERRY,
  NIGHT_FERRY_VARIANTS,
  parseMission,
  VARIANT_IDS,
  type RejectionReason,
  type VariantId,
} from '../src/index.js';

const P: RejectionReason = 'invalid-prefix';
const B: RejectionReason = 'over-budget';
const T: RejectionReason = 'too-slow';

/** Independent answer key: why each of Amber, Blue and Cedar is out, per round. */
const EXPECTED: Record<VariantId, { answers: string[]; rejections: RejectionReason[][][] }> = {
  A: {
    answers: ['Cedar', 'Amber', 'Blue', 'Cedar'],
    rejections: [
      [[P], [B], []],
      [[], [B], [T]],
      [[B], [], [T]],
      [[P], [B], []],
    ],
  },
  B: {
    answers: ['Amber', 'Blue', 'Cedar', 'Amber'],
    rejections: [
      [[], [P], [B]],
      [[T], [], [B]],
      [[T], [B], []],
      [[], [P], [B]],
    ],
  },
  C: {
    answers: ['Blue', 'Amber', 'Blue', 'Cedar'],
    rejections: [
      [[P], [], [T]],
      [[], [B], [T]],
      [[B], [], [T]],
      [[P], [B], []],
    ],
  },
};

describe.each(VARIANT_IDS)('variant %s', (id) => {
  const mission = NIGHT_FERRY_VARIANTS[id];
  const expected = EXPECTED[id];

  it('passes validation', () => {
    expect(parseMission(mission).ok).toBe(true);
  });

  it.each([0, 1, 2, 3])('round index %i has the expected unique answer and reasons', (index) => {
    const round = mission.rounds[index]!;
    const assessments = assessRoutes(round, mission.priority);
    expect(assessments.map((a) => a.rejections)).toEqual(expected.rejections[index]);
    expect(correctRoute(round, mission.priority)).toBe(expected.answers[index]);
  });

  it('needs at least two kinds of evidence in every round', () => {
    for (const round of mission.rounds) {
      const kinds = new Set(assessRoutes(round, mission.priority).flatMap((a) => a.rejections));
      expect(kinds.size).toBeGreaterThanOrEqual(2);
    }
  });
});

describe('variant construction', () => {
  it('A is the canonical fixture', () => {
    expect(NIGHT_FERRY_VARIANTS.A).toEqual(NIGHT_FERRY);
  });

  it('B moves every clue to the next route label and keeps the tie order', () => {
    const { A, B: variantB } = NIGHT_FERRY_VARIANTS;
    expect(variantB.priority).toEqual(A.priority);
    A.rounds.forEach((round, r) => {
      const rotated = variantB.rounds[r]!;
      for (const i of [0, 1, 2] as const) {
        const next = ((i + 1) % 3) as 0 | 1 | 2;
        expect(rotated.prefixes[next]).toBe(round.prefixes[i]);
        expect(rotated.costs[next]).toBe(round.costs[i]);
        expect(rotated.minutes[next]).toBe(round.minutes[i]);
      }
    });
  });

  it('C changes only the budget and time limit of round one', () => {
    const { A, C } = NIGHT_FERRY_VARIANTS;
    expect(C.rounds[0]).toEqual({
      ...A.rounds[0]!,
      budget: 8,
      limit: 10,
      power: { energy: 10, reserve: 2 },
    });
    expect(C.rounds.slice(1)).toEqual(A.rounds.slice(1));
  });
});
