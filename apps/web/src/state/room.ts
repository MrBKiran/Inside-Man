/** One seat's live connection to its room. The server's view is the only game state kept. */
import type {
  Ack,
  ClientToServerEvents,
  LiveRoomView,
  SeatCredentials,
  ServerToClientEvents,
} from '@inside-man/contracts';
import { io, type Socket } from 'socket.io-client';
import { createStore, type StoreApi } from 'zustand/vanilla';
import { clockOffset } from '../lib/clock.js';
import { newId } from '../lib/ids.js';
import { forgetSeat } from '../lib/session.js';

export type Link = 'connecting' | 'live' | 'reconnecting' | 'signed-out';

export interface RoomState {
  readonly link: Link;
  readonly view: LiveRoomView | null;
  /** Server clock minus browser clock, in milliseconds. */
  readonly offset: number;
}

type Events = keyof ClientToServerEvents;
export type CommandInput<E extends Events> = Omit<Parameters<ClientToServerEvents[E]>[0], 'commandId'>;
export type CommandReply<E extends Events> = Parameters<Parameters<ClientToServerEvents[E]>[1]>[0];
export type Send = <E extends Events>(event: E, input: CommandInput<E>) => Promise<CommandReply<E>>;

export interface RoomConnection {
  readonly store: StoreApi<RoomState>;
  readonly send: Send;
  close(): void;
}

export type RoomSocket = Socket<ServerToClientEvents, ClientToServerEvents>;
export type SocketFactory = (auth: { roomId: string; sessionToken: string }) => RoomSocket;

export const ACK_TIMEOUT_MS = 8000;

const openSocket: SocketFactory = (auth) => io({ auth }) as RoomSocket;

const failed = (code: string, message: string): Ack<never> => ({ ok: false, error: { code, message } });

export function connectRoom(seat: SeatCredentials, factory: SocketFactory = openSocket): RoomConnection {
  const store = createStore<RoomState>(() => ({ link: 'connecting', view: null, offset: 0 }));
  const socket = factory({ roomId: seat.roomId, sessionToken: seat.sessionToken });
  let retry: ReturnType<typeof setTimeout> | undefined;
  let delay = 1000;
  let over = false;

  function signedOut(): void {
    over = true;
    clearTimeout(retry);
    forgetSeat(seat);
    store.setState({ link: 'signed-out' });
    socket.disconnect();
  }

  /** Socket.IO reconnects after a lost network, but not when the server closed or refused us. */
  function retryLater(): void {
    clearTimeout(retry);
    retry = setTimeout(() => socket.connect(), delay);
    delay = Math.min(delay * 2, 10_000);
  }

  socket.on('room.view', (view) => {
    delay = 1000;
    store.setState({ view, offset: clockOffset(view.serverTime), link: 'live' });
  });
  socket.on('session.ended', signedOut);
  socket.on('disconnect', (reason) => {
    if (over) return;
    store.setState({ link: 'reconnecting' });
    if (reason === 'io server disconnect') retryLater();
  });
  socket.on('connect_error', (error) => {
    if (over) return;
    const code = (error as Error & { data?: { code?: string } }).data?.code;
    if (code === 'unauthorized') return signedOut();
    store.setState({ link: 'reconnecting' });
    if (!socket.active) retryLater();
  });

  /** Unanswered commands keep their ID, so pressing again cannot act twice. */
  const unanswered = new Map<string, string>();
  const send: Send = async (event, input) => {
    type Reply = CommandReply<typeof event>;
    if (!socket.connected) {
      return failed('offline', 'You are offline. Wait for the connection to return.') as Reply;
    }
    const key = `${event}:${JSON.stringify(input)}`;
    const commandId = unanswered.get(key) ?? newId();
    unanswered.set(key, commandId);
    try {
      // The event and its input are paired by `Send`; Socket.IO's own types cannot follow that.
      const emitter = socket.timeout(ACK_TIMEOUT_MS) as unknown as {
        emitWithAck(name: string, body: object): Promise<Reply>;
      };
      const reply = await emitter.emitWithAck(event, { ...input, commandId });
      unanswered.delete(key);
      return reply;
    } catch {
      return failed('no-reply', 'The server did not answer. Try again.') as Reply;
    }
  };

  return {
    store,
    send,
    close() {
      over = true;
      clearTimeout(retry);
      socket.removeAllListeners();
      socket.disconnect();
    },
  };
}
