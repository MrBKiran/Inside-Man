import type { FinalRoutes, RandomSource, Route, Seat } from '../src/index.js';
import { SEATS } from '../src/index.js';

/** Replays the given values in order. */
export function scripted(...values: number[]): RandomSource {
  let index = 0;
  return {
    nextInt() {
      const value = values[index++];
      if (value === undefined) throw new Error('scripted random source exhausted');
      return value;
    },
  };
}

/** Small deterministic generator (mulberry32) for simulations. Not for production. */
export function seeded(seed: number): RandomSource {
  let state = seed >>> 0;
  return {
    nextInt(maxExclusive) {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * maxExclusive);
    },
  };
}

/** Ballots for the given routes, seat 1 first. */
export function votes(...routes: Route[]): FinalRoutes {
  return Object.fromEntries(routes.map((route, i) => [SEATS[i]!, route]));
}

export function unanimous(route: Route): FinalRoutes {
  return votes(route, route, route, route, route);
}

export const ORDERED_PAIRS: readonly (readonly [Seat, Seat])[] = SEATS.flatMap((first) =>
  SEATS.filter((second) => second !== first).map((second) => [first, second] as const),
);
