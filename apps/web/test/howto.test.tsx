// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { Home } from '../src/screens/Home.js';

afterEach(cleanup);

const show = () =>
  render(
    <MemoryRouter>
      <Home />
    </MemoryRouter>,
  );

describe('how it works', () => {
  it('explains the game below the room form, without any route data', () => {
    const { container } = show();
    expect(screen.getByRole('heading', { name: 'How a match works' })).toBeTruthy();
    for (const title of ['Read your orders', 'Argue it out', 'Vote in secret', 'The insider changes']) {
      expect(screen.getByRole('heading', { name: title })).toBeTruthy();
    }
    // Evidence, the tie order and the answers belong to a running match only.
    expect(container.textContent).not.toMatch(/prefix [A-Z]\b|\d+ energy|(takes|limit is) \d+|Amber, then/);
  });

  it('turns a job file over to say what its holder knows', async () => {
    const user = userEvent.setup();
    show();
    const file = screen.getByRole('button', { name: /Intelligence/ });
    expect(file.getAttribute('aria-pressed')).toBe('false');
    await user.click(file);
    expect(file.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: /Intelligence.*which prefixes are valid/ })).toBe(file);
  });

  it('takes a convinced reader back to the name field', async () => {
    const user = userEvent.setup();
    show();
    await user.click(screen.getByRole('button', { name: 'Start a room' }));
    expect(document.activeElement).toBe(screen.getByLabelText('Your name'));
  });
});
