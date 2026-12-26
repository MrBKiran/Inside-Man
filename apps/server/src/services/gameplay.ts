import { randomUUID } from 'node:crypto';
import type { Report } from '@inside-man/contracts';
import {
  castBallot as applyBallot,
  drawIndex,
  NIGHT_FERRY_VARIANTS,
  SEATS,
  startMatch as dealMatch,
  VARIANT_IDS,
  type BallotRejection,
  type VariantId,
} from '@inside-man/engine';
import { runCommand } from './commands.js';
import type { Deps } from './deps.js';
import { AppError } from './errors.js';
import { insertMatch, loadBallotBox, loadMatch, openRound, saveBallot, setPhase } from './matchStore.js';
import { listSeats, requireHost, requireStatus } from './rooms.js';
import { extendSessions } from './sessions.js';

/** Stops one player flooding the board. Counted per round attempt. */
export const MAX_REPORTS_PER_ROUND = 12;

export async function startMatch(
  deps: Deps,
  roomId: string,
  token: string,
  input: { commandId: string },
): Promise<{ started: true }> {
  const command = { id: input.commandId, type: 'match.start', payload: {} };
  /** Set only when this call started the match, not when it repeats an earlier answer. */
  let started: { untimed: boolean } | undefined;
  const response = await runCommand(deps, roomId, token, command, async ({ tx, room, session, now }) => {
    requireHost(room, session.seat);
    requireStatus(room, 'lobby');
    const seats = await listSeats(tx, roomId);
    if (seats.length !== SEATS.length || !seats.every((seat) => seat.ready)) {
      throw new AppError('not-ready', 'All five seats must be occupied and ready');
    }
    // A rematch avoids decks this room has already seen the answers to, while any are left.
    const played = await tx.query<{ variant: VariantId }>(
      'SELECT variant FROM matches WHERE room_id = $1 ORDER BY number',
      [roomId],
    );
    const unseen = VARIANT_IDS.filter((id) => !played.rows.some((row) => row.variant === id));
    const choices = unseen.length > 0 ? unseen : VARIANT_IDS.filter((id) => id !== played.rows.at(-1)?.variant);
    const variant = choices[drawIndex(deps.random, choices.length)]!;
    const state = dealMatch(NIGHT_FERRY_VARIANTS[variant], SEATS, deps.random);
    const matchId = await insertMatch(tx, roomId, variant, state, now);
    await openRound(tx, matchId, state, now);
    await setPhase(tx, matchId, 'briefing', { untimed: room.untimed, now });
    await tx.query("UPDATE rooms SET status = 'in-match', updated_at = $2 WHERE id = $1", [roomId, now]);
    // Someone already missing must still pause this match, once their grace is over.
    await tx.query('UPDATE seats SET gone = false WHERE room_id = $1', [roomId]);
    started = { untimed: room.untimed };
    return { started: true as const };
  });
  if (started) deps.analytics?.room(roomId, { name: 'match_started', ...started });
  return response;
}

/** Host only, after a match: the same five seats return to the lobby and must ready up again. */
export async function rematch(
  deps: Deps,
  roomId: string,
  token: string,
  input: { commandId: string },
): Promise<{ rematch: true }> {
  const command = { id: input.commandId, type: 'room.rematch', payload: {} };
  let again = false;
  const response = await runCommand(deps, roomId, token, command, async ({ tx, room, session, now }) => {
    requireHost(room, session.seat);
    requireStatus(room, 'finished');
    await tx.query("UPDATE rooms SET status = 'lobby', updated_at = $2 WHERE id = $1", [roomId, now]);
    await tx.query('UPDATE seats SET ready = false WHERE room_id = $1', [roomId]);
    await extendSessions(tx, roomId, now);
    again = true;
    return { rematch: true as const };
  });
  if (again) deps.analytics?.room(roomId, { name: 'rematch_started' });
  return response;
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
      if (!match || match.phase.name !== 'ballot' || match.phase.pause) {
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

/** A public claim. It is not checked against the evidence: players may bluff. */
export async function submitReport(
  deps: Deps,
  roomId: string,
  token: string,
  input: { phaseId: string; report: Report; commandId: string },
): Promise<{ reported: true }> {
  const command = {
    id: input.commandId,
    type: 'report.submit',
    payload: { phaseId: input.phaseId, report: JSON.stringify(input.report) },
  };
  return runCommand(deps, roomId, token, command, async ({ tx, room, session, now }) => {
    requireStatus(room, 'in-match');
    const match = await loadMatch(tx, roomId);
    if (!match || match.phase.id !== input.phaseId) {
      throw new AppError('stale-phase', 'That phase has ended');
    }
    const { name, pause, endsAt } = match.phase;
    if (name !== 'discussion' || pause || (endsAt && now >= endsAt)) {
      throw new AppError('wrong-state', 'Reports can only be sent during the discussion');
    }
    const { roundNumber, attempt } = match.state;
    const { rows } = await tx.query<{ sent: number }>(
      `SELECT count(*)::int AS sent FROM public_reports
       WHERE match_id = $1 AND round_number = $2 AND attempt = $3 AND seat = $4`,
      [match.id, roundNumber, attempt, session.seat],
    );
    if (rows[0]!.sent >= MAX_REPORTS_PER_ROUND) {
      throw new AppError('too-many-reports', 'You have sent all your reports for this round');
    }
    await tx.query(
      `INSERT INTO public_reports (id, match_id, round_number, attempt, seat, body, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [randomUUID(), match.id, roundNumber, attempt, session.seat, JSON.stringify(input.report), now],
    );
    return { reported: true as const };
  });
}
