import type { LiveRoomView, MatchView, Seat } from '@inside-man/contracts';
import { vi } from 'vitest';
import type { Send } from '../src/state/room.js';

const NAMES = ['Ada', 'Bram', 'Chidi', 'Dina', 'Eli'];
const JOBS = ['communications', 'intelligence', 'systems', 'navigation', 'commander'] as const;

export function match(overrides: Partial<MatchView> = {}): MatchView {
  return {
    status: 'round-open',
    round: 1,
    attempt: 1,
    phase: 'discussion',
    phaseId: '00000000-0000-4000-8000-000000000001',
    endsAt: null,
    paused: null,
    results: [],
    reports: [],
    doneNeeded: 5,
    doneSeats: [],
    debrief: null,
    you: {
      allegiance: 'loyal',
      ballot: null,
      card: { job: 'intelligence', window: '21:00 to 21:15', validPrefixes: ['Q'] },
    },
    ...overrides,
  };
}

export function view(current: MatchView | null, seat: Seat = 2): LiveRoomView {
  return {
    roomId: '00000000-0000-4000-8000-000000000000',
    serverTime: '2027-01-01T12:00:00.000Z',
    status: current ? 'in-match' : 'lobby',
    untimed: false,
    seat,
    players: NAMES.map((name, index) => ({
      seat: (index + 1) as Seat,
      name,
      ready: true,
      host: index === 0,
      job: current ? JOBS[index]! : null,
    })),
    match: current,
    connected: [1, 2, 3, 4, 5],
  };
}

/** A `send` that always succeeds, or answers with whatever the test queues. */
export function fakeSend() {
  const send = vi.fn(async () => ({ ok: true, data: { accepted: true, revision: 1 } }));
  return { send: send as unknown as Send, calls: send };
}
