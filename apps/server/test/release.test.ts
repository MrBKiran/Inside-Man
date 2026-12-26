import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';
import { buildApp, type AppOptions } from '../src/http/app.js';
import { securityHeaders } from '../src/http/security.js';
import { Clock, createTestDb, describeDb, testRandom, type TestDb } from './support.js';

const ORIGIN = 'https://play.example.com';

describe('security headers', () => {
  it('limit the page to this origin and allow its own WebSocket', () => {
    const headers = securityHeaders([ORIGIN]);
    expect(headers['content-security-policy']).toContain("default-src 'self'");
    expect(headers['content-security-policy']).toContain("connect-src 'self' wss://play.example.com");
    expect(headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(headers['content-security-policy']).not.toContain('unsafe');
    expect(headers['strict-transport-security']).toBe('max-age=31536000');
  });

  it.each(['http://localhost:5173', 'https://localhost', 'https://192.168.1.20', 'https://[::1]:8443'])(
    'do not pin browsers to HTTPS for %s',
    (origin) => expect(securityHeaders([origin])['strict-transport-security']).toBeUndefined(),
  );
});

describe('configuration', () => {
  const DATABASE_URL = 'postgres://localhost/inside_man';

  it('writes origins the way a browser sends them', () => {
    const config = loadConfig({ DATABASE_URL, ALLOWED_ORIGINS: 'https://Play.Example.com:443/, http://a.test:8080' });
    expect(config.ALLOWED_ORIGINS).toEqual(['https://play.example.com', 'http://a.test:8080']);
  });

  it('refuses something that is not an origin', () => {
    expect(() => loadConfig({ DATABASE_URL, ALLOWED_ORIGINS: 'play.example.com' })).toThrow('ALLOWED_ORIGINS');
  });
});

describeDb('production serving', () => {
  let testDb: TestDb;
  let app: FastifyInstance;
  let directory: string;
  const build = (options: Partial<AppOptions>) =>
    buildApp({ db: testDb.db, now: new Clock().now, random: testRandom() }, { allowedOrigins: [ORIGIN], ...options });

  beforeAll(async () => {
    testDb = await createTestDb();
    directory = mkdtempSync(join(tmpdir(), 'inside-man-web-'));
    mkdirSync(join(directory, 'assets'));
    writeFileSync(join(directory, 'index.html'), '<title>Inside Man</title>');
    writeFileSync(join(directory, 'assets', 'app-1a2b.js'), 'export {};');
    writeFileSync(join(directory, 'lamps.svg'), '<svg/>');
    app = await build({ webDir: directory, trustProxy: true });
  });
  afterAll(async () => {
    await app.close();
    await testDb.drop();
    rmSync(directory, { recursive: true, force: true });
  });

  it('serves the client with its security headers, and caches only hashed files', async () => {
    const page = await app.inject({ url: '/' });
    expect(page.statusCode).toBe(200);
    expect(page.headers['content-type']).toContain('text/html');
    expect(page.headers['cache-control']).toBe('no-cache');
    expect(page.headers['content-security-policy']).toContain("default-src 'self'");

    const script = await app.inject({ url: '/assets/app-1a2b.js' });
    expect(script.headers['content-type']).toContain('text/javascript');
    expect(script.headers['cache-control']).toContain('immutable');
    expect((await app.inject({ url: '/lamps.svg' })).headers['content-type']).toBe('image/svg+xml');
  });

  it('gives a screen address the page, but never a server or missing asset address', async () => {
    const room = await app.inject({ url: `/room/${randomUUID()}` });
    expect(room.body).toContain('<title>Inside Man</title>');
    for (const url of ['/v1/nothing', '/assets/gone.js', '/health/extra', '/socket.io-x/../v1/nothing']) {
      const response = await app.inject({ url });
      expect(response.statusCode, url).toBe(404);
    }
  });

  it('cannot be asked for a file outside the client folder', async () => {
    for (const url of ['/../package.json', '/%2e%2e/%2e%2e/etc/passwd', '/assets/..%2f..%2findex.html']) {
      const response = await app.inject({ url });
      expect(response.body, url).not.toContain('root:');
      expect(response.body, url).not.toContain('"workspaces"');
    }
  });

  it('does not count page files against the request limit', async () => {
    for (let request = 0; request < 320; request += 1) await app.inject({ url: '/assets/app-1a2b.js' });
    expect((await app.inject({ url: '/assets/app-1a2b.js' })).statusCode).toBe(200);
    expect((await app.inject({ url: '/health' })).statusCode).toBe(200);
  });

  it('limits each visitor by the address the proxy added, whatever they claim in front of it', async () => {
    const create = (forwarded: string) =>
      app.inject({
        method: 'POST',
        url: '/v1/rooms',
        headers: { 'x-forwarded-for': forwarded },
        payload: { name: 'Ada' },
      });
    for (let request = 0; request < 10; request += 1) {
      expect((await create(`10.0.0.${request}, 203.0.113.7`)).statusCode).toBe(201);
    }
    expect((await create('10.0.0.99, 203.0.113.7')).statusCode).toBe(429);
    expect((await create('203.0.113.8')).statusCode).toBe(201);
  });

  it('refuses to start on a folder with no built client', async () => {
    await expect(build({ webDir: join(directory, 'assets') })).rejects.toThrow('index.html');
  });
});
