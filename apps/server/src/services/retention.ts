/**
 * Deleting finished rooms. A room's rows hold allegiances, ballots and scores, so they go as soon as
 * nobody can sign back in: every sign-in lasts 24 hours from the last join or match start.
 */
import { inTransaction, type Tx } from '../db/pool.js';
import type { Deps } from './deps.js';
import { lockRoom } from './rooms.js';

/** True while some token could still open the room. `$1` is the time now. */
const REACHABLE = `(
  EXISTS (SELECT 1 FROM sessions s WHERE s.room_id = r.id AND s.revoked_at IS NULL AND s.expires_at > $1)
  OR EXISTS (SELECT 1 FROM invitations i WHERE i.room_id = r.id AND i.used_at IS NULL AND i.expires_at > $1)
  OR EXISTS (SELECT 1 FROM seat_recoveries l WHERE l.room_id = r.id AND l.used_at IS NULL AND l.expires_at > $1)
)`;

/** Removes one room with everything in it. Returns false if there is no such room. */
export async function deleteRoom(tx: Tx, roomId: string): Promise<boolean> {
  const { rowCount } = await tx.query('DELETE FROM rooms WHERE id = $1', [roomId]);
  return rowCount === 1;
}

/** Deletes every room nobody can reach any more, and returns how many went. */
export async function purgeExpiredRooms(deps: Deps): Promise<number> {
  const { rows } = await deps.db.query<{ id: string }>(
    `SELECT r.id FROM rooms r WHERE NOT ${REACHABLE}`,
    [deps.now()],
  );
  let purged = 0;
  for (const { id } of rows) {
    const gone = await inTransaction(deps.db, async (tx) => {
      // Checked again under the lock, in case someone got in since the list was read.
      if (!(await lockRoom(tx, id))) return false;
      const stale = await tx.query(`SELECT 1 FROM rooms r WHERE r.id = $2 AND NOT ${REACHABLE}`, [
        deps.now(),
        id,
      ]);
      return stale.rowCount === 1 && deleteRoom(tx, id);
    });
    if (gone) purged += 1;
  }
  return purged;
}
