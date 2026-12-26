import rateLimit from '@fastify/rate-limit';
import Fastify, { type FastifyInstance, type FastifyServerOptions } from 'fastify';
import type { Deps } from '../services/deps.js';
import { registerClient } from './client.js';
import { errorBody, handleError } from './errors.js';
import { registerRoutes } from './routes.js';
import { securityHeaders } from './security.js';

export interface AppOptions {
  readonly allowedOrigins: readonly string[];
  readonly logger?: FastifyServerOptions['logger'];
  /** True when exactly one reverse proxy sits in front, so the client's address is the one it added. */
  readonly trustProxy?: boolean;
  /** The built web client to serve. Without it the server is the API only, as in development. */
  readonly webDir?: string;
}

export async function buildApp(deps: Deps, options: AppOptions): Promise<FastifyInstance> {
  const app = Fastify({
    logger: options.logger ?? false,
    // Only the connecting proxy is believed: anything further left in X-Forwarded-For is the caller's.
    trustProxy: options.trustProxy ? (_address: string, hop: number) => hop === 0 : false,
    bodyLimit: 4096,
  });

  app.setErrorHandler(handleError);
  app.setNotFoundHandler((_request, reply) => reply.code(404).send(errorBody('not-found', 'Not found')));

  const headers = securityHeaders(options.allowedOrigins);
  app.addHook('onRequest', async (request, reply) => {
    reply.headers(headers).header('cache-control', 'no-store');
    const { origin } = request.headers;
    if (request.url.startsWith('/v1/') && origin !== undefined && !options.allowedOrigins.includes(origin)) {
      return reply.code(403).send(errorBody('forbidden-origin', 'This site may not use the API'));
    }
  });

  await app.register(rateLimit, { max: 300, timeWindow: '1 minute' });

  app.get('/health', async (request, reply) => {
    try {
      await deps.db.query('SELECT 1');
      return { status: 'ok' };
    } catch {
      request.log.error('database unreachable');
      return reply.code(503).send(errorBody('unavailable', 'Database unreachable'));
    }
  });

  registerRoutes(app, deps);
  if (options.webDir !== undefined) registerClient(app, options.webDir);
  return app;
}
