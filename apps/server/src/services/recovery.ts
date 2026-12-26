/**
 * Getting your own seat back on another device. Only the seat's holder can make the link, so nobody,
 * the host included, can sign in as another player and read their orders.
 */
import { randomUUID } from 'node:crypto';
import type { RecoveryCreated, SeatCredentials } from '@inside-man/contracts';
import type { Seat } from '@inside-man/engine';
import { inTransaction } from '../db/pool.js';
import { asSeat } from './commands.js';
import type { Deps } from './deps.js';
import { AppError } from './errors.js';
import { lockRoom } from './rooms.js';
import { newToken, sha256 } from './secrets.js';
import { createSession, SESSION_HOURS } from './sessions.js';

/** Replaces the seat's earlier unused link. */
export async function createRecovery(deps: Deps, roomId: string, token: string): Promise<RecoveryCreated> {
  return asSeat(deps, roomId, token, async ({ tx, session, now }) => {
    const recoveryToken = newToken();
    const expiresAt = new Date(now.getTime() + SESSION_HOURS * 3_600_000);
    await tx.query('DELETE FROM seat_recoveries WHERE room_id = $1 AND seat = $2 AND used_at IS NULL', [
      roomId,
      session.seat,
    ]);
    await tx.query(
      `INSERT INTO seat_recoveries (id, room_id, seat, token_hash, created_at, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [randomUUID(), roomId, session.seat, sha256(recoveryToken), now, expiresAt],
    );
    return { recoveryToken, expiresAt: expiresAt.toISOString() };
  });
}

/**
 * Redeems a link once: the seat gets a new sign-in and the old device is signed out. Repeating the
 * same request after a lost response reissues the session.
 */
export async function recoverSeat(
  deps: Deps,
  roomId: string,
  input: { recoveryToken: string; commandId: string },
): Promise<SeatCredentials> {
  const refused = () => new AppError('invalid-recovery', 'That link is not valid any more');
  const credentials = await inTransaction(deps.db, async (tx) => {
    const room = await lockRoom(tx, roomId);
    if (!room || room.status === 'closed') throw refused();
    const now = deps.now();
    const { rows } = await tx.query<{ id: string; seat: Seat; usedCommandId: string | null; live: boolean }>(
      `SELECT r.id, r.seat, r.used_command_id AS "usedCommandId", s.id IS NOT NULL AS live
       FROM seat_recoveries r
       LEFT JOIN sessions s ON s.id = r.used_session_id AND s.revoked_at IS NULL
       WHERE r.token_hash = $1 AND r.room_id = $2 AND r.expires_at > $3`,
      [sha256(input.recoveryToken), roomId, now],
    );
    const link = rows[0];
    // A used link only repeats its own request, and only while nothing has replaced that sign-in.
    if (!link || (link.usedCommandId !== null && !(link.live && link.usedCommandId === input.commandId))) {
      throw refused();
    }

    const session = await createSession(tx, roomId, link.seat, now);
    await tx.query(
      `UPDATE seat_recoveries SET used_at = coalesce(used_at, $2), used_command_id = $3, used_session_id = $4
       WHERE id = $1`,
      [link.id, now, input.commandId, session.id],
    );
    return { roomId, seat: link.seat, sessionToken: session.token };
  });
  // The push re-checks every connection, which drops the replaced device.
  deps.events?.publish(roomId);
  deps.analytics?.room(roomId, { name: 'seat_recovered' });
  return credentials;
}
