import rateLimit from '@fastify/rate-limit';
import Fastify, { type FastifyInstance, type FastifyServerOptions } from 'fastify';
import type { Deps } from '../services/deps.js';
import { errorBody, handleError } from './errors.js';
import { registerRoutes } from './routes.js';

export interface AppOptions {
  readonly allowedOrigins: readonly string[];
  readonly logger?: FastifyServerOptions['logger'];
  readonly trustProxy?: boolean;
}

export async function buildApp(deps: Deps, options: AppOptions): Promise<FastifyInstance> {
  const app = Fastify({
    logger: options.logger ?? false,
    trustProxy: options.trustProxy ?? false,
    bodyLimit: 4096,
  });

  app.setErrorHandler(handleError);
  app.setNotFoundHandler((_request, reply) => reply.code(404).send(errorBody('not-found', 'Not found')));

  app.addHook('onRequest', async (request, reply) => {
    reply.header('cache-control', 'no-store').header('x-content-type-options', 'nosniff');
    const { origin } = request.headers;
    if (origin !== undefined && !options.allowedOrigins.includes(origin)) {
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
  return app;
}
