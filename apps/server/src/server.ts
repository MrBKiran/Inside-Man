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
}

export async function buildServer(deps: Deps, options: ServerOptions): Promise<FastifyInstance> {
  const live = { ...deps, events: deps.events ?? new RoomEvents() };
  const app = await buildApp(live, options);
  const interrupted = await recoverAfterRestart(live);
  if (interrupted > 0) app.log.info({ matches: interrupted }, 'paused matches interrupted by a restart');
  const gateway = attachGateway(app.server, live, {
    allowedOrigins: options.allowedOrigins,
    log: app.log,
    ...(options.trustProxy === undefined ? {} : { trustProxy: options.trustProxy }),
    ...(options.connectionsPerMinute === undefined
      ? {}
      : { connectionsPerMinute: options.connectionsPerMinute }),
  });
  const scheduler =
    options.tickMs === null ? null : startScheduler(live, app.log, options.tickMs);
  app.addHook('preClose', async () => {
    await scheduler?.stop();
    await gateway.close();
  });
  return app;
}
