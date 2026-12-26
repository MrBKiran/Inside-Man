import { describe, expect, it } from 'vitest';
import {
  allegianceOf,
  assignJobs,
  drawInitialInsider,
  drawReplacementInsider,
  EngineError,
  JOBS,
  SEATS,
} from '../src/index.js';
import { ORDERED_PAIRS, scripted, seeded } from './helpers.js';

describe('operational jobs', () => {
  it('gives each of the five jobs to exactly one seat', () => {
    for (let seed = 0; seed < 100; seed += 1) {
      const jobs = assignJobs(seeded(seed));
      expect(SEATS.map((seat) => jobs[seat]).sort()).toEqual([...JOBS].sort());
    }
  });

  it('maps the 120 possible shuffles to 120 different assignments', () => {
    const seen = new Set<string>();
    for (let a = 0; a < 5; a += 1)
      for (let b = 0; b < 4; b += 1)
        for (let c = 0; c < 3; c += 1)
          for (let d = 0; d < 2; d += 1) {
            seen.add(JSON.stringify(assignJobs(scripted(a, b, c, d))));
          }
    expect(seen.size).toBe(120);
  });
});

describe('insider assignment', () => {
  it('reaches all twenty ordered pairs of distinct insiders exactly once', () => {
    const pairs: string[] = [];
    for (let i = 0; i < 5; i += 1) {
      for (let j = 0; j < 4; j += 1) {
        const first = drawInitialInsider(scripted(i));
        const second = drawReplacementInsider(first, scripted(j));
        pairs.push(`${first}-${second}`);
      }
    }
    expect(pairs.sort()).toEqual(ORDERED_PAIRS.map(([a, b]) => `${a}-${b}`).sort());
    expect(ORDERED_PAIRS).toHaveLength(20);
  });

  it.each([-1, 5, 1.5, Number.NaN])('rejects a random source that returns %d', (value) => {
    expect(() => drawInitialInsider(scripted(value))).toThrow(EngineError);
  });

  it('marks only the chosen seat as insider', () => {
    expect(SEATS.map((seat) => allegianceOf(seat, 3))).toEqual([
      'loyal',
      'loyal',
      'insider',
      'loyal',
      'loyal',
    ]);
  });
});
