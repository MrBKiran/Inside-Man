import { describe, expect, it } from 'vitest';
import {
  buildDebrief,
  closeRound,
  currentInsider,
  EngineError,
  NIGHT_FERRY_VARIANTS,
  performHandoff,
  PHASE_SECONDS,
  ROUTES,
  SEATS,
  startMatch,
  startReplay,
  VARIANT_IDS,
  type MatchState,
  type Route,
  type Seat,
} from '../src/index.js';
import { ORDERED_PAIRS, scripted, seeded, unanimous, votes } from './helpers.js';

const mission = NIGHT_FERRY_VARIANTS.A;
const ANSWERS: Route[] = ['Cedar', 'Amber', 'Blue', 'Cedar'];
const start = (seed = 1) => startMatch(mission, SEATS, seeded(seed));

/** Plays the rounds in `routes`, performing the handoff when due. */
function play(state: MatchState, routes: Route[]): MatchState {
  return routes.reduce((match, route) => {
    const ready = match.status === 'handoff' ? performHandoff(match, seeded(2)) : match;
    return closeRound(ready, unanimous(route));
  }, state);
}

describe('starting a match', () => {
  it.each<[string, Seat[]]>([
    ['four seats', [1, 2, 3, 4]],
    ['a repeated seat', [1, 2, 3, 4, 4]],
    ['six entries', [1, 2, 3, 4, 5, 5]],
    ['an unknown seat', [1, 2, 3, 4, 6 as Seat]],
  ])('refuses %s', (_label, seats) => {
    expect(() => startMatch(mission, seats, seeded(1))).toThrow(EngineError);
  });

  it('opens round one with one insider and no second yet', () => {
    const state = start();
    expect(state).toMatchObject({ status: 'round-open', roundNumber: 1, attempt: 1, results: [] });
    expect(state.insiders.second).toBeUndefined();
  });
});

describe('match flow', () => {
  it.each(ORDERED_PAIRS)('keeps insider %i for rounds 1-2 and %i for rounds 3-4', (first, second) => {
    const jobDraws = [0, 0, 0, 0];
    let state = startMatch(mission, SEATS, scripted(...jobDraws, first - 1));
    state = play(state, ANSWERS.slice(0, 2));
    expect(state.status).toBe('handoff');

    const replacement = SEATS.filter((seat) => seat !== first).indexOf(second);
    state = performHandoff(state, scripted(replacement));
    expect(currentInsider(state)).toBe(second);
    state = play(state, ANSWERS.slice(2));

    const debrief = buildDebrief(state);
    expect(debrief.insiders).toEqual({ first, second });
    for (const player of debrief.players) {
      const wasInsider = player.seat === first || player.seat === second;
      expect([player.earned, player.available]).toEqual(wasInsider ? [2, 6] : [4, 4]);
    }
    expect(debrief.team).toEqual({ correctRoutes: 4, rescued: true });
  });

  it('hands off only after round two, and only once', () => {
    let state = start();
    expect(() => performHandoff(state, seeded(3))).toThrow(EngineError);
    state = closeRound(state, unanimous('Cedar'));
    expect(state.status).toBe('round-open');
    state = closeRound(state, unanimous('Amber'));
    expect(() => closeRound(state, unanimous('Blue'))).toThrow(EngineError);
    expect(() => currentInsider(state)).toThrow(EngineError);
    state = performHandoff(state, seeded(3));
    expect(() => performHandoff(state, seeded(4))).toThrow(EngineError);
  });

  it('replays a round without points when fewer than three seats vote', () => {
    let state = closeRound(start(), votes('Cedar', 'Cedar'));
    expect(state).toMatchObject({ status: 'replay-pending', roundNumber: 1, results: [] });
    expect(() => closeRound(state, unanimous('Cedar'))).toThrow(EngineError);

    state = startReplay(state);
    expect(state).toMatchObject({ status: 'round-open', attempt: 2 });
    state = closeRound(state, votes('Cedar', 'Cedar', 'Cedar'));
    expect(state).toMatchObject({ roundNumber: 2, attempt: 1 });
    expect(state.results).toHaveLength(1);
    expect(state.results[0]).toMatchObject({ roundNumber: 1, attempt: 2, success: true });
  });

  it('gives each round its own replay', () => {
    let state = closeRound(startReplay(closeRound(start(), {})), unanimous('Cedar'));
    state = closeRound(state, {});
    expect(state.status).toBe('replay-pending');
  });

  it('ends unranked after a second failed quorum', () => {
    let state = closeRound(start(), unanimous('Cedar'));
    state = closeRound(startReplay(closeRound(state, {})), votes('Amber'));
    expect(state.status).toBe('unranked');

    const debrief = buildDebrief(state);
    expect(debrief).toMatchObject({ ranked: false, team: null });
    expect(debrief.rounds).toHaveLength(1);
    expect(() => closeRound(state, unanimous('Amber'))).toThrow(EngineError);
    expect(() => startReplay(state)).toThrow(EngineError);
  });

  it('cannot close a finished match again, so points are never doubled', () => {
    const state = play(start(), ANSWERS);
    expect(state.status).toBe('completed');
    expect(() => closeRound(state, unanimous('Cedar'))).toThrow(EngineError);
    expect(state.results).toHaveLength(4);
  });

  it('keeps the debrief sealed until the match is over', () => {
    for (const rounds of [[], ANSWERS.slice(0, 1), ANSWERS.slice(0, 2), ANSWERS.slice(0, 3)]) {
      expect(() => buildDebrief(play(start(), rounds))).toThrow(EngineError);
    }
  });

  it('explains every round with the evidence for each route', () => {
    const debrief = buildDebrief(play(start(), ['Amber', 'Amber', 'Amber', 'Amber']));
    expect(debrief.rounds.map((r) => r.correctRoute)).toEqual(ANSWERS);
    expect(debrief.rounds.map((r) => r.success)).toEqual([false, true, false, false]);
    expect(debrief.team).toEqual({ correctRoutes: 1, rescued: false });
    for (const round of debrief.rounds) {
      expect(round.evidence.filter((e) => e.rejections.length === 0)).toEqual([
        expect.objectContaining({ route: round.correctRoute }),
      ]);
    }
  });
});

describe('deterministic simulation', () => {
  function simulate(seed: number): MatchState {
    const random = seeded(seed);
    const variant = VARIANT_IDS[random.nextInt(VARIANT_IDS.length)]!;
    let state = startMatch(NIGHT_FERRY_VARIANTS[variant], SEATS, random);
    for (let step = 0; step < 20; step += 1) {
      if (state.status === 'completed' || state.status === 'unranked') return state;
      if (state.status === 'handoff') state = performHandoff(state, random);
      else if (state.status === 'replay-pending') state = startReplay(state);
      else {
        const voters = SEATS.filter(() => random.nextInt(4) > 0);
        const routes = Object.fromEntries(voters.map((s) => [s, ROUTES[random.nextInt(3)]!]));
        state = closeRound(state, routes);
      }
    }
    throw new Error(`seed ${seed} never finished`);
  }

  it('keeps every invariant across 2000 random matches', () => {
    const outcomes = new Set<string>();
    for (let seed = 0; seed < 2000; seed += 1) {
      const state = simulate(seed);
      outcomes.add(state.status);
      const { insiders, results } = state;
      expect(insiders.first).not.toBe(insiders.second);
      expect(results.map((r) => r.roundNumber)).toEqual(results.map((_, i) => i + 1));
      if (state.status === 'completed') expect(results).toHaveLength(4);
      for (const result of results) {
        const insiderScores = result.scores.filter((s) => s.allegiance === 'insider');
        expect(insiderScores.map((s) => s.seat)).toEqual([
          result.roundNumber <= 2 ? insiders.first : insiders.second,
        ]);
      }
    }
    expect([...outcomes].sort()).toEqual(['completed', 'unranked']);
  });

  it('gives the same match for the same seed', () => {
    expect(simulate(42)).toEqual(simulate(42));
  });
});

describe('timing', () => {
  it('totals 770 seconds for four rounds and the handoff', () => {
    const { briefing, discussion, ballot, result, handoff } = PHASE_SECONDS;
    expect(4 * (briefing + discussion + ballot + result) + handoff).toBe(770);
  });
});
