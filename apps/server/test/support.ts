import { randomUUID } from 'node:crypto';
import type { SeatCredentials } from '@inside-man/contracts';
import { NIGHT_FERRY_VARIANTS, solveRound, type RandomSource, type Route } from '@inside-man/engine';
import { describe } from 'vitest';
import { migrate } from '../src/db/migrator.js';
import { createPool, inTransaction, type Db } from '../src/db/pool.js';
import type { Deps } from '../src/services/deps.js';
import { castBallot, startMatch } from '../src/services/gameplay.js';
import { createInvitation, createRoom, joinRoom, setReady } from '../src/services/lobby.js';
import { loadMatch, type PhaseName, type StoredMatch } from '../src/services/matchStore.js';
import { advancePhase } from '../src/services/phases.js';

const url = process.env.TEST_DATABASE_URL;
if (!url && process.env.REQUIRE_DB === 'true') {
  throw new Error('REQUIRE_DB is set but TEST_DATABASE_URL is not');
}

/** Database suites are reported as skipped when no test database is configured. */
export const describeDb = url ? describe : describe.skip;

/** Deterministic and repeatable. Not for production. */
export function testRandom(): RandomSource {
  let calls = 0;
  return { nextInt: (max) => (calls++ * 7 + 3) % max };
}

export class Clock {
  private time = Date.parse('2027-01-01T12:00:00Z');
  readonly now = () => new Date(this.time);
  advance(seconds: number): void {
    this.time += seconds * 1000;
  }
}

export interface TestDb {
  readonly db: Db;
  /** A new pool on the same data, like a second or restarted server. */
  connect(): Db;
  /**
   * Holds the room's lock until every action is queued behind it, then releases it, so the actions
   * really do overlap. Fails if any action gets through without waiting for the lock.
   */
  race<T>(roomId: string, ...actions: (() => Promise<T>)[]): Promise<PromiseSettledResult<T>[]>;
  drop(): Promise<void>;
}

/** An isolated schema per suite, so suites can run in parallel on one database. */
export async function createTestDb(): Promise<TestDb> {
  const schema = `test_${randomUUID().replaceAll('-', '')}`;
  const admin = createPool(url!);
  await admin.query(`CREATE SCHEMA ${schema}`);
  const pools: Db[] = [];
  const connect = () => {
    const pool = createPool(url!, { options: `-c search_path=${schema}`, application_name: schema });
    pools.push(pool);
    return pool;
  };
  const db = connect();
  await migrate(db);
  return {
    db,
    connect,
    async race(roomId, ...actions) {
      const blocker = await db.connect();
      try {
        await blocker.query('BEGIN');
        await blocker.query('SELECT 1 FROM rooms WHERE id = $1 FOR UPDATE', [roomId]);
        const running = Promise.allSettled(actions.map((action) => action()));
        await waitForQueue(admin, schema, actions.length);
        await blocker.query('COMMIT');
        return await running;
      } finally {
        await blocker.query('ROLLBACK');
        blocker.release();
      }
    },
    async drop() {
      await Promise.all(pools.map((pool) => (pool.ended ? undefined : pool.end())));
      await admin.query(`DROP SCHEMA ${schema} CASCADE`);
      await admin.end();
    },
  };
}

async function waitForQueue(admin: Db, application: string, size: number): Promise<void> {
  for (let tries = 0; tries < 200; tries += 1) {
    const { rows } = await admin.query<{ waiting: number }>(
      `SELECT count(*)::int AS waiting FROM pg_stat_activity
       WHERE application_name = $1 AND wait_event_type = 'Lock'`,
      [application],
    );
    if (rows[0]!.waiting >= size) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error('the actions did not queue for the room lock');
}

/** The values of actions that must all have succeeded. */
export function values<T>(results: PromiseSettledResult<T>[]): T[] {
  return results.map((result) => {
    if (result.status === 'rejected') throw result.reason;
    return result.value;
  });
}

export interface Table {
  readonly roomId: string;
  /** Seat 1 first. Seat 1 is the host. */
  readonly players: readonly SeatCredentials[];
}

export async function invite(deps: Deps, host: SeatCredentials, name: string): Promise<SeatCredentials> {
  const { invitationToken } = await createInvitation(deps, host.roomId, host.sessionToken);
  return joinRoom(deps, host.roomId, { invitationToken, name, commandId: randomUUID() });
}

export async function fillRoom(deps: Deps, size = 5, untimed = false): Promise<Table> {
  const host = await createRoom(deps, { name: 'Player 1', untimed });
  const players = [host];
  for (let seat = 2; seat <= size; seat += 1) players.push(await invite(deps, host, `Player ${seat}`));
  return { roomId: host.roomId, players };
}

export async function readyAll(deps: Deps, table: Table): Promise<void> {
  for (const player of table.players) {
    await setReady(deps, table.roomId, player.sessionToken, { ready: true, commandId: randomUUID() });
  }
}

export async function startedTable(deps: Deps, untimed = false): Promise<Table> {
  const table = await fillRoom(deps, 5, untimed);
  await readyAll(deps, table);
  await startMatch(deps, table.roomId, table.players[0]!.sessionToken, { commandId: randomUUID() });
  return table;
}

export function answer(variant: 'A' | 'B' | 'C', round: number): Route {
  const mission = NIGHT_FERRY_VARIANTS[variant];
  const solution = solveRound(mission.rounds[round - 1]!, mission.priority);
  if (solution.status !== 'solved') throw new Error('fixture must have one answer');
  return solution.route;
}

export const stored = (deps: Deps, roomId: string): Promise<StoredMatch> =>
  inTransaction(deps.db, async (tx) => (await loadMatch(tx, roomId))!);

/** Lets the current timed phase run out and moves on, returning the phase it left. */
export async function expire(deps: Deps, clock: Clock, roomId: string): Promise<PhaseName> {
  const { phase } = await stored(deps, roomId);
  if (!phase.endsAt) throw new Error(`the ${phase.name} phase has no deadline`);
  clock.advance(Math.max(0, (phase.endsAt.getTime() - clock.now().getTime()) / 1000));
  const outcome = await advancePhase(deps, roomId, phase.id);
  if (outcome !== 'advanced') throw new Error(`could not leave ${phase.name}: ${outcome}`);
  return phase.name;
}

/** Runs timed phases out until the match reaches `target`. */
export async function reach(deps: Deps, clock: Clock, roomId: string, target: PhaseName): Promise<StoredMatch> {
  for (let steps = 0; steps < 10; steps += 1) {
    const match = await stored(deps, roomId);
    if (match.phase.name === target) return match;
    await expire(deps, clock, roomId);
  }
  throw new Error(`never reached ${target}`);
}

/** Every seat votes for the right route in all four rounds, and the match runs to its debrief. */
export async function playToEnd(deps: Deps, clock: Clock, table: Table): Promise<void> {
  for (let round = 1; round <= 4; round += 1) {
    const { variant, phase } = await reach(deps, clock, table.roomId, 'ballot');
    for (const player of table.players) {
      await castBallot(deps, table.roomId, player.sessionToken, {
        phaseId: phase.id,
        route: answer(variant, round),
        expectedRevision: 0,
        commandId: randomUUID(),
      });
    }
    await expire(deps, clock, table.roomId);
  }
  await reach(deps, clock, table.roomId, 'ended');
}
