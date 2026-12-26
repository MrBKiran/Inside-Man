import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { buildServer } from '../src/server.js';
import { resumeMatch } from '../src/services/phases.js';
import { Clock, createTestDb, describeDb, startedTable, stored, testRandom, type TestDb } from './support.js';

describeDb('phase clock', () => {
  let testDb: TestDb;

  beforeAll(async () => {
    testDb = await createTestDb();
  });
  afterAll(async () => testDb.drop());

  it('holds a match the server missed, then ends phases by itself once the host resumes', async () => {
    const clock = new Clock();
    const deps = { db: testDb.db, now: clock.now, random: testRandom() };
    const table = await startedTable(deps);
    clock.advance(600);
    const app = await buildServer(deps, { allowedOrigins: [], tickMs: 20 });
    try {
      const { phase } = await stored(deps, table.roomId);
      expect(phase).toMatchObject({ name: 'briefing', endsAt: null, pause: { reason: 'restart', remainingMs: 20_000 } });

      await resumeMatch(deps, table.roomId, table.players[0]!.sessionToken, { commandId: crypto.randomUUID() });
      clock.advance(20);
      await vi.waitFor(async () =>
        expect((await stored(deps, table.roomId)).phase.name).toBe('discussion'),
      );
    } finally {
      await app.close();
    }
  });
});
