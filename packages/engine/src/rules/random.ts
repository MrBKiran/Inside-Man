import { EngineError } from '../domain/errors.js';

/**
 * Injected randomness. `nextInt(n)` must return a uniform integer in [0, n).
 * The server adapts `crypto.randomInt`; tests pass scripted values.
 */
export interface RandomSource {
  nextInt(maxExclusive: number): number;
}

export function drawIndex(random: RandomSource, length: number): number {
  const index = random.nextInt(length);
  if (!Number.isInteger(index) || index < 0 || index >= length) {
    throw new EngineError('invalid-random', `nextInt(${length}) returned ${index}`);
  }
  return index;
}
