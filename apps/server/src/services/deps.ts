import { randomInt } from 'node:crypto';
import type { RandomSource } from '@inside-man/engine';
import type { Db } from '../db/pool.js';
import type { Analytics } from './analytics.js';
import type { RoomEvents } from './events.js';

/** What every service needs. Time and randomness are injected so tests control them. */
export interface Deps {
  readonly db: Db;
  readonly now: () => Date;
  readonly random: RandomSource;
  /** Absent when nothing is listening, as in most service tests. */
  readonly events?: RoomEvents;
  /** Absent unless an analytics key is configured. */
  readonly analytics?: Analytics;
}

export const cryptoRandom: RandomSource = { nextInt: (maxExclusive) => randomInt(maxExclusive) };
