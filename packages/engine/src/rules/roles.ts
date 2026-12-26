import { EngineError } from '../domain/errors.js';
import {
  isSeat,
  JOBS,
  SEATS,
  type Allegiance,
  type Job,
  type JobAssignment,
  type Seat,
} from '../domain/types.js';
import { drawIndex, type RandomSource } from './random.js';

/** Fisher-Yates shuffle of the five jobs onto the five seats. */
export function assignJobs(random: RandomSource): JobAssignment {
  const jobs: Job[] = [...JOBS];
  for (let last = jobs.length - 1; last > 0; last -= 1) {
    const pick = drawIndex(random, last + 1);
    [jobs[last], jobs[pick]] = [jobs[pick]!, jobs[last]!];
  }
  const [one, two, three, four, five] = jobs as [Job, Job, Job, Job, Job];
  return Object.freeze({ 1: one, 2: two, 3: three, 4: four, 5: five });
}

export function drawInitialInsider(random: RandomSource): Seat {
  return SEATS[drawIndex(random, SEATS.length)]!;
}

/** Uniform over the four seats other than the outgoing insider. */
export function drawReplacementInsider(previous: Seat, random: RandomSource): Seat {
  if (!isSeat(previous)) throw new EngineError('invalid-seats', 'Unknown outgoing insider');
  const candidates = SEATS.filter((seat) => seat !== previous);
  return candidates[drawIndex(random, candidates.length)]!;
}

export function allegianceOf(seat: Seat, insider: Seat): Allegiance {
  return seat === insider ? 'insider' : 'loyal';
}
