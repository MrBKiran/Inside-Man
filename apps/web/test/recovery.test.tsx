// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ErrorBoundary } from '../src/components/ErrorBoundary.js';
import { Match } from '../src/screens/match/Match.js';
import { Rematch } from '../src/screens/match/Rematch.js';
import { PastMatches } from '../src/screens/PastMatches.js';
import { Rejoin } from '../src/screens/Rejoin.js';
import { fakeSend, match, view } from './fixtures.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  sessionStorage.clear();
  localStorage.clear();
});

const reply = (status: number, body: unknown) => vi.fn(async () => new Response(JSON.stringify(body), { status }));

describe('a dropout', () => {
  it('names who the table is waiting for, and says when they are back', () => {
    const current = match({ paused: { reason: 'disconnect', remainingMs: 1000 } });
    const show = (connected: (1 | 2 | 3 | 4 | 5)[]) =>
      render(
        <Match view={{ ...view(current), connected }} match={current} offset={0} send={fakeSend().send} offline={false} />,
      );
    show([1, 2, 4, 5]);
    expect(screen.getByText(/Waiting for Chidi\./)).toBeTruthy();
    cleanup();
    show([1, 2, 3, 4, 5]);
    expect(screen.getByText(/Everyone is back/)).toBeTruthy();
  });

  it('counts only the players who are still expected in an untimed room', () => {
    const current = match({ doneSeats: [1, 2], doneNeeded: 4 });
    render(<Match view={{ ...view(current, 3), untimed: true }} match={current} offset={0} send={fakeSend().send} offline={false} />);
    expect(screen.getByRole('button', { name: /Ready to move on \(2 of 4\)/ })).toBeTruthy();
  });
});

describe('rematch', () => {
  const show = (seat: 1 | 2, send = fakeSend()) => {
    render(
      <MemoryRouter>
        <Rematch view={view(match({ phase: 'ended' }), seat)} send={send.send} offline={false} />
      </MemoryRouter>,
    );
    return send;
  };

  it('is the host’s to start', async () => {
    const { calls } = show(1);
    await userEvent.click(screen.getByRole('button', { name: 'Rematch with the same crew' }));
    expect(calls).toHaveBeenCalledWith('room.rematch', {});
    cleanup();
    show(2);
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('rejoining', () => {
  const roomId = '00000000-0000-4000-8000-000000000000';
  const token = 'a'.repeat(43);
  const open = (hash: string) =>
    render(
      <MemoryRouter initialEntries={[`/rejoin/${roomId}${hash}`]}>
        <Routes>
          <Route path="/rejoin/:roomId" element={<Rejoin />} />
          <Route path="/room/:roomId" element={<p>Seated again</p>} />
        </Routes>
      </MemoryRouter>,
    );

  it('takes the seat only when asked, then keeps it on this device', async () => {
    const fetched = reply(201, { roomId, seat: 3, sessionToken: 'b'.repeat(43) });
    vi.stubGlobal('fetch', fetched);
    open(`#${token}`);
    expect(fetched).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Take back my seat' }));
    expect(await screen.findByText('Seated again')).toBeTruthy();
    expect(localStorage.getItem(`inside-man:seat:${roomId}`)).toContain('b'.repeat(43));
  });

  it('shows why a used link is refused', async () => {
    vi.stubGlobal('fetch', reply(403, { error: { code: 'invalid-recovery', message: 'That link is not valid any more' } }));
    open(`#${token}`);
    await userEvent.click(screen.getByRole('button', { name: 'Take back my seat' }));
    expect((await screen.findByRole('alert')).textContent).toBe('That link is not valid any more');
  });

  it('asks for the whole link', () => {
    open('#short');
    expect(screen.getByRole('heading', { name: 'This link is incomplete' })).toBeTruthy();
  });
});

describe('past matches', () => {
  const seat = { roomId: 'room', seat: 1 as const, sessionToken: 'c'.repeat(43) };
  const past = {
    number: 1,
    endedAt: '2027-01-01T12:00:00.000Z',
    players: [{ seat: 4, name: 'Dina' }],
    debrief: {
      ranked: true,
      team: { correctRoutes: 3, rescued: true },
      jobs: {},
      insiders: { first: 4, second: null },
      rounds: [],
      players: [{ seat: 4, earned: 2, available: 6, ratio: 0.33 }],
    },
  };

  it('lists each finished match with its insider and scores', async () => {
    vi.stubGlobal('fetch', reply(200, { matches: [past] }));
    render(<PastMatches seat={seat} />);
    expect(await screen.findByText('Match 1: crew rescued, 3 of 4 routes safe')).toBeTruthy();
    expect(screen.getByText('Dina: 2 of 6 points')).toBeTruthy();
  });

  it('shows nothing before the first match ends', async () => {
    const fetched = reply(200, { matches: [] });
    vi.stubGlobal('fetch', fetched);
    const { container } = render(<PastMatches seat={seat} />);
    await vi.waitFor(() => expect(fetched).toHaveBeenCalled());
    expect(container.innerHTML).toBe('');
  });
});

describe('a drawing fault', () => {
  it('offers a reload instead of a blank page', () => {
    const Broken = () => {
      throw new Error('broken');
    };
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    render(
      <ErrorBoundary>
        <Broken />
      </ErrorBoundary>,
    );
    expect(screen.getByRole('button', { name: 'Reload' })).toBeTruthy();
    quiet.mockRestore();
  });
});
