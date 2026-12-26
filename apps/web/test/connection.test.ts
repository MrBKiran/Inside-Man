// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { invitationLink } from '../src/api/http.js';
import { clockOffset, formatClock, remainingMs } from '../src/lib/clock.js';
import { newId } from '../src/lib/ids.js';
import { findSeat, forgetSeat, loadSeat, saveSeat } from '../src/lib/session.js';
import { connectRoom, type RoomSocket } from '../src/state/room.js';
import { match, view } from './fixtures.js';

const seat = { roomId: 'room-1', seat: 2 as const, sessionToken: 'first' };

/** Just enough of a Socket.IO client to play the server's side by hand. */
function fakeSocket() {
  const handlers = new Map<string, (...args: unknown[]) => void>();
  const emitWithAck = vi.fn<(event: string, body: { commandId: string }) => Promise<unknown>>();
  const socket = {
    connected: true,
    active: false,
    on: (event: string, handler: (...args: unknown[]) => void) => handlers.set(event, handler),
    connect: vi.fn(),
    disconnect: vi.fn(),
    removeAllListeners: () => handlers.clear(),
    timeout: () => ({ emitWithAck }),
  };
  return {
    socket,
    emitWithAck,
    factory: () => socket as unknown as RoomSocket,
    server: (event: string, ...args: unknown[]) => handlers.get(event)?.(...args),
  };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  forgetSeat(seat);
  localStorage.clear();
  sessionStorage.clear();
});

describe('room connection', () => {
  it('keeps the server view and corrects for a wrong browser clock', () => {
    vi.setSystemTime(Date.parse('2027-01-01T11:00:00Z'));
    const fake = fakeSocket();
    const room = connectRoom(seat, fake.factory);
    fake.server('room.view', view(null));
    expect(room.store.getState()).toMatchObject({ link: 'live', offset: 3_600_000 });
  });

  it('resends an unanswered command under the same ID', async () => {
    const fake = fakeSocket();
    const { send } = connectRoom(seat, fake.factory);
    fake.emitWithAck.mockRejectedValueOnce(new Error('timed out'));
    fake.emitWithAck.mockResolvedValue({ ok: true, data: { started: true } });

    expect(await send('match.start', {})).toMatchObject({ ok: false, error: { code: 'no-reply' } });
    await send('match.start', {});
    await send('match.start', {});
    const ids = fake.emitWithAck.mock.calls.map(([, body]) => body.commandId);
    expect(ids[1]).toBe(ids[0]);
    // Once answered, pressing again is a new action.
    expect(ids[2]).not.toBe(ids[1]);
  });

  it('queues nothing while offline', async () => {
    const fake = fakeSocket();
    const { send } = connectRoom(seat, fake.factory);
    fake.socket.connected = false;
    expect(await send('room.ready', { ready: true })).toMatchObject({ ok: false, error: { code: 'offline' } });
    expect(fake.emitWithAck).not.toHaveBeenCalled();
  });

  it('reconnects by itself when the server closes the connection', () => {
    const fake = fakeSocket();
    const room = connectRoom(seat, fake.factory);
    fake.server('disconnect', 'io server disconnect');
    expect(room.store.getState().link).toBe('reconnecting');
    vi.advanceTimersByTime(1000);
    expect(fake.socket.connect).toHaveBeenCalledTimes(1);
  });

  it.each(['session.ended', 'connect_error'])('gives up and forgets the seat on %s', (event) => {
    saveSeat(seat);
    const fake = fakeSocket();
    const room = connectRoom(seat, fake.factory);
    fake.server(event, Object.assign(new Error('no'), { data: { code: 'unauthorized' } }));
    fake.server('disconnect', 'io server disconnect');
    vi.advanceTimersByTime(60_000);
    expect(room.store.getState().link).toBe('signed-out');
    expect(fake.socket.connect).not.toHaveBeenCalled();
    expect(findSeat(seat.roomId)).toBeNull();
  });
});

describe('browser helpers', () => {
  it("prefers the tab's own seat and never deletes another tab's newer sign-in", () => {
    saveSeat(seat);
    localStorage.setItem('inside-man:seat:room-1', JSON.stringify({ ...seat, seat: 3, sessionToken: 'other' }));
    expect(loadSeat('room-1')?.seat).toBe(2);
    forgetSeat(seat);
    expect(loadSeat('room-1')?.sessionToken).toBe('other');
  });

  it('makes command IDs without randomUUID, as on a plain HTTP home network', () => {
    vi.stubGlobal('crypto', { getRandomValues: (bytes: Uint8Array) => bytes.fill(255) });
    expect(newId()).toBe('ffffffff-ffff-4fff-bfff-ffffffffffff');
    vi.unstubAllGlobals();
  });

  it('counts down on server time and holds still while paused', () => {
    const offset = clockOffset('2027-01-01T12:00:00Z', 0);
    const running = match({ endsAt: '2027-01-01T12:00:30Z' });
    expect(remainingMs(running, offset, 10_000)).toBe(20_000);
    expect(remainingMs(running, offset, 90_000)).toBe(0);
    expect(remainingMs(match({ paused: { reason: 'host', remainingMs: 7000 } }), offset)).toBe(7000);
    expect(formatClock(61_200)).toBe('1:02');
  });

  it('puts the invitation token where no server sees it', () => {
    expect(new URL(invitationLink('https://game.example', 'r', 'tok')).pathname).toBe('/join/r');
  });
});
