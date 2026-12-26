/**
 * Ends timed phases and reconnect graces. It reads what is due from the database each time, so no
 * timer lives only in memory.
 */
import type { FastifyBaseLogger } from 'fastify';
import type { Deps } from '../services/deps.js';
import { advanceDuePhases } from '../services/phases.js';
import { expireGrace } from '../services/presence.js';

export const TICK_MS = 250;

export function startScheduler(deps: Deps, log: FastifyBaseLogger, intervalMs = TICK_MS) {
  let stopped = false;
  let timer: NodeJS.Timeout | undefined;
  let running = Promise.resolve();

  const tick = async () => {
    try {
      // Graces first: a match that must pause does so before its phase can end.
      await expireGrace(deps, (error, roomId) => {
        log.error({ reason: (error as Error).message, roomId }, 'could not act on a missing player');
      });
      await advanceDuePhases(deps, (error, roomId) => {
        log.error({ reason: (error as Error).message, roomId }, 'could not advance the phase');
      });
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
