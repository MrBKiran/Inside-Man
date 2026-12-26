import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { inTransaction } from '../src/db/pool.js';
import type { Deps } from '../src/services/deps.js';
import { createInvitation, createRoom, leaveRoom } from '../src/services/lobby.js';
import { createRecovery } from '../src/services/recovery.js';
import { deleteRoom, purgeExpiredRooms } from '../src/services/retention.js';
import { SESSION_HOURS } from '../src/services/sessions.js';
import {
  Clock,
  createTestDb,
  describeDb,
  fillRoom,
  playToEnd,
  startedTable,
  testRandom,
  type TestDb,
} from './support.js';

const DAY = SESSION_HOURS * 3600;
/** Every table that holds something about a room. */
const TABLES = [
  'rooms',
  'seats',
  'sessions',
  'invitations',
  'command_receipts',
  'matches',
  'match_players',
  'job_assignments',
  'round_attempts',
  'ballots',
  'round_results',
  'scores',
  'phase_done',
  'public_reports',
  'seat_recoveries',
];

describeDb('data retention', () => {
  let testDb: TestDb;
  let clock: Clock;
  let deps: Deps;

  beforeAll(async () => {
    testDb = await createTestDb();
    clock = new Clock();
    deps = { db: testDb.db, now: clock.now, random: testRandom() };
  });
  afterAll(() => testDb.drop());

  const rows = async (table: string) =>
    (await testDb.db.query<{ count: number }>(`SELECT count(*)::int AS count FROM ${table}`)).rows[0]!.count;
  const roomExists = async (roomId: string) =>
    (await testDb.db.query('SELECT 1 FROM rooms WHERE id = $1', [roomId])).rowCount === 1;

  it('keeps a finished match for a day, then deletes every record of its room', async () => {
    const table = await startedTable(deps);
    await playToEnd(deps, clock, table);
    for (const name of ['scores', 'ballots', 'job_assignments']) expect(await rows(name)).toBeGreaterThan(0);

    clock.advance(DAY / 2);
    expect(await purgeExpiredRooms(deps)).toBe(0);

    clock.advance(DAY);
    expect(await purgeExpiredRooms(deps)).toBe(1);
    for (const name of TABLES) expect(await rows(name), name).toBe(0);
  });

  it('keeps a room while an invitation or a rejoin link can still open it', async () => {
    const invited = await fillRoom(deps, 1);
    const linked = await fillRoom(deps, 1);
    clock.advance(DAY - 600);
    await createInvitation(deps, invited.roomId, invited.players[0]!.sessionToken);
    await createRecovery(deps, linked.roomId, linked.players[0]!.sessionToken);

    // Both sign-ins have now expired.
    clock.advance(1200);
    expect(await purgeExpiredRooms(deps)).toBe(0);

    clock.advance(DAY);
    expect(await purgeExpiredRooms(deps)).toBe(2);
  });

  it('deletes a room everyone has left, and leaves the others alone', async () => {
    const left = await createRoom(deps, { name: 'Gone', untimed: false });
    const staying = await createRoom(deps, { name: 'Here', untimed: false });
    await leaveRoom(deps, left.roomId, left.sessionToken);

    expect(await purgeExpiredRooms(deps)).toBe(1);
    expect(await roomExists(left.roomId)).toBe(false);
    expect(await roomExists(staying.roomId)).toBe(true);
  });

  it('can delete one room on request', async () => {
    const table = await startedTable(deps);
    const remove = (roomId: string) => inTransaction(testDb.db, (tx) => deleteRoom(tx, roomId));

    expect(await remove(table.roomId)).toBe(true);
    expect(await roomExists(table.roomId)).toBe(false);
    expect(await remove(randomUUID())).toBe(false);
  });
});
