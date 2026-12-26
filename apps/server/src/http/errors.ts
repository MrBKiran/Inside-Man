import type { ErrorBody } from '@inside-man/contracts';
import type { FastifyError, FastifyReply, FastifyRequest } from 'fastify';
import { ZodError } from 'zod';
import { AppError, type AppErrorCode } from '../services/errors.js';

const STATUS: Record<AppErrorCode, number> = {
  unauthorized: 401,
  forbidden: 403,
  'invalid-invitation': 403,
  'invalid-recovery': 403,
  'room-full': 409,
  'name-taken': 409,
  'wrong-state': 409,
  'not-ready': 409,
  'command-reused': 409,
  'too-many-invitations': 429,
  'stale-phase': 409,
  'too-many-reports': 429,
};

export function errorBody(code: string, message: string): ErrorBody {
  return { error: { code, message } };
}

/** Clients get a short code and message. Internal detail goes to the log, never the response. */
export function handleError(error: unknown, request: FastifyRequest, reply: FastifyReply): FastifyReply {
  if (error instanceof AppError) {
    return reply.code(STATUS[error.code]).send(errorBody(error.code, error.message));
  }
  if (error instanceof ZodError) {
    const fields = [...new Set(error.issues.map((issue) => issue.path.join('.') || 'body'))];
    return reply.code(400).send(errorBody('invalid-request', `Check: ${fields.join(', ')}`));
  }
  const { statusCode, name, message, code, stack } = error as FastifyError;
  if (statusCode === 429) {
    return reply.code(429).send(errorBody('rate-limited', 'Too many requests. Try again shortly.'));
  }
  if (statusCode !== undefined && statusCode >= 400 && statusCode < 500) {
    return reply.code(statusCode).send(errorBody('invalid-request', 'The request could not be read'));
  }
  // Database errors carry row values in other properties, so only these fields are logged.
  request.log.error({ failure: { name, message, code, stack } }, 'request failed');
  return reply.code(500).send(errorBody('server-error', 'Something went wrong on the server'));
}
