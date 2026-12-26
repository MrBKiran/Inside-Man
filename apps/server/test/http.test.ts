import { randomUUID } from 'node:crypto';
import type { InvitationCreated, RoomView, SeatCredentials } from '@inside-man/contracts';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { buildApp } from '../src/http/app.js';
import { Clock, createTestDb, describeDb, testRandom, type TestDb } from './support.js';

const ORIGIN = 'http://localhost:5173';

describeDb('HTTP API', () => {
  let testDb: TestDb;
  let app: FastifyInstance;
  let log = '';

  beforeAll(async () => {
    testDb = await createTestDb();
    app = await buildApp(
      { db: testDb.db, now: new Clock().now, random: testRandom() },
      {
        allowedOrigins: [ORIGIN],
        logger: { level: 'trace', stream: { write: (line: string) => void (log += line) } },
      },
    );
  });
  afterAll(async () => {
    await app.close();
    await testDb.drop();
  });

  const call = (
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    url: string,
    options: { token?: string; body?: object; origin?: string; ip?: string } = {},
  ) =>
    app.inject({
      method,
      url,
      ...(options.body ? { payload: options.body } : {}),
      ...(options.ip ? { remoteAddress: options.ip } : {}),
      headers: {
        ...(options.token ? { authorization: `Bearer ${options.token}` } : {}),
        ...(options.origin ? { origin: options.origin } : {}),
      },
    });

  it('takes five players to a started match and shows each only their own secret', async () => {
    const host: SeatCredentials = (
      await call('POST', '/v1/rooms', { body: { name: 'One' }, origin: ORIGIN })
    ).json();
    const room = `/v1/rooms/${host.roomId}`;
    const players = [host];
    const invitations: string[] = [];
    for (const name of ['Two', 'Three', 'Four', 'Five']) {
      const invitation: InvitationCreated = (
        await call('POST', `${room}/invitations`, { token: host.sessionToken })
      ).json();
      invitations.push(invitation.invitationToken);
      const joined = await call('POST', `${room}/join`, {
        body: { invitationToken: invitation.invitationToken, name, commandId: randomUUID() },
      });
      expect(joined.statusCode).toBe(201);
      players.push(joined.json());
    }
    for (const player of players) {
      const response = await call('PUT', `${room}/ready`, {
        token: player.sessionToken,
        body: { ready: true, commandId: randomUUID() },
      });
      expect(response.statusCode).toBe(200);
    }
    const started = await call('POST', `${room}/start`, {
      token: host.sessionToken,
      body: { commandId: randomUUID() },
    });
    expect(started.statusCode).toBe(200);

    const responses = await Promise.all(
      players.map((player) => call('GET', `${room}/me`, { token: player.sessionToken })),
    );
    const views = responses.map((response) => response.json<RoomView>());

    expect(views.map((view) => view.seat)).toEqual([1, 2, 3, 4, 5]);
    expect(views.filter((view) => view.match!.you.allegiance === 'insider')).toHaveLength(1);
    expect(new Set(views[0]!.players.map((player) => player.job)).size).toBe(5);

    for (const [index, response] of responses.entries()) {
      // The exact field list: anything new in the payload has to be added here on purpose.
      const view = views[index]!;
      expect(Object.keys(view).sort()).toEqual(
        ['match', 'players', 'roomId', 'seat', 'serverTime', 'status', 'untimed'],
      );
      expect(Object.keys(view.match!).sort()).toEqual(
        ['attempt', 'debrief', 'doneNeeded', 'doneSeats', 'endsAt', 'paused', 'phase', 'phaseId', 'reports', 'results', 'round', 'status', 'you'],
      );
      expect(Object.keys(view.match!.you).sort()).toEqual(['allegiance', 'ballot', 'card']);
      expect(view.match!.you.card!.job).toBe(view.players[index]!.job);
      expect(view.match!.debrief).toBeNull();
      for (const player of view.players) {
        expect(Object.keys(player).sort()).toEqual(['host', 'job', 'name', 'ready', 'seat']);
      }
      expect(response.body.match(/insider|loyal/g)).toHaveLength(1);
      expect(response.body).not.toMatch(/variant|correct|score|insiders|tally/i);
      expect(response.headers['cache-control']).toBe('no-store');
    }

    for (const secret of [...players.map((player) => player.sessionToken), ...invitations]) {
      expect(log).not.toContain(secret);
    }
    expect(log).toContain('request completed');
  });

  it.each<[string, string | undefined]>([
    ['no token', undefined],
    ['a malformed token', 'nonsense'],
    ['an unknown token', 'x'.repeat(43)],
  ])('rejects %s', async (_label, token) => {
    const response = await call('GET', `/v1/rooms/${randomUUID()}/me`, token ? { token } : {});
    expect(response.statusCode).toBe(401);
    expect(response.json()).toEqual({
      error: { code: 'unauthorized', message: 'Sign in to this room again' },
    });
  });

  it.each<[string, object]>([
    ['a missing name', {}],
    ['a long name', { name: 'x'.repeat(25) }],
    ['an extra field', { name: 'Ok', seat: 3 }],
  ])('answers 400 to %s', async (_label, body) => {
    const response = await call('POST', '/v1/rooms', { body, ip: '10.0.0.2' });
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('invalid-request');
  });

  it('refuses other websites', async () => {
    const response = await call('POST', '/v1/rooms', {
      body: { name: 'One' },
      origin: 'https://evil.example',
    });
    expect(response.statusCode).toBe(403);
  });

  it('limits how fast one address can create rooms', async () => {
    const codes: number[] = [];
    for (let i = 0; i < 11; i += 1) {
      codes.push((await call('POST', '/v1/rooms', { body: { name: 'One' }, ip: '10.0.0.3' })).statusCode);
    }
    expect(codes).toEqual([...Array<number>(10).fill(201), 429]);
  });

  it('hides internal failures from the client', async () => {
    const broken = await buildApp(
      {
        db: { connect: () => Promise.reject(new Error('password=hunter2')) } as never,
        now: () => new Date(),
        random: testRandom(),
      },
      { allowedOrigins: [] },
    );
    const response = await broken.inject({
      method: 'POST',
      url: '/v1/rooms',
      payload: { name: 'One' },
    });
    expect(response.statusCode).toBe(500);
    expect(response.body).not.toContain('hunter2');
    await broken.close();
  });

  it('reports health', async () => {
    expect((await call('GET', '/health')).json()).toEqual({ status: 'ok' });
  });
});
