/** Stopping the clock, and what a restarted server does about matches that were running. */
import { PHASE_SECONDS } from '@inside-man/engine';
import { inTransaction, type Tx } from '../db/pool.js';
import type { Deps } from './deps.js';
import { loadMatch, type PauseReason, type StoredMatch } from './matchStore.js';
import { lockRoom } from './rooms.js';

/** Pauses the current phase. By default the time left is kept for the resume. */
export async function pausePhase(
  tx: Tx,
  match: StoredMatch,
  reason: PauseReason,
  now: Date,
  remainingMs = match.phase.endsAt && Math.max(0, match.phase.endsAt.getTime() - now.getTime()),
): Promise<void> {
  await tx.query(
    'UPDATE matches SET phase_ends_at = NULL, pause_reason = $2, pause_remaining_ms = $3 WHERE id = $1',
    [match.id, reason, remainingMs],
  );
}

/**
 * Run once before the server accepts anyone (there is a single server process). Nobody is connected
 * yet, so every seat gets a fresh reconnect grace. Timed matches are paused and the interrupted
 * phase gets its full length back, because nobody can know how much of it the outage ate. Untimed
 * matches have no clock to protect.
 */
export async function recoverAfterRestart(deps: Deps): Promise<number> {
  await deps.db.query('UPDATE seats SET absent_since = $1, gone = false', [deps.now()]);
  const { rows } = await deps.db.query<{ roomId: string }>(
    `SELECT m.room_id AS "roomId" FROM matches m JOIN rooms r ON r.id = m.room_id
     WHERE m.phase <> 'ended' AND m.pause_reason IS NULL AND NOT r.untimed`,
  );
  for (const { roomId } of rows) {
    await inTransaction(deps.db, async (tx) => {
      const room = await lockRoom(tx, roomId);
      const match = await loadMatch(tx, roomId);
      if (!room || !match || match.phase.name === 'ended' || match.phase.pause) return;
      await pausePhase(tx, match, 'restart', deps.now(), PHASE_SECONDS[match.phase.name] * 1000);
    });
  }
  return rows.length;
}
