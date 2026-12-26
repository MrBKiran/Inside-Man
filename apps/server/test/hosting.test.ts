/** What a free host needs: its own address header, a check that leaves the database asleep, and an idle clock. */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../src/config.js';
import { buildApp } from '../src/http/app.js';
import { clientAddress } from '../src/http/clientIp.js';
import { buildServer } from '../src/server.js';
import type { Db } from '../src/db/pool.js';
import { Clock, createTestDb, describeDb, testRandom, type TestDb } from './support.js';

const DATABASE_URL = 'postgres://localhost/inside_man';

describe('hosting configuration', () => {
  const render = { DATABASE_URL, RENDER: 'true', RENDER_EXTERNAL_URL: 'https://inside-man.onrender.com' };

  it('needs no address settings on Render', () => {
    expect(loadConfig(render)).toMatchObject({
      ALLOWED_ORIGINS: ['https://inside-man.onrender.com'],
      CLIENT_IP_HEADER: 'cf-connecting-ip',
    });
    expect(loadConfig({ ...render, ALLOWED_ORIGINS: 'https://play.example.com' }).ALLOWED_ORIGINS).toEqual([
      'https://play.example.com',
    ]);
  });

  it('believes no address header elsewhere, and treats an empty key as none', () => {
    const config = loadConfig({ DATABASE_URL, POSTHOG_KEY: '' });
    expect(config.CLIENT_IP_HEADER).toBeUndefined();
    expect(config.POSTHOG_KEY).toBeUndefined();
    expect(() => loadConfig({ DATABASE_URL, POSTHOG_KEY: 'phx_personal' })).toThrow('POSTHOG_KEY');
  });

  it('takes the named header only when it holds one address', () => {
    const headers = { 'cf-connecting-ip': '203.0.113.7' };
    expect(clientAddress(headers, 'cf-connecting-ip', '10.0.0.1')).toBe('203.0.113.7');
    expect(clientAddress(headers, undefined, '10.0.0.1')).toBe('10.0.0.1');
    expect(clientAddress({ 'cf-connecting-ip': 'x, 1.2.3.4' }, 'cf-connecting-ip', '10.0.0.1')).toBe('10.0.0.1');
  });
});

describeDb('a sleeping host', () => {
  let testDb: TestDb;
  beforeAll(async () => {
    testDb = await createTestDb();
  });
  afterAll(async () => testDb.drop());

  const deps = (db: Db) => ({ db, now: new Clock().now, random: testRandom() });

  it('limits each caller by their own address behind shared proxies', async () => {
    const app = await buildApp(deps(testDb.db), { allowedOrigins: [], clientIpHeader: 'cf-connecting-ip' });
    try {
      const create = (address: string) =>
        app.inject({
          method: 'POST',
          url: '/v1/rooms',
          headers: { 'cf-connecting-ip': address },
          payload: { name: 'Ada' },
        });
      for (let i = 0; i < 10; i += 1) expect((await create('203.0.113.1')).statusCode).toBe(201);
      expect((await create('203.0.113.1')).statusCode).toBe(429);
      expect((await create('203.0.113.2')).statusCode).toBe(201);
    } finally {
      await app.close();
    }
  });

  it('answers a ping, and stops reading the database once nobody is there', async () => {
    const db = testDb.connect();
    const app = await buildServer(deps(db), { allowedOrigins: [], tickMs: 10, idleAfterMs: 200 });
    try {
      await app.ready();
      const query = vi.spyOn(db, 'query');
      await vi.waitFor(() => expect(query).toHaveBeenCalled());
      await new Promise((resolve) => setTimeout(resolve, 400));
      query.mockClear();
      expect((await app.inject({ url: '/ping' })).json()).toEqual({ status: 'ok' });
      await new Promise((resolve) => setTimeout(resolve, 200));
      expect(query).not.toHaveBeenCalled();

      // Someone using the API wakes the clock again.
      await app.inject({ method: 'POST', url: '/v1/rooms', payload: { name: 'Ada' } });
      await vi.waitFor(() => expect(query).toHaveBeenCalled());
    } finally {
      await app.close();
    }
  });
});
