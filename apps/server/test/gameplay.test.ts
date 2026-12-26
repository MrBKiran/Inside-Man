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
import { inTransaction, type Db } from '../src/db/pool.js';
import type { Deps } from '../src/services/deps.js';
import { castBallot, closeRound, openNextRound, startMatch } from '../src/services/gameplay.js';
import { loadMatch, ROUND_SECONDS, type StoredMatch } from '../src/services/matchStore.js';
import { getRoomView } from '../src/services/views.js';
import {
  answer,
  Clock,
  createTestDb,
  describeDb,
  fillRoom,
  readyAll,
  startedTable,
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

  const stored = (table: Table, db: Db = testDb.db): Promise<StoredMatch> =>
    inTransaction(db, async (tx) => (await loadMatch(tx, table.roomId))!);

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

  async function voteAll(table: Table, route: Route): Promise<string> {
    const { phaseId } = (await stored(table)).latest;
    for (const seat of SEATS) expect(await vote(table, seat, phaseId, route)).toMatchObject({ accepted: true });
    return phaseId;
  }

  async function resolve(table: Table, route: Route): Promise<string> {
    const phaseId = await voteAll(table, route);
    clock.advance(ROUND_SECONDS);
    expect(await closeRound(deps, table.roomId, phaseId)).toBe('closed');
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
    clock.advance(ROUND_SECONDS);

    const other = restarted();
    const outcomes = values(
      await testDb.race(
        table.roomId,
        () => closeRound(deps, table.roomId, phaseId),
        () => closeRound(other, table.roomId, phaseId),
      ),
    );

    expect(outcomes.sort()).toEqual(['already-closed', 'closed']);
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

    for (let round = 1; round <= 4; round += 1) {
      const route = answer(variant, round);
      const phaseId = await resolve(table, route);
      expected = resolveRound(expected, Object.fromEntries(SEATS.map((seat) => [seat, route])));
      if (expected.status === 'handoff') expected = performHandoff(expected, random);

      deps = { ...deps, db: testDb.connect() };
      expect((await stored(table)).state).toEqual(expected);
      expect(await closeRound(deps, table.roomId, phaseId)).toBe('already-closed');
      const opened = await openNextRound(deps, table.roomId, phaseId);
      expect(opened === null).toBe(round === 4);
    }

    const { state } = await stored(table);
    expect(buildDebrief(state)).toEqual(buildDebrief(expected));
    expect(state.insiders.second).not.toBe(state.insiders.first);
    expect((await getRoomView(deps, table.roomId, table.players[0]!.sessionToken)).status).toBe('finished');
  });

  it('opens the next round once, even when asked twice at once', async () => {
    const table = await startedTable(deps);
    const phaseId = await resolve(table, 'Amber');
    const other = restarted();
    const opened = values(
      await testDb.race(
        table.roomId,
        () => openNextRound(deps, table.roomId, phaseId),
        () => openNextRound(other, table.roomId, phaseId),
      ),
    );
    expect(opened.filter((id) => id !== null)).toHaveLength(1);
  });

  it('will not close a timed round early', async () => {
    const table = await startedTable(deps);
    const { phaseId } = (await stored(table)).latest;
    clock.advance(ROUND_SECONDS - 1);
    expect(await closeRound(deps, table.roomId, phaseId)).toBe('not-due');
    clock.advance(1);
    expect(await closeRound(deps, table.roomId, phaseId)).toBe('closed');
    expect(await closeRound(deps, table.roomId, randomUUID())).toBe('stale-phase');
  });

  it('closes an untimed round when told to', async () => {
    const table = await startedTable(deps, true);
    const { latest } = await stored(table);
    expect(latest.deadline).toBeNull();
    clock.advance(3600);
    expect(await vote(table, 1, latest.phaseId, 'Blue')).toMatchObject({ accepted: true });
    expect(await closeRound(deps, table.roomId, latest.phaseId)).toBe('closed');
  });

  it('replays once without quorum, then ends the match unranked with no scores', async () => {
    const table = await startedTable(deps);
    for (const attempt of [1, 2]) {
      const { latest } = await stored(table);
      expect(latest.attempt).toBe(attempt);
      await vote(table, 1, latest.phaseId, 'Amber');
      await vote(table, 2, latest.phaseId, 'Amber');
      clock.advance(ROUND_SECONDS);
      expect(await closeRound(deps, table.roomId, latest.phaseId)).toBe('closed');
      await openNextRound(deps, table.roomId, latest.phaseId);
    }
    const match = await stored(table);
    expect(match.state.status).toBe('unranked');
    expect(await count('FROM scores WHERE match_id = $1', [match.id])).toBe(0);
  });

  it('counts the last revision and refuses late, stale and conflicting ballots', async () => {
    const table = await startedTable(deps);
    const { phaseId } = (await stored(table)).latest;

    expect(await vote(table, 1, phaseId, 'Amber')).toEqual({ accepted: true, revision: 1 });
    expect(await vote(table, 1, phaseId, 'Blue', 1)).toEqual({ accepted: true, revision: 2 });
    expect(await vote(table, 1, phaseId, 'Cedar', 1)).toEqual({
      accepted: false,
      reason: 'revision-conflict',
      revision: 2,
    });
    expect(await vote(table, 2, randomUUID(), 'Amber')).toMatchObject({ reason: 'stale-phase' });
    expect(await vote(table, 2, phaseId, 'Delta' as Route)).toMatchObject({ reason: 'invalid-route' });

    clock.advance(ROUND_SECONDS);
    expect(await vote(table, 2, phaseId, 'Amber')).toMatchObject({ reason: 'deadline-passed' });

    const view = await getRoomView(deps, table.roomId, table.players[0]!.sessionToken);
    expect(view.match!.you.ballot).toEqual({ route: 'Blue', revision: 2 });
  });

  it('answers a retried ballot with the first receipt, and rejects a reused command ID', async () => {
    const table = await startedTable(deps);
    const { phaseId } = (await stored(table)).latest;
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

    clock.advance(ROUND_SECONDS);
    expect(await castBallot(deps, table.roomId, token, ballot)).toEqual({ accepted: true, revision: 1 });
    await expect(
      castBallot(deps, table.roomId, token, { ...ballot, route: 'Blue' }),
    ).rejects.toMatchObject({ code: 'command-reused' });
  });
});
