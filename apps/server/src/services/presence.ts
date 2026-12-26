/**
 * Who is connected, and what happens when someone stays away: the match pauses once and a missing
 * host is replaced. Allegiances, jobs and scores are never touched here.
 */
import { RECONNECT_GRACE_SECONDS } from '@inside-man/contracts';
import type { Seat } from '@inside-man/engine';
import { inTransaction, type Tx } from '../db/pool.js';
import type { Deps } from './deps.js';
import { loadMatch } from './matchStore.js';
import { pausePhase } from './pause.js';
import { lockRoom, type Room } from './rooms.js';

/** A host who is past the grace hands over to the lowest connected seat, if anyone is connected. */
async function passOnHost(tx: Tx, room: Room, now: Date): Promise<void> {
  await tx.query(
    `UPDATE rooms r SET host_seat = next.seat, updated_at = $2
     FROM (SELECT seat FROM seats WHERE room_id = $1 AND absent_since IS NULL ORDER BY seat LIMIT 1) next
     WHERE r.id = $1
       AND EXISTS (SELECT 1 FROM seats WHERE room_id = $1 AND seat = r.host_seat AND gone)`,
    [room.id, now],
  );
}

/** Records which seats have a live connection right now. Safe to repeat. */
export async function setPresence(deps: Deps, roomId: string, connected: readonly Seat[]): Promise<void> {
  await inTransaction(deps.db, async (tx) => {
    const room = await lockRoom(tx, roomId);
    if (!room) return;
    const now = deps.now();
    await tx.query(
      `UPDATE seats SET
         absent_since = CASE WHEN seat = ANY($2::int[]) THEN NULL ELSE coalesce(absent_since, $3) END,
         gone = gone AND NOT seat = ANY($2::int[])
       WHERE room_id = $1`,
      [roomId, connected, now],
    );
    await passOnHost(tx, room, now);
  });
}

async function endGrace(deps: Deps, roomId: string): Promise<boolean> {
  let paused = false;
  const changed = await inTransaction(deps.db, async (tx) => {
    const room = await lockRoom(tx, roomId);
    if (!room || room.status === 'closed') return false;
    const now = deps.now();
    const { rowCount } = await tx.query(
      'UPDATE seats SET gone = true WHERE room_id = $1 AND NOT gone AND absent_since <= $2',
      [roomId, graceStart(now)],
    );
    if (!rowCount) return false;
    if (room.status === 'in-match') {
      const match = await loadMatch(tx, roomId);
      if (match && match.phase.name !== 'ended' && !match.phase.pause) {
        await pausePhase(tx, match, 'disconnect', now);
        paused = true;
      }
    }
    await passOnHost(tx, room, now);
    return true;
  });
  if (changed) deps.events?.publish(roomId);
  if (paused) deps.analytics?.room(roomId, { name: 'match_paused', reason: 'disconnect' });
  return changed;
}

const graceStart = (now: Date) => new Date(now.getTime() - RECONNECT_GRACE_SECONDS * 1000);

/** Acts on every seat whose reconnect grace has run out. Returns how many rooms changed. */
export async function expireGrace(
  deps: Deps,
  onError: (error: unknown, roomId: string) => void,
): Promise<number> {
  const { rows } = await deps.db.query<{ roomId: string }>(
    `SELECT DISTINCT s.room_id AS "roomId" FROM seats s JOIN rooms r ON r.id = s.room_id
     WHERE s.absent_since <= $1 AND NOT s.gone AND r.status <> 'closed' LIMIT 100`,
    [graceStart(deps.now())],
  );
  let changed = 0;
  for (const { roomId } of rows) {
    try {
      if (await endGrace(deps, roomId)) changed += 1;
    } catch (error) {
      onError(error, roomId);
    }
  }
  return changed;
}
