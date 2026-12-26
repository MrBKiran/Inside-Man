import { describe, expect, it } from 'vitest';
import {
  castBallot,
  EngineError,
  finalRoutes,
  openBallotBox,
  resolveBallots,
  type BallotBox,
  type BallotSubmission,
  type Route,
  type Seat,
} from '../src/index.js';
import { unanimous, votes } from './helpers.js';

const PRIORITY = ['Amber', 'Blue', 'Cedar'] as const;
const open = () => openBallotBox('phase-1', 1_000);

const submission = (change: Partial<BallotSubmission> = {}): BallotSubmission => ({
  seat: 1,
  phaseId: 'phase-1',
  route: 'Cedar',
  expectedRevision: 0,
  ...change,
});

function cast(box: BallotBox, change: Partial<BallotSubmission> = {}, now = 10): BallotBox {
  const result = castBallot(box, submission(change), now);
  if (!result.ok) throw new Error(result.reason);
  return result.box;
}

describe('casting sealed ballots', () => {
  it('counts only the last committed revision of a seat', () => {
    let box = cast(open());
    box = cast(box, { route: 'Blue', expectedRevision: 1 });
    expect(finalRoutes(box)).toEqual({ 1: 'Blue' });
    expect(box.ballots[1]?.revision).toBe(2);
  });

  it('lets one of two edits from the same revision win', () => {
    const box = cast(cast(open()), { route: 'Blue', expectedRevision: 1 });
    expect(castBallot(box, submission({ route: 'Amber', expectedRevision: 1 }), 20)).toEqual({
      ok: false,
      reason: 'revision-conflict',
      current: box.ballots[1],
    });
  });

  it('does not change the box it was given', () => {
    const box = open();
    cast(box);
    expect(box.ballots).toEqual({});
  });

  it('accepts a ballot just before the deadline', () => {
    expect(castBallot(open(), submission(), 999).ok).toBe(true);
  });

  it.each([1_000, 1_001])('treats a ballot at time %d as late', (now) => {
    expect(castBallot(open(), submission(), now)).toEqual({ ok: false, reason: 'deadline-passed' });
  });

  it('has no deadline in untimed mode', () => {
    const box = openBallotBox('phase-1', null);
    expect(castBallot(box, submission(), Number.MAX_SAFE_INTEGER).ok).toBe(true);
  });

  it.each<[string, Partial<BallotSubmission>, string]>([
    ['an old phase', { phaseId: 'phase-0' }, 'stale-phase'],
    ['an unknown route', { route: 'Delta' }, 'invalid-route'],
    ['a non-string route', { route: 2 }, 'invalid-route'],
    ['seat zero', { seat: 0 as Seat }, 'invalid-seat'],
    ['seat six', { seat: 6 as Seat }, 'invalid-seat'],
    ['a future revision', { expectedRevision: 4 }, 'revision-conflict'],
  ])('rejects %s', (_label, change, reason) => {
    expect(castBallot(open(), submission(change), 10)).toEqual({ ok: false, reason });
  });

  it('refuses non-finite times', () => {
    expect(() => castBallot(open(), submission(), Number.NaN)).toThrow(EngineError);
    expect(() => openBallotBox('phase-1', Number.NaN)).toThrow(EngineError);
  });
});

function permutations<T>(items: readonly T[]): T[][] {
  if (items.length <= 1) return [[...items]];
  return items.flatMap((item, i) =>
    permutations([...items.slice(0, i), ...items.slice(i + 1)]).map((rest) => [item, ...rest]),
  );
}

describe('resolving ballots', () => {
  it('breaks a 2-1-2 tie by priority in every submission order', () => {
    const entries: [Seat, Route][] = [
      [1, 'Cedar'],
      [2, 'Cedar'],
      [3, 'Blue'],
      [4, 'Amber'],
      [5, 'Amber'],
    ];
    for (const order of permutations(entries)) {
      let box = openBallotBox('phase-1', null);
      for (const [seat, route] of order) box = cast(box, { seat, route });
      expect(resolveBallots(finalRoutes(box), PRIORITY, 1)).toEqual({
        status: 'decided',
        route: 'Amber',
        tally: { Amber: 2, Blue: 1, Cedar: 2 },
        tied: true,
      });
    }
  });

  it.each<[Route[], Route, boolean]>([
    [['Cedar', 'Blue', 'Amber'], 'Amber', true],
    [['Cedar', 'Cedar', 'Blue', 'Blue'], 'Blue', true],
    [['Cedar', 'Cedar', 'Cedar', 'Amber', 'Amber'], 'Cedar', false],
    [['Blue', 'Blue', 'Blue', 'Blue', 'Blue'], 'Blue', false],
  ])('resolves %j to %s', (routes, route, tied) => {
    expect(resolveBallots(votes(...routes), PRIORITY, 1)).toMatchObject({ route, tied });
  });

  it('follows whatever priority the mission declares', () => {
    const result = resolveBallots(votes('Amber', 'Blue', 'Cedar'), ['Cedar', 'Blue', 'Amber'], 1);
    expect(result).toMatchObject({ route: 'Cedar' });
  });

  it.each([0, 1, 2])('asks for a replay, then ends unranked, with %i ballots', (count) => {
    const routes = votes(...(['Cedar', 'Cedar'] as Route[]).slice(0, count));
    expect(resolveBallots(routes, PRIORITY, 1)).toEqual({ status: 'replay', ballotCount: count });
    expect(resolveBallots(routes, PRIORITY, 2)).toEqual({ status: 'unranked', ballotCount: count });
  });

  it.each([0, 3, 1.5])('rejects attempt %d', (attempt) => {
    expect(() => resolveBallots(unanimous('Blue'), PRIORITY, attempt)).toThrow(EngineError);
  });

  it('rejects ballots from unknown seats or for unknown routes', () => {
    expect(() => resolveBallots({ 9: 'Blue' } as never, PRIORITY, 1)).toThrow(EngineError);
    expect(() => resolveBallots({ 1: 'Delta' } as never, PRIORITY, 1)).toThrow(EngineError);
  });
});
