import {
  commandRequest,
  createRoomRequest,
  joinRoomRequest,
  readyRequest,
  recoverRequest,
  roomParams,
  secretToken,
} from '@inside-man/contracts';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Deps } from '../services/deps.js';
import { AppError } from '../services/errors.js';
import { startMatch } from '../services/gameplay.js';
import { getMatchHistory } from '../services/history.js';
import { createInvitation, createRoom, joinRoom, leaveRoom, setReady } from '../services/lobby.js';
import { createRecovery, recoverSeat } from '../services/recovery.js';
import { getRoomView } from '../services/views.js';

function bearerToken(request: FastifyRequest): string {
  const [scheme, value] = request.headers.authorization?.split(' ') ?? [];
  const token = secretToken.safeParse(value);
  if (scheme !== 'Bearer' || !token.success) {
    throw new AppError('unauthorized', 'Sign in to this room again');
  }
  return token.data;
}

const roomOf = (request: FastifyRequest) => roomParams.parse(request.params).roomId;
const perMinute = (max: number) => ({ config: { rateLimit: { max, timeWindow: '1 minute' } } });

/** HTTP only translates: every decision is made by the services. */
export function registerRoutes(app: FastifyInstance, deps: Deps): void {
  app.post('/v1/rooms', perMinute(10), async (request, reply) => {
    const body = createRoomRequest.parse(request.body);
    return reply.code(201).send(await createRoom(deps, body));
  });

  app.post('/v1/rooms/:roomId/invitations', perMinute(30), async (request, reply) => {
    const invitation = await createInvitation(deps, roomOf(request), bearerToken(request));
    return reply.code(201).send(invitation);
  });

  app.post('/v1/rooms/:roomId/join', perMinute(20), async (request, reply) => {
    const body = joinRoomRequest.parse(request.body);
    return reply.code(201).send(await joinRoom(deps, roomOf(request), body));
  });

  app.get('/v1/rooms/:roomId/me', async (request) =>
    getRoomView(deps, roomOf(request), bearerToken(request)),
  );

  app.post('/v1/rooms/:roomId/me/recovery', perMinute(30), async (request, reply) => {
    const recovery = await createRecovery(deps, roomOf(request), bearerToken(request));
    return reply.code(201).send(recovery);
  });

  app.post('/v1/rooms/:roomId/recover', perMinute(20), async (request, reply) => {
    const body = recoverRequest.parse(request.body);
    return reply.code(201).send(await recoverSeat(deps, roomOf(request), body));
  });

  app.get('/v1/rooms/:roomId/history', async (request) =>
    getMatchHistory(deps, roomOf(request), bearerToken(request)),
  );

  app.delete('/v1/rooms/:roomId/me', async (request, reply) => {
    await leaveRoom(deps, roomOf(request), bearerToken(request));
    return reply.code(204).send();
  });

  app.put('/v1/rooms/:roomId/ready', async (request) => {
    const token = bearerToken(request);
    return setReady(deps, roomOf(request), token, readyRequest.parse(request.body));
  });

  app.post('/v1/rooms/:roomId/start', async (request) => {
    const token = bearerToken(request);
    return startMatch(deps, roomOf(request), token, commandRequest.parse(request.body));
  });
}
