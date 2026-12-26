/**
 * Ends timed phases and reconnect graces, and deletes expired rooms. It reads what is due from the
 * database each time, so no timer lives only in memory.
 */
import type { FastifyBaseLogger } from 'fastify';
import type { Deps } from '../services/deps.js';
import { advanceDuePhases } from '../services/phases.js';
import { expireGrace } from '../services/presence.js';
import { purgeExpiredRooms } from '../services/retention.js';

export const TICK_MS = 250;
export const PURGE_EVERY_MS = 3_600_000;

export function startScheduler(
  deps: Deps,
  log: FastifyBaseLogger,
  intervalMs = TICK_MS,
  /** False when nothing can be due, so an unused server does not keep the database awake. */
  isAwake: () => boolean = () => true,
) {
  let stopped = false;
  let timer: NodeJS.Timeout | undefined;
  let running = Promise.resolve();
  let purgeAt = 0;

  const tick = async () => {
    try {
      if (isAwake()) {
        // Graces first: a match that must pause does so before its phase can end.
        await expireGrace(deps, (error, roomId) => {
          log.error({ reason: (error as Error).message, roomId }, 'could not act on a missing player');
        });
        await advanceDuePhases(deps, (error, roomId) => {
          log.error({ reason: (error as Error).message, roomId }, 'could not advance the phase');
        });
      }
      if (Date.now() >= purgeAt) {
        purgeAt = Date.now() + PURGE_EVERY_MS;
        const rooms = await purgeExpiredRooms(deps);
        if (rooms > 0) log.info({ rooms }, 'deleted expired rooms');
      }
    } catch (error) {
      log.error({ reason: (error as Error).message }, 'could not read what is due');
    }
    if (!stopped) schedule();
  };
  const schedule = () => {
    timer = setTimeout(() => (running = tick()), intervalMs);
  };
  schedule();

  return {
    async stop(): Promise<void> {
      stopped = true;
      clearTimeout(timer);
      await running;
    },
  };
}
