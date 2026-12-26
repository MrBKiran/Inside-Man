/**
 * Ends timed phases. It reads what is due from the database each time, so no timer is lost on a
 * restart and a phase that ran out while the server was down moves on at start-up.
 */
import type { FastifyBaseLogger } from 'fastify';
import type { Deps } from '../services/deps.js';
import { advanceDuePhases } from '../services/phases.js';

export const TICK_MS = 250;

export function startScheduler(deps: Deps, log: FastifyBaseLogger, intervalMs = TICK_MS) {
  let stopped = false;
  let timer: NodeJS.Timeout | undefined;
  let running = Promise.resolve();

  const tick = async () => {
    try {
      await advanceDuePhases(deps, (error, roomId) => {
        log.error({ reason: (error as Error).message, roomId }, 'could not advance the phase');
      });
    } catch (error) {
      log.error({ reason: (error as Error).message }, 'could not read due phases');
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
