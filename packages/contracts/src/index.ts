/**
 * Client-safe contracts: request schemas and response shapes.
 * The browser may import this package, so it holds no rules, mission data or secrets.
 */
import { z } from 'zod';

export type Seat = 1 | 2 | 3 | 4 | 5;
export const ROUTES = ['Amber', 'Blue', 'Cedar'] as const;
export type Route = (typeof ROUTES)[number];
export const JOBS = ['communications', 'intelligence', 'systems', 'navigation', 'commander'] as const;
export type Job = (typeof JOBS)[number];
export const MAX_NAME_LENGTH = 24;
/** Length of each timed phase, for drawing countdowns. The server's clock decides when one ends. */
export const PHASE_SECONDS = { briefing: 20, discussion: 120, ballot: 30, result: 15, handoff: 30 } as const;
/** How long a dropped player has to come back before the match pauses and a missing host is replaced. */
export const RECONNECT_GRACE_SECONDS = 30;

/** Shown to other players: trimmed, no control or invisible formatting characters. */
export const playerName = z
  .string()
  .trim()
  .min(1)
  .max(MAX_NAME_LENGTH)
  .regex(/^[^\p{C}\p{Zl}\p{Zp}]*$/u, 'Name contains unsupported characters');

/** Chosen by the client once per action and reused on retries. */
export const commandId = z.uuid();
/** 32 random bytes, base64url encoded. */
export const secretToken = z.string().regex(/^[A-Za-z0-9_-]{43}$/);

export const roomParams = z.strictObject({ roomId: z.uuid() });
export const createRoomRequest = z.strictObject({
  name: playerName,
  untimed: z.boolean().default(false),
});
export const joinRoomRequest = z.strictObject({
  invitationToken: secretToken,
  name: playerName,
  commandId,
});
export const readyRequest = z.strictObject({ ready: z.boolean(), commandId });
export const commandRequest = z.strictObject({ commandId });

/** Sent once, when a socket connects. */
export const socketAuth = z.strictObject({ roomId: z.uuid(), sessionToken: secretToken });
export const phaseRequest = z.strictObject({ phaseId: z.uuid(), commandId });
export const ballotRequest = z.strictObject({
  phaseId: z.uuid(),
  route: z.enum(ROUTES),
  expectedRevision: z.int().min(0).max(1_000_000),
  commandId,
});

const route = z.enum(ROUTES);
const prefix = z.string().regex(/^[A-Z]$/);
const amount = z.int().min(0).max(99);
/** A public claim. Every player can send every kind, true or not. */
export const report = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('radio'), route, prefix }),
  z.strictObject({ kind: z.literal('validity'), prefix, valid: z.boolean() }),
  z.strictObject({ kind: z.literal('cost'), route, value: amount }),
  z.strictObject({ kind: z.literal('time'), route, value: amount }),
  z.strictObject({ kind: z.literal('budget'), value: amount }),
  z.strictObject({ kind: z.literal('limit'), value: amount }),
]);
export type Report = z.infer<typeof report>;
export const reportRequest = z.strictObject({ phaseId: z.uuid(), report, commandId });

export interface SeatCredentials {
  readonly roomId: string;
  readonly seat: Seat;
  readonly sessionToken: string;
}

export interface InvitationCreated {
  readonly invitationToken: string;
  readonly expiresAt: string;
}

export type RoomStatus = 'lobby' | 'in-match' | 'finished' | 'closed';
export type MatchStatus = 'round-open' | 'replay-pending' | 'completed' | 'unranked';

export interface PlayerView {
  readonly seat: Seat;
  readonly name: string;
  readonly ready: boolean;
  readonly host: boolean;
  /** Public once the match starts. */
  readonly job: Job | null;
}

export type Phase = 'briefing' | 'discussion' | 'ballot' | 'result' | 'handoff' | 'ended';
export type Allegiance = 'loyal' | 'insider';
export type PauseReason = 'host' | 'quorum' | 'disconnect' | 'restart';

/** One job's evidence for the current round. A player only receives their own. */
export type EvidenceCard =
  | {
      readonly job: 'communications';
      readonly messages: readonly { readonly route: Route; readonly prefix: string; readonly receivedAt: string }[];
    }
  | { readonly job: 'intelligence'; readonly window: string; readonly validPrefixes: readonly string[] }
  | {
      readonly job: 'systems';
      readonly energy: number;
      readonly reserve: number;
      readonly costs: readonly { readonly route: Route; readonly cost: number }[];
    }
  | {
      readonly job: 'navigation';
      readonly limit: number;
      readonly routes: readonly { readonly route: Route; readonly minutes: number }[];
    }
  | {
      readonly job: 'commander';
      readonly objective: string;
      readonly constraints: readonly string[];
      readonly tiePriority: readonly Route[];
    };

export interface ReportView {
  readonly seat: Seat;
  readonly report: Report;
  readonly at: string;
}

/** What the whole table learns when a ballot resolves. The correct route waits for the debrief. */
export interface RoundOutcome {
  readonly round: number;
  readonly chosenRoute: Route;
  readonly success: boolean;
  /** True when the public priority order broke a tie. */
  readonly tied: boolean;
}

/** Everything that was secret. Sent only once the match is over. */
export interface DebriefView {
  /** False when two failed quorums ended the match. */
  readonly ranked: boolean;
  readonly team: { readonly correctRoutes: number; readonly rescued: boolean } | null;
  readonly jobs: Readonly<Record<Seat, Job>>;
  readonly insiders: { readonly first: Seat; readonly second: Seat | null };
  readonly rounds: readonly (RoundOutcome & {
    readonly attempt: number;
    readonly correctRoute: Route;
    readonly tally: Readonly<Record<Route, number>>;
    readonly validPrefixes: readonly string[];
    readonly budget: number;
    readonly limit: number;
    /** Points each seat got for this round, out of those it could have got. */
    readonly scores: readonly { readonly seat: Seat; readonly earned: number; readonly available: number }[];
    readonly evidence: readonly {
      readonly route: Route;
      readonly prefix: string;
      readonly cost: number;
      readonly minutes: number;
      readonly rejections: readonly ('invalid-prefix' | 'over-budget' | 'too-slow')[];
    }[];
  })[];
  readonly players: readonly {
    readonly seat: Seat;
    readonly earned: number;
    readonly available: number;
    readonly ratio: number | null;
  }[];
}

export interface MatchView {
  readonly status: MatchStatus;
  readonly round: number;
  readonly attempt: number;
  readonly phase: Phase;
  /** Changes with every phase and resume. Ballots, reports and "done" must quote it. */
  readonly phaseId: string;
  /** Null while paused, in untimed rooms and after the end. */
  readonly endsAt: string | null;
  /**
   * `quorum`: too few voted and the round will be replayed. `disconnect`: someone stayed away past the
   * reconnect grace. `restart`: the server restarted. The host resumes in every case.
   */
  readonly paused: { readonly reason: PauseReason; readonly remainingMs: number | null } | null;
  readonly results: readonly RoundOutcome[];
  /** This round's public reports, oldest first. */
  readonly reports: readonly ReportView[];
  /** Untimed rooms: who is ready for the next phase. */
  readonly doneSeats: readonly Seat[];
  /** How many must be ready: everyone who has not dropped out, and never fewer than three. */
  readonly doneNeeded: number;
  readonly debrief: DebriefView | null;
  /** The requesting seat's secrets only. */
  readonly you: {
    readonly allegiance: Allegiance;
    readonly ballot: { readonly route: Route; readonly revision: number } | null;
    /** Null outside briefing, discussion and ballot. */
    readonly card: EvidenceCard | null;
  };
}

/** One seat's view of its room, built field by field on the server. */
export interface RoomView {
  readonly roomId: string;
  /** For correcting the browser's clock when showing countdowns. */
  readonly serverTime: string;
  readonly status: RoomStatus;
  readonly untimed: boolean;
  readonly seat: Seat;
  readonly players: readonly PlayerView[];
  readonly match: MatchView | null;
}

/** The view pushed over a socket, which also knows who is connected. */
export interface LiveRoomView extends RoomView {
  readonly connected: readonly Seat[];
}

/** A single-use link token that brings a player back to their own seat on another device. */
export interface RecoveryCreated {
  readonly recoveryToken: string;
  readonly expiresAt: string;
}
export const recoverRequest = z.strictObject({ recoveryToken: secretToken, commandId });

export interface PastMatch {
  readonly number: number;
  readonly endedAt: string;
  readonly players: readonly { readonly seat: Seat; readonly name: string }[];
  readonly debrief: DebriefView;
}

export interface MatchHistory {
  /** Finished matches this seat played in this room, newest first. */
  readonly matches: readonly PastMatch[];
}

export interface ErrorBody {
  readonly error: { readonly code: string; readonly message: string };
}

export type Ack<T> =
  | { readonly ok: true; readonly data: T }
  | { readonly ok: false; readonly error: ErrorBody['error'] };

export type BallotReply =
  | { readonly accepted: true; readonly revision: number }
  | {
      readonly accepted: false;
      readonly reason: 'invalid-seat' | 'stale-phase' | 'deadline-passed' | 'invalid-route' | 'revision-conflict';
      readonly revision: number;
    };

type Command<Input, Output> = (input: Input, ack: (reply: Ack<Output>) => void) => void;

/** Socket events a client may send. Each needs an acknowledgement callback. */
export interface ClientToServerEvents {
  'room.ready': Command<z.input<typeof readyRequest>, { ready: boolean }>;
  'match.start': Command<z.input<typeof commandRequest>, { started: true }>;
  'report.submit': Command<z.input<typeof reportRequest>, { reported: true }>;
  'ballot.put': Command<z.input<typeof ballotRequest>, BallotReply>;
  'phase.done': Command<z.input<typeof phaseRequest>, { done: true }>;
  'room.pause': Command<z.input<typeof commandRequest>, { paused: true }>;
  'room.resume': Command<z.input<typeof commandRequest>, { paused: false }>;
  /** Host only, after a match: back to the lobby with the same seats. */
  'room.rematch': Command<z.input<typeof commandRequest>, { rematch: true }>;
}

export interface ServerToClientEvents {
  /** The whole state this seat may see. Sent on connect and after every change. */
  'room.view': (view: LiveRoomView) => void;
  'phase.changed': (change: Pick<MatchView, 'phase' | 'phaseId' | 'endsAt' | 'paused'>) => void;
  'debrief.ready': () => void;
  /** This sign-in was replaced, left or expired. The server disconnects next. */
  'session.ended': () => void;
}
