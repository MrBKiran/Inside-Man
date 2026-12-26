import { describe, expect, it } from 'vitest';
import { JOBS as ENGINE_JOBS, PHASE_SECONDS as ENGINE_PHASES, ROUTES as ENGINE_ROUTES } from '../../engine/src/index.js';
import { JOBS, PHASE_SECONDS, playerName, ROUTES } from '../src/index.js';

describe('client contracts', () => {
  it('names the same routes and jobs as the engine', () => {
    expect(ROUTES).toEqual(ENGINE_ROUTES);
    expect(JOBS).toEqual(ENGINE_JOBS);
    expect(PHASE_SECONDS).toEqual(ENGINE_PHASES);
  });

  it('trims names', () => {
    expect(playerName.parse('  Avan  ')).toBe('Avan');
  });

  it.each([
    ['blank', '   '],
    ['too long', 'x'.repeat(25)],
    ['a newline', 'a\nb'],
    ['a text direction override', 'a\u202eb'],
  ])('rejects a name that is %s', (_label, name) => {
    expect(playerName.safeParse(name).success).toBe(false);
  });
});
