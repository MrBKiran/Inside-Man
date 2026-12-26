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

export interface MatchView {
  readonly status: MatchStatus;
  readonly round: number;
  readonly attempt: number;
  /** Null between rounds. Ballots must quote it. */
  readonly phaseId: string | null;
  /** Null between rounds and in untimed rooms. */
  readonly ballotDeadline: string | null;
  /** The requesting seat's secrets only. */
  readonly you: {
    readonly allegiance: 'loyal' | 'insider';
    readonly ballot: { readonly route: Route; readonly revision: number } | null;
  };
}

/** One seat's view of its room, built field by field on the server. */
export interface RoomView {
  readonly roomId: string;
  readonly status: RoomStatus;
  readonly untimed: boolean;
  readonly seat: Seat;
  readonly players: readonly PlayerView[];
  readonly match: MatchView | null;
}

export interface ErrorBody {
  readonly error: { readonly code: string; readonly message: string };
}
