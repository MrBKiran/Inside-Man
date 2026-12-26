import {
  castBallot as applyBallot,
  closeRound as resolveRound,
  drawIndex,
  finalRoutes,
  NIGHT_FERRY_VARIANTS,
  performHandoff,
  SEATS,
  startMatch as dealMatch,
  startReplay,
  VARIANT_IDS,
  type BallotRejection,
} from '@inside-man/engine';
import { inTransaction } from '../db/pool.js';
import { runCommand } from './commands.js';
import type { Deps } from './deps.js';
import { AppError } from './errors.js';
import {
  insertMatch,
  loadBallotBox,
  loadMatch,
  openRound,
  saveBallot,
  saveClose,
  saveProgress,
} from './matchStore.js';
import { listSeats, lockRoom, requireHost, requireStatus } from './rooms.js';

export async function startMatch(
  deps: Deps,
  roomId: string,
  token: string,
  input: { commandId: string },
): Promise<{ started: true }> {
  const command = { id: input.commandId, type: 'match.start', payload: {} };
  return runCommand(deps, roomId, token, command, async ({ tx, room, session, now }) => {
    requireHost(room, session.seat);
    requireStatus(room, 'lobby');
    const seats = await listSeats(tx, roomId);
    if (seats.length !== SEATS.length || !seats.every((seat) => seat.ready)) {
      throw new AppError('not-ready', 'All five seats must be occupied and ready');
    }
    const variant = VARIANT_IDS[drawIndex(deps.random, VARIANT_IDS.length)]!;
    const state = dealMatch(NIGHT_FERRY_VARIANTS[variant], SEATS, deps.random);
    const matchId = await insertMatch(tx, roomId, variant, state, now);
    await openRound(tx, matchId, state, room.untimed, now);
    await tx.query("UPDATE rooms SET status = 'in-match', updated_at = $2 WHERE id = $1", [roomId, now]);
    return { started: true as const };
  });
}

export type BallotResponse =
  | { readonly accepted: true; readonly revision: number }
  | { readonly accepted: false; readonly reason: BallotRejection; readonly revision: number };

class Rejected extends Error {
  constructor(readonly response: BallotResponse) {
    super('ballot rejected');
  }
}

/** A refusal rolls the transaction back, so only accepted ballots leave a receipt. */
export async function castBallot(
  deps: Deps,
  roomId: string,
  token: string,
  input: { phaseId: string; route: string; expectedRevision: number; commandId: string },
): Promise<BallotResponse> {
  const { phaseId, route, expectedRevision } = input;
  const command = { id: input.commandId, type: 'ballot.put', payload: { phaseId, route, expectedRevision } };
  try {
    return await runCommand(deps, roomId, token, command, async ({ tx, session, now }) => {
      const match = await loadMatch(tx, roomId);
      if (!match || match.latest.closedAt !== null) {
        throw new Rejected({ accepted: false, reason: 'stale-phase', revision: 0 });
      }
      const box = await loadBallotBox(tx, match);
      const cast = applyBallot(
        box,
        { seat: session.seat, phaseId, route, expectedRevision },
        now.getTime(),
      );
      if (!cast.ok) {
        const revision = box.ballots[session.seat]?.revision ?? 0;
        throw new Rejected({ accepted: false, reason: cast.reason, revision });
      }
      await saveBallot(tx, match, session.seat, cast.ballot);
      return { accepted: true as const, revision: cast.ballot.revision };
    });
  } catch (error) {
    if (error instanceof Rejected) return error.response;
    throw error;
  }
}

export type CloseOutcome = 'closed' | 'already-closed' | 'not-due' | 'stale-phase';

/**
 * Server command, never exposed to clients: resolves one round attempt. Safe to call twice.
 * A timed round cannot close before its deadline. Resolving round two also draws and stores
 * the second insider, so a restart can never redraw it.
 */
export async function closeRound(deps: Deps, roomId: string, phaseId: string): Promise<CloseOutcome> {
  return inTransaction(deps.db, async (tx) => {
    const room = await lockRoom(tx, roomId);
    const match = room && (await loadMatch(tx, roomId));
    if (!match || match.latest.phaseId !== phaseId) return 'stale-phase';
    if (match.latest.closedAt !== null) return 'already-closed';
    const now = deps.now();
    if (match.latest.deadline && now < match.latest.deadline) return 'not-due';

    let next = resolveRound(match.state, finalRoutes(await loadBallotBox(tx, match)));
    if (next.status === 'handoff') next = performHandoff(next, deps.random);
    await saveClose(tx, match, next, now);
    if (next.status === 'completed' || next.status === 'unranked') {
      await tx.query("UPDATE rooms SET status = 'finished', updated_at = $2 WHERE id = $1", [roomId, now]);
    }
    return 'closed';
  });
}

/**
 * Server command: opens the round (or replay) that follows the closed attempt `afterPhaseId`.
 * Returns the new phase ID, or null if that step has already happened or the match is over.
 */
export async function openNextRound(deps: Deps, roomId: string, afterPhaseId: string): Promise<string | null> {
  return inTransaction(deps.db, async (tx) => {
    const room = await lockRoom(tx, roomId);
    if (!room || room.status !== 'in-match') return null;
    const match = await loadMatch(tx, roomId);
    if (!match || match.latest.phaseId !== afterPhaseId || match.latest.closedAt === null) return null;
    const now = deps.now();
    let { state } = match;
    if (state.status === 'replay-pending') {
      state = startReplay(state);
      await saveProgress(tx, match.id, state, now);
    }
    return openRound(tx, match.id, state, room.untimed, now);
  });
}
