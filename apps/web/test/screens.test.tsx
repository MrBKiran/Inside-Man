// @vitest-environment jsdom
import type { DebriefView, Seat } from '@inside-man/contracts';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Ballot } from '../src/screens/match/Ballot.js';
import { Debrief } from '../src/screens/match/Debrief.js';
import { Match } from '../src/screens/match/Match.js';
import { ReportForm } from '../src/screens/match/ReportForm.js';
import { SealedOrders } from '../src/screens/match/SealedOrders.js';
import { fakeSend, match, view } from './fixtures.js';

afterEach(cleanup);

const orders = (allegiance: 'loyal' | 'insider') => (
  <SealedOrders job="intelligence" allegiance={allegiance} card={match().you.card} />
);

describe('sealed orders', () => {
  it('keeps allegiance and evidence off the page until asked, and looks the same for both', () => {
    const loyal = render(orders('loyal')).container.innerHTML;
    cleanup();
    const insider = render(orders('insider')).container.innerHTML;
    expect(insider).toBe(loyal);
    expect(screen.queryByText(/insider|loyal|Q/)).toBeNull();
  });

  it('shows them only while held', () => {
    render(orders('insider'));
    const hold = screen.getByRole('button', { name: /Hold to read/ });
    fireEvent.pointerDown(hold);
    expect(screen.getByText('You are the insider')).toBeTruthy();
    expect(screen.getByText('Q')).toBeTruthy();
    fireEvent.pointerUp(hold);
    expect(screen.queryByText('You are the insider')).toBeNull();
  });

  it('can be opened and sealed from the keyboard', async () => {
    const user = userEvent.setup();
    render(orders('loyal'));
    screen.getByRole('button', { name: 'Keep open' }).focus();
    await user.keyboard('{Enter}');
    expect(screen.getByText('You are loyal')).toBeTruthy();
    await user.keyboard('{Enter}');
    expect(screen.queryByText('You are loyal')).toBeNull();
  });
});

describe('ballot', () => {
  const voting = match({ phase: 'ballot' });

  it('quotes the phase and the revision it replaces', async () => {
    const user = userEvent.setup();
    const { send, calls } = fakeSend();
    render(<Ballot match={voting} send={send} disabled={false} />);
    await user.click(screen.getByRole('button', { name: 'Blue' }));
    expect(calls).toHaveBeenLastCalledWith('ballot.put', {
      phaseId: voting.phaseId,
      route: 'Blue',
      expectedRevision: 0,
    });
    // Before the next view arrives, a change of mind builds on the confirmed revision.
    await user.click(screen.getByRole('button', { name: 'Cedar' }));
    expect(calls).toHaveBeenLastCalledWith('ballot.put', expect.objectContaining({ expectedRevision: 1 }));
    expect(screen.getByRole('button', { name: 'Cedar' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('explains a refused vote and does not mark it as cast', async () => {
    const user = userEvent.setup();
    const send = vi.fn(async () => ({
      ok: true,
      data: { accepted: false, reason: 'deadline-passed', revision: 0 },
    }));
    render(<Ballot match={voting} send={send as never} disabled={false} />);
    await user.click(screen.getByRole('button', { name: 'Amber' }));
    expect(screen.getByRole('alert').textContent).toBe('Too late. Voting has closed.');
    expect(screen.getByRole('button', { name: 'Amber' }).getAttribute('aria-pressed')).toBe('false');
  });
});

describe('report form', () => {
  it('posts any well-formed claim, true or not', async () => {
    const user = userEvent.setup();
    const onSend = vi.fn(async () => true);
    render(<ReportForm disabled={false} onSend={onSend} />);
    const post = screen.getByRole('button', { name: 'Post report' }) as HTMLButtonElement;
    expect(post.disabled).toBe(true);

    await user.click(screen.getByRole('radio', { name: 'Energy cost' }));
    await user.click(screen.getByRole('radio', { name: 'Cedar' }));
    await user.type(screen.getByLabelText('Number'), '4x2');
    await user.click(post);
    expect(onSend).toHaveBeenCalledWith({ kind: 'cost', route: 'Cedar', value: 42 });
    expect(post.disabled).toBe(true);
  });
});

describe('match screen', () => {
  const show = (current: ReturnType<typeof match>, seat: 1 | 2 = 2) =>
    render(<Match view={view(current, seat)} match={current} offset={0} send={fakeSend().send} offline={false} />);

  it('gives the pause control to the host only', () => {
    show(match(), 2);
    expect(screen.queryByRole('button', { name: 'Pause' })).toBeNull();
    cleanup();
    show(match(), 1);
    expect(screen.getByRole('button', { name: 'Pause' })).toBeTruthy();
  });

  it('explains a replay after too few votes and freezes the ballot while paused', () => {
    show(match({ phase: 'ballot', attempt: 2, paused: { reason: 'quorum', remainingMs: null } }));
    expect(screen.getByText(/Fewer than three votes came in/)).toBeTruthy();
    expect(screen.getByText('Round 1 of 4, replay')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Amber' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('shows the time left of a paused phase', () => {
    show(match({ paused: { reason: 'host', remainingMs: 65_000 } }));
    expect(screen.getByRole('timer').textContent).toBe('1:05');
  });
});

describe('debrief', () => {
  it('says when a match was not scored', () => {
    const debrief = {
      ranked: false,
      team: null,
      jobs: { 1: 'communications', 2: 'intelligence', 3: 'systems', 4: 'navigation', 5: 'commander' },
      insiders: { first: 4, second: null },
      rounds: [],
      players: [{ seat: 4, earned: 0, available: 0, ratio: null }],
    } as const;
    render(
      <MemoryRouter>
        <Debrief view={view(match({ phase: 'ended', debrief }))} debrief={debrief} />
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { name: 'Match abandoned' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Insiders' }).textContent).toContain('Dina');
    expect(screen.queryByText('Rounds 3 and 4:')).toBeNull();
  });

  it('breaks the points down round by round and marks who was the insider', () => {
    const round = (number: number, success: boolean, scores: [number, number, number][]) => ({
      round: number,
      attempt: 1,
      chosenRoute: 'Blue',
      correctRoute: success ? 'Blue' : 'Amber',
      success,
      tied: false,
      tally: { Amber: 0, Blue: 5, Cedar: 0 },
      validPrefixes: ['K'],
      budget: 7,
      limit: 9,
      evidence: [],
      scores: scores.map(([seat, earned, available]) => ({ seat: seat as Seat, earned, available })),
    }) as const;
    const debrief: DebriefView = {
      ranked: true,
      team: { correctRoutes: 1, rescued: false },
      jobs: { 1: 'communications', 2: 'intelligence', 3: 'systems', 4: 'navigation', 5: 'commander' },
      insiders: { first: 4, second: 1 },
      rounds: [
        round(2, false, [[1, 0, 1], [4, 2, 2]]),
        round(3, true, [[1, 0, 2], [4, 1, 1]]),
      ],
      players: [],
    };
    render(
      <MemoryRouter>
        <Debrief view={view(match({ phase: 'ended', debrief }))} debrief={debrief} />
      </MemoryRouter>,
    );
    const points = (number: number) =>
      within(screen.getByRole('list', { name: `Points in round ${number}` }))
        .getAllByRole('listitem')
        .map((item) => item.textContent);
    expect(points(2)).toEqual(['Ada 0 of 1', 'Dina (insider) 2 of 2']);
    expect(points(3)).toEqual(['Ada (insider) 0 of 2', 'Dina 1 of 1']);
  });
});
