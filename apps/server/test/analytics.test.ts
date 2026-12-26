import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/http/app.js';
import { deviceOf, postHogAnalytics, type PostHogOptions } from '../src/services/analytics.js';
import { rematch, startMatch } from '../src/services/gameplay.js';
import { Clock, createTestDb, describeDb, playToEnd, startedTable, testRandom, type TestDb } from './support.js';

interface Sent {
  event: string;
  distinct_id: string;
  properties: Record<string, unknown>;
}

/** The real sender, with the network replaced, so the tests read exactly what would leave. */
function recorder(overrides: Partial<PostHogOptions> = {}) {
  const bodies: string[] = [];
  const errors: string[] = [];
  const analytics = postHogAnalytics({
    key: 'phc_test',
    host: 'https://posthog.test',
    onError: (reason) => errors.push(reason),
    send: async (_url, init) => {
      bodies.push(init!.body as string);
      return new Response('{}');
    },
    ...overrides,
  });
  const events = async (): Promise<Sent[]> => {
    await analytics.close();
    return bodies.flatMap((body) => (JSON.parse(body) as { batch: Sent[] }).batch);
  };
  return { analytics, bodies, errors, events };
}

const PHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) Mobile/15E148';

describe('usage counts', () => {
  it('are anonymous: no person profile, no location, and no address or browser', async () => {
    const { analytics, bodies, events } = recorder();
    analytics.page('join', { address: '203.0.113.7', userAgent: PHONE });
    analytics.page('home', { address: '203.0.113.7', userAgent: PHONE });
    analytics.page('home', { address: '203.0.113.8', userAgent: PHONE });
    const [first, second, other] = await events();
    expect(first).toMatchObject({
      event: 'page_viewed',
      properties: { screen: 'join', device: 'phone', $process_person_profile: false, $geoip_disable: true },
    });
    expect(second!.distinct_id).toBe(first!.distinct_id);
    expect(other!.distinct_id).not.toBe(first!.distinct_id);
    expect(bodies.join()).not.toContain('203.0.113');
    expect(bodies.join()).not.toContain('iPhone');
  });

  it('tell phones, tablets and computers apart', () => {
    expect(deviceOf(PHONE)).toBe('phone');
    expect(deviceOf('Mozilla/5.0 (iPad; CPU OS 19_0 like Mac OS X)')).toBe('tablet');
    expect(deviceOf('Mozilla/5.0 (Windows NT 10.0; Win64; x64)')).toBe('desktop');
  });

  it('never break the game when the service is unreachable', async () => {
    const { analytics, errors, events } = recorder({
      send: async () => {
        throw new Error('offline');
      },
    });
    analytics.room(randomUUID(), { name: 'rematch_started' });
    await expect(events()).resolves.toEqual([]);
    expect(errors).toEqual(['offline']);
  });
});

describeDb('usage counts from a whole match', () => {
  let testDb: TestDb;
  beforeAll(async () => {
    testDb = await createTestDb();
  });
  afterAll(async () => testDb.drop());

  it('count each step once and carry nothing secret', async () => {
    const { analytics, bodies, events } = recorder();
    const clock = new Clock();
    const deps = { db: testDb.db, now: clock.now, random: testRandom(), analytics };
    const table = await startedTable(deps);
    await playToEnd(deps, clock, table);
    const host = table.players[0]!.sessionToken;
    const command = { commandId: randomUUID() };
    await rematch(deps, table.roomId, host, command);
    await rematch(deps, table.roomId, host, command); // A repeated request is not a second rematch.

    const sent = await events();
    const names = sent.map((event) => event.event);
    expect(names).toEqual([
      'room_created',
      ...Array<string>(4).fill('player_joined'),
      'match_started',
      'match_finished',
      'rematch_started',
    ]);
    expect(sent.find((event) => event.event === 'match_finished')!.properties).toMatchObject({ ranked: true });
    expect(new Set(sent.map((event) => event.distinct_id)).size).toBe(1);

    // Only these may ever appear. A new property must be added here on purpose.
    const allowed = ['app', '$process_person_profile', '$geoip_disable', 'untimed', 'players', 'ranked'];
    for (const event of sent) expect(allowed).toEqual(expect.arrayContaining(Object.keys(event.properties)));
    const all = bodies.join();
    for (const secret of [table.roomId, ...table.players.map((player) => player.sessionToken), 'Player ']) {
      expect(all).not.toContain(secret);
    }
  });

  it('does not count a start that was refused', async () => {
    const { analytics, events } = recorder();
    const deps = { db: testDb.db, now: new Clock().now, random: testRandom(), analytics };
    const table = await startedTable(deps);
    await expect(
      startMatch(deps, table.roomId, table.players[0]!.sessionToken, { commandId: randomUUID() }),
    ).rejects.toThrow();
    expect((await events()).filter((event) => event.event === 'match_started')).toHaveLength(1);
  });

  it('counts people opening screens, and no bots, assets or health checks', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'inside-man-pages-'));
    writeFileSync(join(directory, 'index.html'), '<title>Inside Man</title>');
    const { analytics, bodies, events } = recorder();
    const app: FastifyInstance = await buildApp(
      { db: testDb.db, now: new Clock().now, random: testRandom(), analytics },
      { allowedOrigins: [], webDir: directory },
    );
    try {
      const roomId = randomUUID();
      const open = (url: string, agent = PHONE, accept = 'text/html,*/*') =>
        app.inject({ url, headers: { 'user-agent': agent, accept } });
      await open('/');
      await open(`/room/${roomId}?x=1`);
      await open('/', 'Mozilla/5.0 (compatible; UptimeRobot/2.0)');
      await open('/', PHONE, '*/*');
      await open('/wp-admin');
      await open('/ping');
      const screens = (await events()).map((event) => event.properties.screen);
      expect(screens).toEqual(['home', 'room']);
      expect(bodies.join()).not.toContain(roomId);
    } finally {
      await app.close();
      rmSync(directory, { recursive: true, force: true });
    }
  });
});

it('sends on its own timer while the server runs', async () => {
  vi.useFakeTimers();
  try {
    const { analytics, bodies } = recorder({ flushMs: 1000 });
    analytics.room(randomUUID(), { name: 'seat_recovered' });
    await vi.advanceTimersByTimeAsync(1000);
    expect(bodies).toHaveLength(1);
    await analytics.close();
  } finally {
    vi.useRealTimers();
  }
});
