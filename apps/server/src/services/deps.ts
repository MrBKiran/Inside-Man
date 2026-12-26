import { randomInt } from 'node:crypto';
import type { RandomSource } from '@inside-man/engine';
import type { Db } from '../db/pool.js';

/** What every service needs. Time and randomness are injected so tests control them. */
export interface Deps {
  readonly db: Db;
  readonly now: () => Date;
  readonly random: RandomSource;
}

export const cryptoRandom: RandomSource = { nextInt: (maxExclusive) => randomInt(maxExclusive) };
