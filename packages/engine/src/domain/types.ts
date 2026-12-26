export const ROUTES = ['Amber', 'Blue', 'Cedar'] as const;
export type Route = (typeof ROUTES)[number];

export const SEATS = [1, 2, 3, 4, 5] as const;
export type Seat = (typeof SEATS)[number];

/** Operational job: public, kept for the whole match. */
export const JOBS = [
  'communications',
  'intelligence',
  'systems',
  'navigation',
  'commander',
] as const;
export type Job = (typeof JOBS)[number];
export type JobAssignment = Readonly<Record<Seat, Job>>;

/** Secret allegiance: separate from the job and different in each half. */
export type Allegiance = 'loyal' | 'insider';

export interface InsiderAssignment {
  readonly first: Seat;
  /** Absent until the handoff after round two. */
  readonly second?: Seat;
}

export type Triple<T> = readonly [T, T, T];
export const ROUTE_INDEXES = [0, 1, 2] as const;

/** Route arrays are ordered like the mission's `priority`. */
export interface Round {
  readonly prefixes: Triple<string>;
  readonly valid: readonly string[];
  readonly costs: Triple<number>;
  readonly budget: number;
  readonly minutes: Triple<number>;
  readonly limit: number;
  /** When present, `energy - reserve` equals `budget`. */
  readonly power?: { readonly energy: number; readonly reserve: number };
}

export interface Mission {
  readonly name: string;
  /** Public tie-break order, highest priority first. */
  readonly priority: Triple<Route>;
  readonly rounds: readonly Round[];
}

export function isRoute(value: unknown): value is Route {
  return (ROUTES as readonly unknown[]).includes(value);
}

export function isSeat(value: unknown): value is Seat {
  return (SEATS as readonly unknown[]).includes(value);
}
