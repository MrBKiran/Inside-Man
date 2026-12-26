import { randomUUID } from 'node:crypto';
import type {
  Ack,
  ClientToServerEvents,
  LiveRoomView,
  MatchView,
  SeatCredentials,
  ServerToClientEvents,
} from '@inside-man/contracts';
import type { AddressInfo } from 'node:net';
import { PHASE_SECONDS, ROUTES } from '@inside-man/engine';
import type { FastifyInstance } from 'fastify';
import { io, type Socket } from 'socket.io-client';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { buildServer } from '../src/server.js';
import type { Deps } from '../src/services/deps.js';
import { RoomEvents } from '../src/services/events.js';
import { advanceDuePhases } from '../src/services/phases.js';
import { expireGrace } from '../src/services/presence.js';
import { createRecovery, recoverSeat } from '../src/services/recovery.js';
import { joinRoom, createInvitation } from '../src/services/lobby.js';
import {
  answer,
  Clock,
  createTestDb,
  describeDb,
  expire,
  fillRoom,
  startedTable,
  stored,
  testRandom,
  type Table,
  type TestDb,
} from './support.js';

const ORIGIN = 'http://localhost:5173';

type Client = Socket<ServerToClientEvents, ClientToServerEvents>;

/** A connected player that records every byte the server pushes to them. */
interface Player {
  readonly socket: Client;
  readonly received: [string, unknown][];
  view(): LiveRoomView;
}

describeDb('live play', () => {
  let testDb: TestDb;
  let app: FastifyInstance;
  let url: string;
  let clock: Clock;
  let deps: Deps;
  let log = '';
  const open: Client[] = [];

  beforeAll(async () => {
    testDb = await createTestDb();
    clock = new Clock();
    deps = { db: testDb.db, now: clock.now, random: testRandom(), events: new RoomEvents() };
    app = await buildServer(deps, {
      allowedOrigins: [ORIGIN],
      tickMs: null,
      connectionsPerMinute: 1000,
      logger: { level: 'trace', stream: { write: (line: string) => void (log += line) } },
    });
    await app.listen({ host: '127.0.0.1', port: 0 });
    url = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
  });
  afterEach(() => {
    for (const socket of open.splice(0)) socket.disconnect();
  });
  afterAll(async () => {
    await app.close();
    await testDb.drop();
  });

  function socketFor(auth: object, origin = ORIGIN): Client {
    const socket: Client = io(url, {
      auth,
      extraHeaders: { origin },
      transports: ['websocket'],
      reconnection: false,
      autoConnect: false,
    });
    open.push(socket);
    return socket;
  }

  async function connect(seat: SeatCredentials): Promise<Player> {
    const socket = socketFor({ roomId: seat.roomId, sessionToken: seat.sessionToken });
    const received: [string, unknown][] = [];
    let latest: LiveRoomView | undefined;
    socket.onAny((event: string, payload: unknown) => {
      received.push([event, payload]);
      if (event === 'room.view') latest = payload as LiveRoomView;
    });
    socket.connect();
    await vi.waitFor(() => expect(latest).toBeDefined());
    return { socket, received, view: () => latest! };
  }

  const table5 = async (table: Table) => Promise.all(table.players.map(connect));

  /** Waits until every player has been told about the phase the database is in. */
  async function sync(players: readonly Player[], roomId: string): Promise<MatchView[]> {
    const { phase } = await stored(deps, roomId);
    await vi.waitFor(() => {
      for (const player of players) expect(player.view().match?.phaseId).toBe(phase.id);
    });
    return players.map((player) => player.view().match!);
  }

  async function tick(players: readonly Player[], roomId: string): Promise<MatchView[]> {
    await expire(deps, clock, roomId);
    return sync(players, roomId);
  }

  const send = <E extends keyof ClientToServerEvents>(
    player: Player,
    event: E,
    input: unknown,
  ): Promise<Ack<unknown>> =>
    (player.socket.timeout(5000) as unknown as { emitWithAck(e: string, i: unknown): Promise<Ack<unknown>> })
      .emitWithAck(event, input);

  it('plays two rooms at once without either seeing or changing the other', async () => {
    const tables = [await fillRoom(deps), await fillRoom(deps)] as const;
    const seated = await Promise.all(tables.map(table5));
    const both = (work: (table: Table, players: readonly Player[], index: number) => Promise<unknown>) =>
      Promise.all(tables.map((table, index) => work(table, seated[index]!, index)));
    const accepted = (replies: Ack<unknown>[]) => expect(replies.every((reply) => reply.ok)).toBe(true);

    await both(async (_table, players) => {
      accepted(await Promise.all(players.map((p) => send(p, 'room.ready', { ready: true, commandId: randomUUID() }))));
    });
    await both(async (table, players) => {
      accepted([await send(players[0]!, 'match.start', { commandId: randomUUID() })]);
      await sync(players, table.roomId);
    });

    /** The clock is shared, so one pass of the scheduler moves both rooms on together. */
    async function move(seconds: number): Promise<void> {
      clock.advance(seconds);
      expect(await advanceDuePhases(deps, (error) => expect.unreachable(String(error)))).toBe(2);
      await both((table, players) => sync(players, table.roomId));
    }
    // Room one always votes for the safe route, room two never does.
    const routeFor = async (table: Table, round: number, index: number) => {
      const safe = answer((await stored(deps, table.roomId)).variant, round);
      return index === 0 ? safe : ROUTES.find((route) => route !== safe)!;
    };

    for (let round = 1; round <= 4; round += 1) {
      await move(PHASE_SECONDS.briefing);
      await both(async (_table, players, index) => {
        const report = { kind: 'cost', route: 'Amber', value: index * 10 + round };
        const phaseId = players[0]!.view().match!.phaseId;
        accepted([await send(players[0]!, 'report.submit', { phaseId, report, commandId: randomUUID() })]);
        await vi.waitFor(() => {
          for (const player of players) expect(player.view().match!.reports).toMatchObject([{ report }]);
        });
      });

      await move(PHASE_SECONDS.discussion);
      await both(async (table, players, index) => {
        const route = await routeFor(table, round, index);
        const phaseId = players[0]!.view().match!.phaseId;
        const ballot = () => ({ phaseId, route, expectedRevision: 0, commandId: randomUUID() });
        accepted(await Promise.all(players.map((player) => send(player, 'ballot.put', ballot()))));
      });

      await move(PHASE_SECONDS.ballot);
      for (const [index, players] of seated.entries()) {
        for (const player of players) expect(player.view().match!.results.at(-1)!.success).toBe(index === 0);
      }
      if (round === 4) break;
      await move(PHASE_SECONDS.result);
      if (round === 2) await move(PHASE_SECONDS.handoff);
    }
    await move(PHASE_SECONDS.result);

    for (const [index, players] of seated.entries()) {
      const other = tables[1 - index]!.roomId;
      for (const player of players) {
        const view = player.view();
        expect(view.roomId).toBe(tables[index]!.roomId);
        expect(view.match!.debrief!.team).toEqual({ correctRoutes: index === 0 ? 4 : 0, rescued: index === 0 });
        expect(JSON.stringify(player.received)).not.toContain(other);
      }
    }
  });

  it('takes five connected players through a whole match, showing each only what is theirs', async () => {
    const table = await fillRoom(deps);
    const players = await table5(table);
    const { roomId } = table;
    await vi.waitFor(() => expect(players[0]!.view().connected).toEqual([1, 2, 3, 4, 5]));

    for (const player of players) {
      expect(await send(player, 'room.ready', { ready: true, commandId: randomUUID() })).toMatchObject({ ok: true });
    }
    await vi.waitFor(() => expect(players[4]!.view().players.every((p) => p.ready)).toBe(true));
    expect(await send(players[0]!, 'match.start', { commandId: randomUUID() })).toMatchObject({ ok: true });
    let views = await sync(players, roomId);

    const variant = (await stored(deps, roomId)).variant;
    const jobs = players.map((player) => player.view().players[player.view().seat - 1]!.job!);
    const allegiances: string[][] = [];

    for (let round = 1; round <= 4; round += 1) {
      expect(views.map((view) => [view.phase, view.round])).toEqual(Array(5).fill(['briefing', round]));
      expect(views.map((view) => view.you.card!.job)).toEqual(jobs);
      expect(views.filter((view) => view.you.allegiance === 'insider')).toHaveLength(1);
      allegiances.push(views.map((view) => view.you.allegiance));

      views = await tick(players, roomId);
      const claim = { kind: 'cost', route: 'Amber', value: round };
      expect(
        await send(players[2]!, 'report.submit', { phaseId: views[0]!.phaseId, report: claim, commandId: randomUUID() }),
      ).toEqual({ ok: true, data: { reported: true } });
      await vi.waitFor(() => {
        for (const player of players) {
          expect(player.view().match!.reports).toMatchObject([{ seat: 3, report: claim }]);
        }
      });

      views = await tick(players, roomId);
      const route = answer(variant, round);
      for (const player of players) {
        const reply = await send(player, 'ballot.put', {
          phaseId: views[0]!.phaseId,
          route,
          expectedRevision: 0,
          commandId: randomUUID(),
        });
        expect(reply).toEqual({ ok: true, data: { accepted: true, revision: 1 } });
      }

      views = await tick(players, roomId);
      for (const view of views) {
        expect(view.phase).toBe('result');
        expect(view.round).toBe(round);
        expect(view.results.at(-1)).toEqual({ round, chosenRoute: route, success: true, tied: false });
        expect(view.you.card).toBeNull();
        expect(view.debrief).toBeNull();
      }
      // The second insider is drawn when round two closes, but nobody is told yet.
      expect(views.map((view) => view.you.allegiance)).toEqual(allegiances[round - 1]);

      if (round === 4) break;
      views = await tick(players, roomId);
      if (round === 2) {
        expect(views.map((view) => [view.phase, view.you.card])).toEqual(Array(5).fill(['handoff', null]));
        expect(views.filter((view) => view.you.allegiance === 'insider')).toHaveLength(1);
        views = await tick(players, roomId);
      }
    }

    expect(allegiances[0]).toEqual(allegiances[1]);
    expect(allegiances[2]).toEqual(allegiances[3]);
    expect(allegiances[2]).not.toEqual(allegiances[1]);

    views = await tick(players, roomId);
    for (const view of views) {
      expect(view.phase).toBe('ended');
      expect(view.debrief).toMatchObject({ ranked: true, team: { correctRoutes: 4, rescued: true } });
      expect(view.debrief!.players.map((score) => score.available).sort()).toEqual([4, 4, 4, 6, 6]);
      expect(view.debrief!.rounds.map((round) => round.scores.length)).toEqual([5, 5, 5, 5]);
      // The rounds add up to each player's total.
      for (const total of view.debrief!.players) {
        const rows = view.debrief!.rounds.flatMap((round) => round.scores.filter((s) => s.seat === total.seat));
        expect(rows.reduce((sum, row) => sum + row.earned, 0)).toBe(total.earned);
        expect(rows.reduce((sum, row) => sum + row.available, 0)).toBe(total.available);
      }
    }

    for (const [index, player] of players.entries()) {
      expect(player.received.filter(([event]) => event === 'debrief.ready')).toHaveLength(1);
      const seat = index + 1;
      const during = player.received.filter(
        ([event, payload]) => event !== 'room.view' || (payload as LiveRoomView).match?.debrief == null,
      );
      for (const [event, payload] of during) {
        // Before the debrief: no answers, scores, tallies or assignments of any kind.
        expect(JSON.stringify(payload ?? null)).not.toMatch(/correct(?!Routes)|score|earned|tally|insiders|variant/i);
        if (event !== 'room.view') continue;
        const view = payload as LiveRoomView;
        expect(view.seat).toBe(seat);
        const card = view.match?.you.card;
        if (card) expect(card.job).toBe(jobs[index]);
      }
      const everything = JSON.stringify(player.received);
      for (const other of table.players) expect(everything).not.toContain(other.sessionToken);
    }
    for (const seat of table.players) expect(log).not.toContain(seat.sessionToken);
  });

  it('never tells anyone how another seat voted', async () => {
    const table = await startedTable(deps);
    const players = await table5(table);
    await tick(players, table.roomId);
    const views = await tick(players, table.roomId);
    await send(players[0]!, 'ballot.put', {
      phaseId: views[0]!.phaseId,
      route: 'Cedar',
      expectedRevision: 0,
      commandId: randomUUID(),
    });
    await vi.waitFor(() => expect(players[0]!.view().match!.you.ballot).toEqual({ route: 'Cedar', revision: 1 }));
    await vi.waitFor(() => expect(players[1]!.received.length).toBeGreaterThan(3));
    for (const player of players.slice(1)) {
      expect(player.view().match!.you.ballot).toBeNull();
      expect(JSON.stringify(player.view().match!.results)).toBe('[]');
    }
  });

  it('disconnects a session as soon as it is replaced', async () => {
    const table = await fillRoom(deps, 1);
    const host = table.players[0]!;
    const { invitationToken } = await createInvitation(deps, table.roomId, host.sessionToken);
    const request = { invitationToken, name: 'Guest', commandId: randomUUID() };
    const first = await joinRoom(deps, table.roomId, request);
    const hostPlayer = await connect(host);
    const old = await connect(first);

    const second = await joinRoom(deps, table.roomId, request);

    await vi.waitFor(() => expect(old.socket.connected).toBe(false));
    expect(old.received.at(-1)![0]).toBe('session.ended');
    await vi.waitFor(() => expect(hostPlayer.view().connected).toEqual([1]));
    const fresh = await connect(second);
    expect(fresh.view().seat).toBe(2);
    await expect(connect(first)).rejects.toThrow();
  });

  it.each<[string, (seat: SeatCredentials) => object]>([
    ['no sign-in', () => ({})],
    ['a wrong token', (seat) => ({ roomId: seat.roomId, sessionToken: 'x'.repeat(43) })],
    ['another room', (seat) => ({ roomId: randomUUID(), sessionToken: seat.sessionToken })],
    ['an extra seat claim', (seat) => ({ roomId: seat.roomId, sessionToken: seat.sessionToken, seat: 1 })],
  ])('refuses a socket with %s', async (_label, auth) => {
    const table = await fillRoom(deps, 1);
    const socket = socketFor(auth(table.players[0]!));
    const refused = new Promise<Error>((resolve) => socket.on('connect_error', resolve));
    socket.connect();
    expect(((await refused) as Error & { data?: { code: string } }).data?.code).toBe('unauthorized');
  });

  it('refuses a socket from another website', async () => {
    const table = await fillRoom(deps, 1);
    const { roomId, sessionToken } = table.players[0]!;
    const socket = socketFor({ roomId, sessionToken }, 'https://evil.example');
    const refused = new Promise((resolve) => socket.on('connect_error', resolve));
    socket.connect();
    await refused;
    expect(socket.connected).toBe(false);
  });

  it('checks every command: who sent it, its shape and how often', async () => {
    const table = await startedTable(deps);
    const guest = await connect(table.players[1]!);
    const host = await connect(table.players[0]!);

    expect(await send(guest, 'room.pause', { commandId: randomUUID() })).toMatchObject({
      ok: false,
      error: { code: 'forbidden' },
    });
    expect(await send(guest, 'ballot.put', { phaseId: 'x', seat: 1 })).toMatchObject({
      ok: false,
      error: { code: 'invalid-request' },
    });
    expect(await send(host, 'room.pause', { commandId: randomUUID() })).toEqual({ ok: true, data: { paused: true } });
    await vi.waitFor(() =>
      expect(guest.view().match!.paused).toEqual({ reason: 'host', remainingMs: 20_000 }),
    );
    const changes = () => guest.received.filter(([event]) => event === 'phase.changed');
    await vi.waitFor(() => expect(changes()).toHaveLength(1));
    expect(await send(host, 'room.resume', { commandId: randomUUID() })).toMatchObject({ ok: true });
    await vi.waitFor(() => expect(changes()).toHaveLength(2));
    expect(changes().map(([, change]) => (change as MatchView).paused?.reason ?? null)).toEqual(['host', null]);

    const replies = await Promise.all(
      Array.from({ length: 40 }, () => send(guest, 'room.pause', { commandId: randomUUID() })),
    );
    expect(replies.filter((reply) => !reply.ok && reply.error.code === 'rate-limited').length).toBeGreaterThan(0);
  });

  it('limits reports, and takes them only during the discussion', async () => {
    const table = await startedTable(deps);
    const players = [await connect(table.players[0]!)];
    const report = { kind: 'validity', prefix: 'K', valid: true };
    let [view] = await sync(players, table.roomId);
    const submit = () =>
      send(players[0]!, 'report.submit', { phaseId: view!.phaseId, report, commandId: randomUUID() });

    expect(await submit()).toMatchObject({ error: { code: 'wrong-state' } });
    [view] = await tick(players, table.roomId);
    for (let sent = 0; sent < 12; sent += 1) expect(await submit()).toMatchObject({ ok: true });
    expect(await submit()).toMatchObject({ error: { code: 'too-many-reports' } });
  });

  it('notices who has dropped, pauses, passes on the host and drops a replaced device', async () => {
    const table = await startedTable(deps);
    const players = await table5(table);
    const seatsOnline = () => players[1]!.view().connected;
    await vi.waitFor(() => expect(seatsOnline()).toHaveLength(5));

    players[0]!.socket.disconnect();
    await vi.waitFor(() => expect(seatsOnline()).toEqual([2, 3, 4, 5]));
    await vi.waitFor(async () => {
      const { rows } = await testDb.db.query(
        'SELECT seat FROM seats WHERE room_id = $1 AND absent_since IS NOT NULL',
        [table.roomId],
      );
      expect(rows).toEqual([{ seat: 1 }]);
    });
    clock.advance(30);
    await expireGrace(deps, (error) => {
      throw error;
    });
    await vi.waitFor(() => expect(players[1]!.view().match!.paused?.reason).toBe('disconnect'));
    expect(players[1]!.view().players.find((player) => player.host)!.seat).toBe(2);
    expect(await send(players[1]!, 'room.resume', { commandId: randomUUID() })).toMatchObject({ ok: true });

    const { recoveryToken } = await createRecovery(deps, table.roomId, table.players[2]!.sessionToken);
    const back = await recoverSeat(deps, table.roomId, { recoveryToken, commandId: randomUUID() });
    await vi.waitFor(() => expect(players[2]!.socket.connected).toBe(false));
    expect(players[2]!.received.at(-1)![0]).toBe('session.ended');
    const returned = await connect(back);
    expect(returned.view().seat).toBe(3);
  });

  it('keeps at most three connections open for one sign-in', async () => {
    const table = await fillRoom(deps, 1);
    const tabs: Player[] = [];
    for (let tab = 0; tab < 4; tab += 1) tabs.push(await connect(table.players[0]!));
    await vi.waitFor(() => expect(tabs.filter((tab) => tab.socket.connected)).toHaveLength(3));
  });
});
