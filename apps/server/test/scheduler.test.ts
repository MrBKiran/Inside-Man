import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { buildServer } from '../src/server.js';
import { Clock, createTestDb, describeDb, startedTable, stored, testRandom, type TestDb } from './support.js';

describeDb('phase clock', () => {
  let testDb: TestDb;

  beforeAll(async () => {
    testDb = await createTestDb();
  });
  afterAll(async () => testDb.drop());

  it('ends a phase by itself, including one that started before the server did', async () => {
    const clock = new Clock();
    const deps = { db: testDb.db, now: clock.now, random: testRandom() };
    const table = await startedTable(deps);
    const app = await buildServer(deps, { allowedOrigins: [], tickMs: 20 });
    try {
      clock.advance(20);
      await vi.waitFor(async () =>
        expect((await stored(deps, table.roomId)).phase.name).toBe('discussion'),
      );
    } finally {
      await app.close();
    }
  });
});
