import { randomUUID } from 'node:crypto';
import type { Seat } from '@inside-man/engine';
import type { Tx } from '../db/pool.js';
import { AppError } from './errors.js';
import { newToken, sha256 } from './secrets.js';

export const SESSION_HOURS = 24;

export interface Session {
  readonly id: string;
  readonly seat: Seat;
}

/** Issues the seat's only live session, revoking any earlier one. */
export async function createSession(
  tx: Tx,
  roomId: string,
  seat: Seat,
  now: Date,
): Promise<{ id: string; token: string }> {
  await tx.query(
    'UPDATE sessions SET revoked_at = $3 WHERE room_id = $1 AND seat = $2 AND revoked_at IS NULL',
    [roomId, seat, now],
  );
  const id = randomUUID();
  const token = newToken();
  const expires = new Date(now.getTime() + SESSION_HOURS * 3_600_000);
  await tx.query(
    `INSERT INTO sessions (id, room_id, seat, token_hash, created_at, expires_at)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [id, roomId, seat, sha256(token), now, expires],
  );
  return { id, token };
}

/** Keeps a room's live sign-ins good for another full day, so a rematch does not expire midway. */
export async function extendSessions(tx: Tx, roomId: string, now: Date): Promise<void> {
  await tx.query(
    `UPDATE sessions SET expires_at = greatest(expires_at, $2::timestamptz)
     WHERE room_id = $1 AND revoked_at IS NULL AND expires_at > $3`,
    [roomId, new Date(now.getTime() + SESSION_HOURS * 3_600_000), now],
  );
}

/** The only way a request obtains a seat: the client never states which seat it is. */
export async function authenticate(tx: Tx, roomId: string, token: string, now: Date): Promise<Session> {
  const { rows } = await tx.query<Session>(
    `SELECT id, seat FROM sessions
     WHERE token_hash = $1 AND room_id = $2 AND revoked_at IS NULL AND expires_at > $3`,
    [sha256(token), roomId, now],
  );
  const session = rows[0];
  if (!session) throw new AppError('unauthorized', 'Sign in to this room again');
  return session;
}
