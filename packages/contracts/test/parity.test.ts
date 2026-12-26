import { describe, expect, it } from 'vitest';
import { JOBS as ENGINE_JOBS, ROUTES as ENGINE_ROUTES } from '../../engine/src/index.js';
import { JOBS, playerName, ROUTES } from '../src/index.js';

describe('client contracts', () => {
  it('names the same routes and jobs as the engine', () => {
    expect(ROUTES).toEqual(ENGINE_ROUTES);
    expect(JOBS).toEqual(ENGINE_JOBS);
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
