import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { migrate } from '../src/db/migrator.js';
import type { Deps } from '../src/services/deps.js';
import {
  createInvitation,
  createRoom,
  INVITATION_MINUTES,
  joinRoom,
  leaveRoom,
  setReady,
} from '../src/services/lobby.js';
import { SESSION_HOURS } from '../src/services/sessions.js';
import { getRoomView } from '../src/services/views.js';
import {
  Clock,
  createTestDb,
  describeDb,
  fillRoom,
  invite,
  startedTable,
  testRandom,
  type TestDb,
} from './support.js';

describeDb('rooms, invitations and sessions', () => {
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

  const newRoom = () => createRoom(deps, { name: 'Host', untimed: false });
  const invitationFor = async (host: { roomId: string; sessionToken: string }) =>
    (await createInvitation(deps, host.roomId, host.sessionToken)).invitationToken;
  const join = (roomId: string, invitationToken: string, name: string, commandId = randomUUID()) =>
    joinRoom(deps, roomId, { invitationToken, name, commandId });

  it('runs migrations once', async () => {
    expect(await migrate(testDb.db)).toEqual([]);
  });

  it('stores hashes, never the tokens', async () => {
    const host = await newRoom();
    const invitation = await invitationFor(host);
    const { rows } = await testDb.db.query(
      `SELECT encode(s.token_hash, 'escape') || encode(i.token_hash, 'escape') AS stored
       FROM sessions s JOIN invitations i USING (room_id) WHERE room_id = $1`,
      [host.roomId],
    );
    expect(rows[0].stored).not.toContain(host.sessionToken);
    expect(rows[0].stored).not.toContain(invitation);
  });

  it('lets an invitation seat one player only, even when redeemed twice at once', async () => {
    const host = await newRoom();
    const token = await invitationFor(host);
    const results = await testDb.race(
      host.roomId,
      () => join(host.roomId, token, 'First'),
      () => join(host.roomId, token, 'Second'),
    );
    expect(results.map((result) => result.status).sort()).toEqual(['fulfilled', 'rejected']);
    // Refused by the rules, not by a database constraint tripping afterwards.
    expect(results.find((result) => result.status === 'rejected')).toMatchObject({
      reason: { code: 'invalid-invitation' },
    });
    expect((await getRoomView(deps, host.roomId, host.sessionToken)).players).toHaveLength(2);
  });

  it('refuses expired, unknown and other rooms’ invitations', async () => {
    const host = await newRoom();
    const other = await newRoom();
    const token = await invitationFor(host);
    const refused = { code: 'invalid-invitation' };
    await expect(join(other.roomId, token, 'A')).rejects.toMatchObject(refused);
    await expect(join(randomUUID(), token, 'A')).rejects.toMatchObject(refused);
    await expect(join(host.roomId, 'x'.repeat(43), 'A')).rejects.toMatchObject(refused);
    clock.advance(INVITATION_MINUTES * 60);
    await expect(join(host.roomId, token, 'A')).rejects.toMatchObject(refused);
  });

  it('reissues the same seat when a join is retried, and revokes the lost session', async () => {
    const host = await newRoom();
    const token = await invitationFor(host);
    const commandId = randomUUID();
    const first = await join(host.roomId, token, 'Riya', commandId);
    const retry = await join(host.roomId, token, 'Riya', commandId);

    expect(retry.seat).toBe(first.seat);
    await expect(getRoomView(deps, host.roomId, first.sessionToken)).rejects.toMatchObject({
      code: 'unauthorized',
    });
    expect((await getRoomView(deps, host.roomId, retry.sessionToken)).players).toHaveLength(2);
    await expect(join(host.roomId, token, 'Riya')).rejects.toMatchObject({ code: 'invalid-invitation' });
    await expect(join(host.roomId, token, 'Other', commandId)).rejects.toMatchObject({
      code: 'invalid-invitation',
    });
  });

  it('seats five players and no sixth', async () => {
    const table = await fillRoom(deps);
    expect(table.players.map((player) => player.seat)).toEqual([1, 2, 3, 4, 5]);
    await expect(invite(deps, table.players[0]!, 'Sixth')).rejects.toMatchObject({ code: 'room-full' });
  });

  it('refuses a sixth player who holds an older invitation', async () => {
    const host = await newRoom();
    const spare = await invitationFor(host);
    for (const name of ['B', 'C', 'D', 'E']) await invite(deps, host, name);
    await expect(join(host.roomId, spare, 'F')).rejects.toMatchObject({ code: 'room-full' });
  });

  it('refuses a name already in the room, ignoring case', async () => {
    const host = await newRoom();
    await expect(join(host.roomId, await invitationFor(host), 'HOST')).rejects.toMatchObject({
      code: 'name-taken',
    });
  });

  it('lets only the host invite', async () => {
    const host = await newRoom();
    const guest = await invite(deps, host, 'Guest');
    await expect(createInvitation(deps, host.roomId, guest.sessionToken)).rejects.toMatchObject({
      code: 'forbidden',
    });
  });

  it('ties each session to its own room and expires it', async () => {
    const host = await newRoom();
    const other = await newRoom();
    const unauthorized = { code: 'unauthorized' };
    await expect(getRoomView(deps, other.roomId, host.sessionToken)).rejects.toMatchObject(unauthorized);
    clock.advance(SESSION_HOURS * 3600);
    await expect(getRoomView(deps, host.roomId, host.sessionToken)).rejects.toMatchObject(unauthorized);
  });

  it('frees a seat on leave, passes the host role on and closes an empty room', async () => {
    const host = await newRoom();
    const guest = await invite(deps, host, 'Guest');
    await leaveRoom(deps, host.roomId, host.sessionToken);
    await expect(getRoomView(deps, host.roomId, host.sessionToken)).rejects.toMatchObject({
      code: 'unauthorized',
    });
    const view = await getRoomView(deps, host.roomId, guest.sessionToken);
    expect(view.players).toEqual([{ seat: 2, name: 'Guest', ready: false, host: true, job: null }]);

    expect((await invite(deps, guest, 'Newcomer')).seat).toBe(1);
  });

  it('closes the room when the last player leaves', async () => {
    const host = await newRoom();
    const token = await invitationFor(host);
    await leaveRoom(deps, host.roomId, host.sessionToken);
    await expect(join(host.roomId, token, 'Late')).rejects.toMatchObject({ code: 'wrong-state' });
  });

  it('freezes the lobby once the match starts', async () => {
    const table = await startedTable(deps);
    const host = table.players[0]!.sessionToken;
    const wrong = { code: 'wrong-state' };
    await expect(leaveRoom(deps, table.roomId, host)).rejects.toMatchObject(wrong);
    await expect(
      setReady(deps, table.roomId, host, { ready: false, commandId: randomUUID() }),
    ).rejects.toMatchObject(wrong);
    await expect(createInvitation(deps, table.roomId, host)).rejects.toMatchObject(wrong);
  });
});
