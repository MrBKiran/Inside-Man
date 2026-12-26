/**
 * Socket.IO transport. It authenticates, validates and replies; every decision is made by the
 * services. State goes to each socket separately, never to a whole room.
 */
import type { Server as HttpServer } from 'node:http';
import {
  ballotRequest,
  commandRequest,
  phaseRequest,
  readyRequest,
  reportRequest,
  socketAuth,
  type Ack,
  type ErrorBody,
  type ServerToClientEvents,
} from '@inside-man/contracts';
import type { Seat } from '@inside-man/engine';
import type { FastifyBaseLogger } from 'fastify';
import { Server, type Socket } from 'socket.io';
import { ZodError, type ZodType } from 'zod';
import { clientAddress } from '../http/clientIp.js';
import { asSeat } from '../services/commands.js';
import type { Deps } from '../services/deps.js';
import { AppError } from '../services/errors.js';
import type { RoomEvents } from '../services/events.js';
import { castBallot, rematch, startMatch, submitReport } from '../services/gameplay.js';
import { setReady } from '../services/lobby.js';
import { markDone, pauseMatch, resumeMatch } from '../services/phases.js';
import { setPresence } from '../services/presence.js';
import { getSessionViews } from '../services/views.js';
import { WindowLimiter } from './limiter.js';

export const MAX_SOCKETS_PER_SESSION = 3;
const COMMANDS_PER_10_SECONDS = 30;
/** A silent connection is noticed within about 20 seconds; the reconnect grace starts after that. */
const PING_MS = 10_000;

interface SocketData {
  roomId: string;
  sessionId: string;
  token: string;
  seat: Seat;
  /** The phase and pause state this socket last heard about. */
  phase?: string;
}

type Incoming = Record<string, (input: unknown, ack: unknown) => void>;
type LiveSocket = Socket<Incoming, ServerToClientEvents, Record<never, never>, SocketData>;

export interface GatewayOptions {
  readonly allowedOrigins: readonly string[];
  readonly trustProxy?: boolean;
  readonly clientIpHeader?: string;
  readonly log: FastifyBaseLogger;
  readonly connectionsPerMinute?: number;
}

export interface Gateway {
  /** Live connections right now. */
  connections(): number;
  close(): Promise<void>;
}

const roomKey = (roomId: string) => `room:${roomId}`;

function connectError(code: string, message: string): Error {
  return Object.assign(new Error(message), { data: { code, message } });
}

export function attachGateway(
  server: HttpServer,
  deps: Deps & { readonly events: RoomEvents },
  options: GatewayOptions,
): Gateway {
  const { log } = options;
  const allowed = [...options.allowedOrigins];
  const io = new Server<Incoming, ServerToClientEvents, Record<never, never>, SocketData>(server, {
    cors: { origin: allowed },
    // WebSockets ignore CORS, so the origin is checked here as well.
    allowRequest: (request, decide) => {
      const { origin } = request.headers;
      decide(null, origin === undefined || allowed.includes(origin));
    },
    maxHttpBufferSize: 4096,
    pingInterval: PING_MS,
    pingTimeout: PING_MS,
    serveClient: false,
  });
  const connections = new WindowLimiter(options.connectionsPerMinute ?? 60, 60_000);
  let closed = false;

  const socketsIn = (roomId: string): LiveSocket[] =>
    [...(io.sockets.adapter.rooms.get(roomKey(roomId)) ?? [])].flatMap(
      (id) => io.sockets.sockets.get(id) ?? [],
    );

  async function push(roomId: string): Promise<void> {
    const sockets = socketsIn(roomId);
    if (sockets.length === 0) return;
    const views = await getSessionViews(deps, roomId, [...new Set(sockets.map((s) => s.data.sessionId))]);
    const connected = [...new Set(sockets.filter((s) => views.has(s.data.sessionId)).map((s) => s.data.seat))];
    connected.sort();
    for (const socket of sockets) {
      const view = views.get(socket.data.sessionId);
      if (!view) {
        socket.emit('session.ended');
        socket.disconnect(true);
        continue;
      }
      const { match } = view;
      if (match) {
        const { phase, phaseId, endsAt, paused } = match;
        const heard = `${phaseId}:${paused?.reason ?? ''}`;
        // A socket that has just connected learns the phase from the view alone.
        if (socket.data.phase !== undefined && socket.data.phase !== heard) {
          socket.emit('phase.changed', { phase, phaseId, endsAt, paused });
          if (phase === 'ended') socket.emit('debrief.ready');
        }
        socket.data.phase = heard;
      }
      socket.emit('room.view', { ...view, connected });
    }
  }

  const running = new Set<Promise<void>>();
  /** One run of `work` per room at a time. A call during a run makes it go round once more. */
  function oneAtATime(failure: string, work: (roomId: string) => Promise<void>): (roomId: string) => void {
    const jobs = new Map<string, { again: boolean }>();
    return (roomId) => {
      if (closed) return;
      const current = jobs.get(roomId);
      if (current) {
        current.again = true;
        return;
      }
      const job = { again: false };
      jobs.set(roomId, job);
      const done = (async () => {
        try {
          do {
            job.again = false;
            await work(roomId);
          } while (job.again && !closed);
        } catch (error) {
          log.error({ reason: (error as Error).message, roomId }, failure);
        } finally {
          jobs.delete(roomId);
        }
      })();
      void done.finally(() => running.delete(done));
      running.add(done);
    };
  }

  // One push at a time means a newer view can never be overtaken by an older one.
  const publish = oneAtATime('could not send room state', push);
  const unsubscribe = deps.events.subscribe(publish);
  // Reads the sockets when it runs, so a quick drop and return cannot be recorded in the wrong order.
  const presenceChanged = oneAtATime('could not record who is connected', async (roomId) => {
    try {
      await setPresence(deps, roomId, [...new Set(socketsIn(roomId).map((socket) => socket.data.seat))]);
    } finally {
      // A new connection still gets its view if the record could not be written.
      publish(roomId);
    }
  });

  io.use((socket, next) => {
    const forwarded = options.trustProxy ? socket.handshake.headers['x-forwarded-for'] : undefined;
    // The last entry is the one our own proxy added.
    const last = [forwarded].flat()[0]?.split(',').at(-1)?.trim() || socket.handshake.address;
    const address = clientAddress(socket.handshake.headers, options.clientIpHeader, last);
    if (!connections.allow(address)) return next(connectError('rate-limited', 'Too many connections'));
    const auth = socketAuth.safeParse(socket.handshake.auth);
    const refused = connectError('unauthorized', 'Sign in to this room again');
    if (!auth.success) return next(refused);
    const { roomId, sessionToken } = auth.data;
    asSeat(deps, roomId, sessionToken, async ({ session }) => session, 'SHARE').then(
      (session) => {
        Object.assign(socket.data, { roomId, token: sessionToken, sessionId: session.id, seat: session.seat });
        next();
      },
      (error: unknown) => {
        if (error instanceof AppError) return next(refused);
        log.error({ reason: (error as Error).message }, 'socket sign-in failed');
        next(connectError('server-error', 'Something went wrong on the server'));
      },
    );
  });

  function describe(error: unknown): ErrorBody['error'] {
    if (error instanceof AppError) return { code: error.code, message: error.message };
    if (error instanceof ZodError) {
      const fields = [...new Set(error.issues.map((issue) => issue.path.join('.') || 'body'))];
      return { code: 'invalid-request', message: `Check: ${fields.join(', ')}` };
    }
    const { name, message, stack } = error as Error;
    log.error({ failure: { name, message, stack } }, 'socket command failed');
    return { code: 'server-error', message: 'Something went wrong on the server' };
  }

  io.on('connection', (socket) => {
    const { roomId, sessionId, token } = socket.data;
    void socket.join(roomKey(roomId));
    const same = socketsIn(roomId).filter((other) => other.data.sessionId === sessionId);
    for (const extra of same.slice(0, -MAX_SOCKETS_PER_SESSION)) extra.disconnect(true);

    const budget = new WindowLimiter(COMMANDS_PER_10_SECONDS, 10_000);
    function on<T>(event: string, schema: ZodType<T>, run: (input: T) => Promise<unknown>): void {
      socket.on(event, (input: unknown, ack: unknown) => {
        if (typeof ack !== 'function') return;
        const reply = ack as (value: Ack<unknown>) => void;
        if (!budget.allow(socket.id)) {
          return reply({ ok: false, error: { code: 'rate-limited', message: 'Slow down a little' } });
        }
        void (async () => {
          try {
            reply({ ok: true, data: await run(schema.parse(input)) });
          } catch (error) {
            reply({ ok: false, error: describe(error) });
          }
        })();
      });
    }

    on('room.ready', readyRequest, (input) => setReady(deps, roomId, token, input));
    on('match.start', commandRequest, (input) => startMatch(deps, roomId, token, input));
    on('report.submit', reportRequest, (input) => submitReport(deps, roomId, token, input));
    on('ballot.put', ballotRequest, (input) => castBallot(deps, roomId, token, input));
    on('phase.done', phaseRequest, (input) => markDone(deps, roomId, token, input));
    on('room.pause', commandRequest, (input) => pauseMatch(deps, roomId, token, input));
    on('room.resume', commandRequest, (input) => resumeMatch(deps, roomId, token, input));
    on('room.rematch', commandRequest, (input) => rematch(deps, roomId, token, input));

    socket.on('disconnect', () => presenceChanged(roomId));
    presenceChanged(roomId);
  });

  return {
    connections: () => io.engine.clientsCount,
    async close() {
      closed = true;
      unsubscribe();
      io.disconnectSockets(true);
      // Closes the engine only: Fastify owns the HTTP server underneath.
      io.engine.close();
      await Promise.all(running);
    },
  };
}
