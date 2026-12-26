import { randomUUID } from 'node:crypto';
import {
  buildDebrief,
  closeRound as resolveRound,
  performHandoff,
  SEATS,
  startMatch as dealMatch,
  NIGHT_FERRY_VARIANTS,
  VARIANT_IDS,
  drawIndex,
  type Route,
  type VariantId,
} from '@inside-man/engine';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import type { Deps } from '../src/services/deps.js';
import { castBallot, startMatch } from '../src/services/gameplay.js';
import { advanceDuePhases, advancePhase, markDone, pauseMatch, resumeMatch } from '../src/services/phases.js';
import { getRoomView } from '../src/services/views.js';
import {
  answer,
  Clock,
  createTestDb,
  describeDb,
  expire,
  fillRoom,
  reach,
  readyAll,
  startedTable,
  stored as storedMatch,
  testRandom,
  type Table,
  type TestDb,
  values,
} from './support.js';

describeDb('match persistence', () => {
  let testDb: TestDb;
  let clock: Clock;
  let deps: Deps;

  beforeAll(async () => {
    testDb = await createTestDb();
  });
  afterAll(async () => testDb.drop());
  beforeEach(() => {
    clock = new Clock();
    deps = { db: testDb.db, now: clock.now, random: testRandom() };
  });

  /** A separate pool and random source, as a restarted or second server would have. */
  const restarted = (): Deps => ({ db: testDb.connect(), now: clock.now, random: testRandom() });

  const stored = (table: Table) => storedMatch(deps, table.roomId);

  async function count(sql: string, params: unknown[]): Promise<number> {
    const { rows } = await testDb.db.query<{ count: number }>(`SELECT count(*)::int AS count ${sql}`, params);
    return rows[0]!.count;
  }

  const vote = (table: Table, seat: number, phaseId: string, route: Route, revision = 0) =>
    castBallot(deps, table.roomId, table.players[seat - 1]!.sessionToken, {
      phaseId,
      route,
      expectedRevision: revision,
      commandId: randomUUID(),
    });

  /** Runs out any phases before the ballot, then has all five vote. */
  async function voteAll(table: Table, route: Route): Promise<string> {
    const { id } = (await reach(deps, clock, table.roomId, 'ballot')).phase;
    for (const seat of SEATS) expect(await vote(table, seat, id, route)).toMatchObject({ accepted: true });
    return id;
  }

  async function resolve(table: Table, route: Route): Promise<string> {
    const phaseId = await voteAll(table, route);
    await expire(deps, clock, table.roomId);
    return phaseId;
  }

  it('refuses to start until five seats are ready, and only the host may start', async () => {
    const table = await fillRoom(deps, 4);
    await readyAll(deps, table);
    const start = (seat: number) =>
      startMatch(deps, table.roomId, table.players[seat - 1]!.sessionToken, { commandId: randomUUID() });
    await expect(start(1)).rejects.toMatchObject({ code: 'not-ready' });
    await expect(start(2)).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('starts one match when the host sends the request twice at once', async () => {
    const table = await fillRoom(deps);
    await readyAll(deps, table);
    const host = table.players[0]!.sessionToken;
    const commandId = randomUUID();
    const other = restarted();
    const results = values(
      await testDb.race(
        table.roomId,
        () => startMatch(deps, table.roomId, host, { commandId }),
        () => startMatch(other, table.roomId, host, { commandId }),
      ),
    );
    expect(results).toEqual([{ started: true }, { started: true }]);
    expect(await count('FROM matches WHERE room_id = $1', [table.roomId])).toBe(1);
  });

  it('two concurrent closes give one result and five score rows', async () => {
    const table = await startedTable(deps);
    const phaseId = await voteAll(table, 'Amber');
    clock.advance(30);

    const other = restarted();
    const outcomes = values(
      await testDb.race(
        table.roomId,
        () => advancePhase(deps, table.roomId, phaseId),
        () => advancePhase(other, table.roomId, phaseId),
      ),
    );

    expect(outcomes.sort()).toEqual(['advanced', 'stale-phase']);
    const { id } = await stored(table);
    expect(await count('FROM round_results WHERE match_id = $1', [id])).toBe(1);
    expect(await count('FROM scores WHERE match_id = $1', [id])).toBe(5);
  });

  it('the database itself refuses a second result for a round', async () => {
    const table = await startedTable(deps);
    await resolve(table, 'Amber');
    const { id } = await stored(table);
    await expect(
      testDb.db.query(
        `INSERT INTO round_results SELECT * FROM round_results WHERE match_id = $1`,
        [id],
      ),
    ).rejects.toMatchObject({ code: '23505' });
  });

  it('plays a whole match across restarts and restores exactly what the rules produce', async () => {
    const table = await startedTable(deps);

    // The same draws, applied to the engine alone, are the expected history.
    const random = testRandom();
    const variant: VariantId = VARIANT_IDS[drawIndex(random, VARIANT_IDS.length)]!;
    let expected = dealMatch(NIGHT_FERRY_VARIANTS[variant], SEATS, random);
    expect((await stored(table)).state).toEqual(expected);

    const phases: string[] = [];
    for (let round = 1; round <= 4; round += 1) {
      const route = answer(variant, round);
      await reach(deps, clock, table.roomId, 'ballot');
      await resolve(table, route);
      expected = resolveRound(expected, Object.fromEntries(SEATS.map((seat) => [seat, route])));
      if (expected.status === 'handoff') expected = performHandoff(expected, random);

      deps = { ...deps, db: testDb.connect() };
      expect((await stored(table)).state).toEqual(expected);

      phases.push(await expire(deps, clock, table.roomId));
      const next = (await stored(table)).phase.name;
      if (next === 'handoff') phases.push(await expire(deps, clock, table.roomId));
    }

    const { state, phase } = await stored(table);
    expect(phases).toEqual(['result', 'result', 'handoff', 'result', 'result']);
    expect(phase.name).toBe('ended');
    expect(await advancePhase(deps, table.roomId, phase.id)).toBe('stale-phase');
    expect(buildDebrief(state)).toEqual(buildDebrief(expected));
    expect(state.insiders.second).not.toBe(state.insiders.first);
    const view = await getRoomView(deps, table.roomId, table.players[0]!.sessionToken);
    expect(view.status).toBe('finished');
    expect(view.match!.debrief).toMatchObject({ ranked: true, team: { correctRoutes: 4, rescued: true } });
  });

  it('gives each phase its own length', async () => {
    const table = await startedTable(deps);
    const lengths: [string, number][] = [];
    for (let step = 0; step < 4; step += 1) {
      const { phase } = await stored(table);
      lengths.push([phase.name, (phase.endsAt!.getTime() - clock.now().getTime()) / 1000]);
      if (phase.name === 'ballot') await voteAll(table, 'Amber');
      await expire(deps, clock, table.roomId);
    }
    expect(lengths).toEqual([
      ['briefing', 20],
      ['discussion', 120],
      ['ballot', 30],
      ['result', 15],
    ]);
  });

  it('will not leave a timed phase early', async () => {
    const table = await startedTable(deps);
    const { id } = (await stored(table)).phase;
    clock.advance(19);
    expect(await advancePhase(deps, table.roomId, id)).toBe('not-due');
    clock.advance(1);
    expect(await advancePhase(deps, table.roomId, id)).toBe('advanced');
    expect(await advancePhase(deps, table.roomId, randomUUID())).toBe('stale-phase');
  });

  it('moves on every overdue room after a restart, one phase at a time', async () => {
    const table = await startedTable(deps);
    clock.advance(3600);
    const other = restarted();
    const fail = (error: unknown) => {
      throw error;
    };
    await advanceDuePhases(other, fail);
    // The next phase gets its full length from now, so an outage does not skip the discussion.
    const { phase } = await stored(table);
    expect(phase.name).toBe('discussion');
    expect(phase.endsAt!.getTime() - clock.now().getTime()).toBe(120_000);
  });

  it('keeps the time left across a pause and refuses what was sent for the old phase', async () => {
    const table = await startedTable(deps);
    const { id } = (await reach(deps, clock, table.roomId, 'ballot')).phase;
    const host = table.players[0]!.sessionToken;
    const command = () => ({ commandId: randomUUID() });
    await expect(
      pauseMatch(deps, table.roomId, table.players[1]!.sessionToken, command()),
    ).rejects.toMatchObject({ code: 'forbidden' });

    clock.advance(12);
    await pauseMatch(deps, table.roomId, host, command());
    clock.advance(600);
    expect(await advancePhase(deps, table.roomId, id)).toBe('paused');
    expect(await vote(table, 2, id, 'Amber')).toMatchObject({ reason: 'stale-phase' });

    await resumeMatch(deps, table.roomId, host, command());
    const { phase } = await stored(table);
    expect(phase.id).not.toBe(id);
    expect(phase.endsAt!.getTime() - clock.now().getTime()).toBe(18_000);
    expect(await vote(table, 2, id, 'Amber')).toMatchObject({ reason: 'stale-phase' });
    expect(await vote(table, 2, phase.id, 'Amber')).toMatchObject({ accepted: true });
  });

  it('moves an untimed room on only when all five are ready, and only after voting', async () => {
    const table = await startedTable(deps, true);
    const done = (seat: number, phaseId: string) =>
      markDone(deps, table.roomId, table.players[seat - 1]!.sessionToken, {
        phaseId,
        commandId: randomUUID(),
      });
    const allDone = async () => {
      const { id } = (await stored(table)).phase;
      for (const seat of SEATS) await done(seat, id);
    };

    const { phase } = await stored(table);
    expect(phase.endsAt).toBeNull();
    clock.advance(3600);
    expect(await advancePhase(deps, table.roomId, phase.id)).toBe('not-due');
    for (const seat of [1, 2, 3, 4]) await done(seat, phase.id);
    await done(4, phase.id);
    expect((await stored(table)).phase.name).toBe('briefing');
    await done(5, phase.id);
    expect((await stored(table)).phase.name).toBe('discussion');
    await expect(done(1, phase.id)).rejects.toMatchObject({ code: 'stale-phase' });

    await allDone();
    const ballot = (await stored(table)).phase.id;
    await expect(done(1, ballot)).rejects.toMatchObject({ code: 'wrong-state' });
    for (const seat of SEATS) await vote(table, seat, ballot, 'Blue');
    await allDone();
    expect((await stored(table)).phase.name).toBe('result');
  });

  it('pauses once for a replay without quorum, then ends the match unranked with no scores', async () => {
    const table = await startedTable(deps);
    const host = table.players[0]!.sessionToken;
    for (const attempt of [1, 2]) {
      const { phase, state } = await reach(deps, clock, table.roomId, 'ballot');
      expect(state.attempt).toBe(attempt);
      await vote(table, 1, phase.id, 'Amber');
      await vote(table, 2, phase.id, 'Amber');
      await expire(deps, clock, table.roomId);
      if (attempt === 1) {
        const paused = await stored(table);
        expect(paused.phase).toMatchObject({
          name: 'briefing',
          endsAt: null,
          pause: { reason: 'quorum', remainingMs: 20_000 },
        });
        await resumeMatch(deps, table.roomId, host, { commandId: randomUUID() });
      }
    }
    const match = await stored(table);
    expect(match.state.status).toBe('unranked');
    expect(match.phase.name).toBe('ended');
    expect(await count('FROM scores WHERE match_id = $1', [match.id])).toBe(0);
    const view = await getRoomView(deps, table.roomId, host);
    expect(view.status).toBe('finished');
    expect(view.match!.debrief).toMatchObject({ ranked: false, team: null, rounds: [] });
  });

  it('accepts ballots only during the ballot, and counts the last revision', async () => {
    const table = await startedTable(deps);
    const briefing = (await stored(table)).phase.id;
    expect(await vote(table, 1, briefing, 'Amber')).toMatchObject({ reason: 'stale-phase' });

    const { id: phaseId } = (await reach(deps, clock, table.roomId, 'ballot')).phase;
    expect(await vote(table, 1, phaseId, 'Amber')).toEqual({ accepted: true, revision: 1 });
    expect(await vote(table, 1, phaseId, 'Blue', 1)).toEqual({ accepted: true, revision: 2 });
    expect(await vote(table, 1, phaseId, 'Cedar', 1)).toEqual({
      accepted: false,
      reason: 'revision-conflict',
      revision: 2,
    });
    expect(await vote(table, 2, randomUUID(), 'Amber')).toMatchObject({ reason: 'stale-phase' });
    expect(await vote(table, 2, phaseId, 'Delta' as Route)).toMatchObject({ reason: 'invalid-route' });

    clock.advance(30);
    expect(await vote(table, 2, phaseId, 'Amber')).toMatchObject({ reason: 'deadline-passed' });

    const view = await getRoomView(deps, table.roomId, table.players[0]!.sessionToken);
    expect(view.match!.you.ballot).toEqual({ route: 'Blue', revision: 2 });
  });

  it('answers a retried ballot with the first receipt, and rejects a reused command ID', async () => {
    const table = await startedTable(deps);
    const { id: phaseId } = (await reach(deps, clock, table.roomId, 'ballot')).phase;
    const token = table.players[0]!.sessionToken;
    const ballot = { phaseId, route: 'Amber', expectedRevision: 0, commandId: randomUUID() };

    const other = restarted();
    const both = values(
      await testDb.race(
        table.roomId,
        () => castBallot(deps, table.roomId, token, ballot),
        () => castBallot(other, table.roomId, token, ballot),
      ),
    );
    expect(both).toEqual([
      { accepted: true, revision: 1 },
      { accepted: true, revision: 1 },
    ]);

    clock.advance(30);
    expect(await castBallot(deps, table.roomId, token, ballot)).toEqual({ accepted: true, revision: 1 });
    await expect(
      castBallot(deps, table.roomId, token, { ...ballot, route: 'Blue' }),
    ).rejects.toMatchObject({ code: 'command-reused' });
  });
});
