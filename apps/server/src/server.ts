/** The whole server: HTTP API, live connections and the phase clock. */
import type { FastifyInstance } from 'fastify';
import { buildApp, type AppOptions } from './http/app.js';
import { attachGateway } from './realtime/gateway.js';
import { startScheduler } from './realtime/scheduler.js';
import type { Deps } from './services/deps.js';
import { RoomEvents } from './services/events.js';
import { recoverAfterRestart } from './services/pause.js';

export interface ServerOptions extends AppOptions {
  /** How often due phases are checked. Null turns the clock off, so tests can drive it. */
  readonly tickMs?: number | null;
  readonly connectionsPerMinute?: number;
  /** How long after the last player or request the phase clock keeps reading the database. */
  readonly idleAfterMs?: number;
}

/** Longer than a dropped player's silence and reconnect grace together, so their match is paused first. */
export const IDLE_AFTER_MS = 120_000;

export async function buildServer(deps: Deps, options: ServerOptions): Promise<FastifyInstance> {
  const live = { ...deps, events: deps.events ?? new RoomEvents() };
  // Starting counts as activity: a restart gives every seat a fresh grace that must be acted on.
  let lastActive = Date.now();
  const app = await buildApp(live, { ...options, onApiRequest: () => (lastActive = Date.now()) });
  const interrupted = await recoverAfterRestart(live);
  if (interrupted > 0) app.log.info({ matches: interrupted }, 'paused matches interrupted by a restart');
  const gateway = attachGateway(app.server, live, {
    allowedOrigins: options.allowedOrigins,
    log: app.log,
    ...(options.trustProxy === undefined ? {} : { trustProxy: options.trustProxy }),
    ...(options.clientIpHeader === undefined ? {} : { clientIpHeader: options.clientIpHeader }),
    ...(options.connectionsPerMinute === undefined
      ? {}
      : { connectionsPerMinute: options.connectionsPerMinute }),
  });
  const isAwake = () => {
    if (gateway.connections() > 0) lastActive = Date.now();
    return Date.now() - lastActive < (options.idleAfterMs ?? IDLE_AFTER_MS);
  };
  const scheduler =
    options.tickMs === null ? null : startScheduler(live, app.log, options.tickMs, isAwake);
  app.addHook('preClose', async () => {
    await scheduler?.stop();
    await gateway.close();
  });
  // After the connections close, so what they did is included.
  app.addHook('onClose', async () => live.analytics?.close());
  return app;
}
