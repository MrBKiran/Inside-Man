import { randomUUID } from 'node:crypto';
import type { Seat } from '@inside-man/engine';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import type { Deps } from '../src/services/deps.js';
import { castBallot, rematch, startMatch } from '../src/services/gameplay.js';
import { getMatchHistory } from '../src/services/history.js';
import { createInvitation, leaveRoom } from '../src/services/lobby.js';
import { recoverAfterRestart } from '../src/services/pause.js';
import { advanceDuePhases, markDone, pauseMatch, resumeMatch } from '../src/services/phases.js';
import { expireGrace, setPresence } from '../src/services/presence.js';
import { createRecovery, recoverSeat } from '../src/services/recovery.js';
import { getRoomView } from '../src/services/views.js';
import {
  Clock,
  createTestDb,
  describeDb,
  fillRoom,
  invite,
  playToEnd,
  reach,
  readyAll,
  startedTable,
  stored as storedMatch,
  testRandom,
  values,
  type Table,
  type TestDb,
} from './support.js';

const ALL: readonly Seat[] = [1, 2, 3, 4, 5];
const without = (...seats: Seat[]) => ALL.filter((seat) => !seats.includes(seat));

describeDb('dropouts and recovery', () => {
  let testDb: TestDb;
  let clock: Clock;
  let deps: Deps;

  beforeAll(async () => {
    testDb = await createTestDb();
  });
  afterAll(async () => testDb.drop());
  // Each test acts only on its own room, but the grace sweep sees them all.
  beforeEach(async () => {
    await testDb.db.query('TRUNCATE rooms CASCADE');
    clock = new Clock();
    deps = { db: testDb.db, now: clock.now, random: testRandom() };
  });

  const token = (table: Table, seat: Seat) => table.players[seat - 1]!.sessionToken;
  const command = () => ({ commandId: randomUUID() });
  const view = (table: Table, seat: Seat) => getRoomView(deps, table.roomId, token(table, seat));
  const connect = (table: Table, seats: readonly Seat[] = ALL) => setPresence(deps, table.roomId, seats);
  const sweep = () =>
    expireGrace(deps, (error) => {
      throw error;
    });
  const host = async (table: Table, seat: Seat = 2) =>
    (await view(table, seat)).players.find((player) => player.host)!.seat;

  async function connected(untimed = false): Promise<Table> {
    const table = await startedTable(deps, untimed);
    await connect(table);
    return table;
  }

  it('waits thirty seconds, then pauses once and keeps the time left', async () => {
    const table = await connected();
    await reach(deps, clock, table.roomId, 'discussion');
    await connect(table, without(3));
    clock.advance(29);
    expect(await sweep()).toBe(0);
    clock.advance(1);
    expect(await sweep()).toBe(1);
    expect((await view(table, 1)).match!.paused).toEqual({ reason: 'disconnect', remainingMs: 90_000 });

    // Paused: the clock cannot end the phase, however late it gets.
    clock.advance(600);
    expect(await advanceDuePhases(deps, () => undefined)).toBe(0);

    // The host plays on without them; the same absence does not stop the match again.
    await resumeMatch(deps, table.roomId, token(table, 1), command());
    await connect(table, without(3));
    clock.advance(60);
    expect(await sweep()).toBe(0);
    expect((await view(table, 1)).match!.paused).toBeNull();
  });

  it('does not pause for someone who comes back in time, and counts each dropout afresh', async () => {
    const table = await connected();
    await connect(table, without(4));
    clock.advance(20);
    await connect(table);
    clock.advance(30);
    expect(await sweep()).toBe(0);
    await connect(table, without(4));
    clock.advance(29);
    expect(await sweep()).toBe(0);
  });

  it('leaves a match the host already paused as it is', async () => {
    const table = await connected();
    await pauseMatch(deps, table.roomId, token(table, 1), command());
    await connect(table, without(5));
    clock.advance(30);
    await sweep();
    expect((await view(table, 1)).match!.paused!.reason).toBe('host');
  });

  it('hands a missing host to the lowest connected seat without touching assignments', async () => {
    const table = await connected();
    const before = (await storedMatch(deps, table.roomId)).state;
    await connect(table, without(1, 2));
    clock.advance(30);
    await sweep();
    expect(await host(table, 3)).toBe(3);
    await expect(resumeMatch(deps, table.roomId, token(table, 1), command())).rejects.toMatchObject({
      code: 'forbidden',
    });

    // Coming back does not take the role back.
    await connect(table);
    expect(await host(table, 3)).toBe(3);
    await resumeMatch(deps, table.roomId, token(table, 3), command());
    const after = (await storedMatch(deps, table.roomId)).state;
    expect(after.insiders).toEqual(before.insiders);
    expect(after.jobs).toEqual(before.jobs);
  });

  it('keeps the host while nobody is there to take over, then hands on to whoever returns', async () => {
    const table = await connected();
    await connect(table, []);
    clock.advance(30);
    await sweep();
    expect(await host(table)).toBe(1);
    await connect(table, [4]);
    expect(await host(table)).toBe(4);
  });

  it('gives the host role back to nobody who is still within the grace', async () => {
    const table = await connected();
    await connect(table, without(1));
    clock.advance(29);
    await sweep();
    expect(await host(table)).toBe(1);
  });

  it('replaces a missing host in the lobby, who can then start the match', async () => {
    const table = await fillRoom(deps);
    await connect(table, without(1));
    await readyAll(deps, table);
    clock.advance(30);
    await sweep();
    expect(await host(table)).toBe(2);
    await startMatch(deps, table.roomId, token(table, 2), command());

    // Still away when the match began, so it pauses for them.
    expect(await sweep()).toBe(1);
    expect((await view(table, 2)).match!.paused!.reason).toBe('disconnect');
  });

  it('moves an untimed room on without someone who dropped, but never with fewer than three', async () => {
    const table = await connected(true);
    const done = async (seat: Seat) => {
      const { phase } = await storedMatch(deps, table.roomId);
      await markDone(deps, table.roomId, token(table, seat), { phaseId: phase.id, ...command() });
    };
    const phase = async () => (await storedMatch(deps, table.roomId)).phase.name;

    await connect(table, without(5));
    for (const seat of [1, 2, 3, 4] as Seat[]) await done(seat);
    expect(await phase()).toBe('briefing');
    clock.advance(30);
    await sweep();
    await resumeMatch(deps, table.roomId, token(table, 1), command());
    expect((await view(table, 1)).match!.doneNeeded).toBe(4);
    for (const seat of [1, 2, 3, 4] as Seat[]) await done(seat);
    expect(await phase()).toBe('discussion');

    await connect(table, [1, 2]);
    clock.advance(30);
    await sweep();
    await resumeMatch(deps, table.roomId, token(table, 1), command());
    expect((await view(table, 1)).match!.doneNeeded).toBe(3);
    await done(1);
    await done(2);
    expect(await phase()).toBe('discussion');
  });

  it('pauses a running match after a restart and gives the phase its full length back', async () => {
    const table = await connected();
    await reach(deps, clock, table.roomId, 'ballot');
    const { phase } = await storedMatch(deps, table.roomId);
    await castBallot(deps, table.roomId, token(table, 2), {
      phaseId: phase.id,
      route: 'Blue',
      expectedRevision: 0,
      ...command(),
    });
    clock.advance(3600);
    const restarted = { db: testDb.connect(), now: clock.now, random: testRandom() };
    expect(await recoverAfterRestart(restarted)).toBe(1);
    expect(await advanceDuePhases(restarted, () => undefined)).toBe(0);
    const seen = (await view(table, 2)).match!;
    expect(seen.paused).toEqual({ reason: 'restart', remainingMs: 30_000 });
    expect(seen.you.ballot).toEqual({ route: 'Blue', revision: 1 });
    // Running it again changes nothing.
    expect(await recoverAfterRestart(restarted)).toBe(0);
  });

  it('does not pause an untimed match for a restart, having no clock to protect', async () => {
    const table = await connected(true);
    expect(await recoverAfterRestart(deps)).toBe(0);
    expect((await view(table, 1)).match!.paused).toBeNull();
  });

  it('brings a player back on a new device and signs the old one out', async () => {
    const table = await connected();
    const before = await view(table, 3);
    const { recoveryToken } = await createRecovery(deps, table.roomId, token(table, 3));
    const request = { recoveryToken, ...command() };
    const back = await recoverSeat(deps, table.roomId, request);
    expect(back.seat).toBe(3);
    await expect(view(table, 3)).rejects.toMatchObject({ code: 'unauthorized' });
    const after = await getRoomView(deps, table.roomId, back.sessionToken);
    expect(after.match!.you).toEqual(before.match!.you);

    // A lost reply can be retried; anyone else with the used link cannot.
    const retried = await recoverSeat(deps, table.roomId, request);
    expect(retried.seat).toBe(3);
    await expect(recoverSeat(deps, table.roomId, { recoveryToken, ...command() })).rejects.toMatchObject({
      code: 'invalid-recovery',
    });
  });

  it('lets one of two people use a link at once, and drops old and expired links', async () => {
    const table = await connected();
    const first = await createRecovery(deps, table.roomId, token(table, 2));
    const second = await createRecovery(deps, table.roomId, token(table, 2));
    const use = (recoveryToken: string) => () => recoverSeat(deps, table.roomId, { recoveryToken, ...command() });
    await expect(use(first.recoveryToken)()).rejects.toMatchObject({ code: 'invalid-recovery' });
    const results = await testDb.race(table.roomId, use(second.recoveryToken), use(second.recoveryToken));
    expect(results.map((result) => result.status).sort()).toEqual(['fulfilled', 'rejected']);

    // Once a newer link has been used, repeating an older request no longer works.
    const older = { recoveryToken: (await createRecovery(deps, table.roomId, token(table, 5))).recoveryToken, ...command() };
    const between = await recoverSeat(deps, table.roomId, older);
    const newer = await createRecovery(deps, table.roomId, between.sessionToken);
    await use(newer.recoveryToken)();
    await expect(recoverSeat(deps, table.roomId, older)).rejects.toMatchObject({ code: 'invalid-recovery' });

    const late = await createRecovery(deps, table.roomId, token(table, 4));
    clock.advance(24 * 3600);
    await expect(use(late.recoveryToken)()).rejects.toMatchObject({ code: 'invalid-recovery' });
  });

  it('rematches the same five seats on a deck they have not seen, and keeps the history', async () => {
    const table = await connected();
    const again = (seat: Seat) => rematch(deps, table.roomId, token(table, seat), command());
    await expect(again(1)).rejects.toMatchObject({ code: 'wrong-state' });
    const first = await storedMatch(deps, table.roomId);
    await playToEnd(deps, clock, table);
    await expect(again(2)).rejects.toMatchObject({ code: 'forbidden' });

    const request = command();
    const press = () => rematch(deps, table.roomId, token(table, 1), request);
    expect(values(await testDb.race(table.roomId, press, press))).toEqual([{ rematch: true }, { rematch: true }]);
    const lobby = await view(table, 1);
    expect(lobby).toMatchObject({ status: 'lobby', match: null });
    expect(lobby.players.every((player) => !player.ready)).toBe(true);

    await readyAll(deps, table);
    await startMatch(deps, table.roomId, token(table, 1), command());
    expect((await storedMatch(deps, table.roomId)).variant).not.toBe(first.variant);
    expect((await view(table, 1)).match).toMatchObject({ round: 1, results: [], debrief: null });

    const { matches } = await getMatchHistory(deps, table.roomId, token(table, 4));
    expect(matches.map((match) => match.number)).toEqual([1]);
    expect(matches[0]!.players).toHaveLength(5);
    expect(matches[0]!.debrief.team).toEqual({ correctRoutes: 4, rescued: true });
  });

  it('keeps earlier matches from someone who took the seat later, and shows none that is running', async () => {
    const table = await connected();
    expect((await getMatchHistory(deps, table.roomId, token(table, 1))).matches).toEqual([]);
    await playToEnd(deps, clock, table);
    await rematch(deps, table.roomId, token(table, 1), command());
    await leaveRoom(deps, table.roomId, token(table, 5));
    clock.advance(1);
    await createInvitation(deps, table.roomId, token(table, 1));
    const newcomer = await invite(deps, table.players[0]!, 'Newcomer');
    expect(newcomer.seat).toBe(5);
    expect((await getMatchHistory(deps, table.roomId, newcomer.sessionToken)).matches).toEqual([]);
    // The others still see who sat there then.
    const [past] = (await getMatchHistory(deps, table.roomId, token(table, 1))).matches;
    expect(past!.players[4]).toEqual({ seat: 5, name: 'Player 5' });
  });
});
