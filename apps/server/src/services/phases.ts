/**
 * The match's clock:
 * briefing -> discussion -> ballot -> result -> (handoff after round two) -> briefing ... -> ended.
 * Every step runs under the room lock and names the phase it leaves, so it happens only once.
 */
import {
  closeRound as resolveRound,
  finalRoutes,
  MIN_BALLOTS,
  performHandoff,
  ROUNDS_PER_HALF,
  startReplay,
} from '@inside-man/engine';
import { inTransaction, type Tx } from '../db/pool.js';
import { runCommand, type CommandContext } from './commands.js';
import type { UsageEvent } from './analytics.js';
import type { Deps } from './deps.js';
import { AppError } from './errors.js';
import {
  loadBallotBox,
  loadMatch,
  openRound,
  saveClose,
  saveProgress,
  setPhase,
  type StoredMatch,
} from './matchStore.js';
import { pausePhase } from './pause.js';
import { lockRoom, requireHost, requireStatus, type Room } from './rooms.js';

interface Step {
  readonly deps: Deps;
  readonly tx: Tx;
  readonly room: Room;
  readonly match: StoredMatch;
  readonly now: Date;
  /** What to count once the transaction has committed. */
  readonly counted: UsageEvent[];
}

async function finish({ tx, room, match, now, counted }: Step, ranked: boolean): Promise<void> {
  counted.push({ name: 'match_finished', ranked, untimed: room.untimed });
  await setPhase(tx, match.id, 'ended', { untimed: room.untimed, now });
  await tx.query("UPDATE rooms SET status = 'finished', updated_at = $2 WHERE id = $1", [room.id, now]);
}

/** Resolves the ballot. Resolving round two also draws and stores the second insider. */
async function closeBallot(step: Step): Promise<void> {
  const { deps, tx, room, match, now } = step;
  let next = resolveRound(match.state, finalRoutes(await loadBallotBox(tx, match)));
  if (next.status === 'handoff') next = performHandoff(next, deps.random);
  await saveClose(tx, match, next, now);

  if (next.status === 'unranked') return finish(step, false);
  if (next.status === 'replay-pending') {
    // Too few ballots: the replay is set up at once, paused until the host resumes.
    const replay = startReplay(next);
    await saveProgress(tx, match.id, replay, now);
    await openRound(tx, match.id, replay, now);
    step.counted.push({ name: 'match_paused', reason: 'quorum' });
    return setPhase(tx, match.id, 'briefing', { untimed: room.untimed, now, pause: 'quorum' });
  }
  return setPhase(tx, match.id, 'result', { untimed: room.untimed, now });
}

async function moveOn(step: Step): Promise<void> {
  const { tx, room, match, now } = step;
  const { state, phase } = match;
  const options = { untimed: room.untimed, now };
  const beginRound = async () => {
    await openRound(tx, match.id, state, now);
    await setPhase(tx, match.id, 'briefing', options);
  };

  switch (phase.name) {
    case 'briefing':
      return setPhase(tx, match.id, 'discussion', options);
    case 'discussion':
      return setPhase(tx, match.id, 'ballot', options);
    case 'ballot':
      return closeBallot(step);
    case 'result':
      if (state.status === 'completed') return finish(step, true);
      if (state.results.length === ROUNDS_PER_HALF && state.attempt === 1) {
        return setPhase(tx, match.id, 'handoff', options);
      }
      return beginRound();
    case 'handoff':
      return beginRound();
    case 'ended':
      return;
  }
}

export type AdvanceOutcome = 'advanced' | 'stale-phase' | 'paused' | 'not-due';

/** Server command, never exposed to clients: ends a timed phase whose time is up. Safe to repeat. */
export async function advancePhase(deps: Deps, roomId: string, phaseId: string): Promise<AdvanceOutcome> {
  const counted: UsageEvent[] = [];
  const outcome = await inTransaction(deps.db, async (tx): Promise<AdvanceOutcome> => {
    const room = await lockRoom(tx, roomId);
    const match = room && (await loadMatch(tx, roomId));
    if (!match || match.phase.id !== phaseId || match.phase.name === 'ended') return 'stale-phase';
    if (match.phase.pause) return 'paused';
    const now = deps.now();
    if (!match.phase.endsAt || now < match.phase.endsAt) return 'not-due';
    await moveOn({ deps, tx, room, match, now, counted });
    return 'advanced';
  });
  if (outcome === 'advanced') deps.events?.publish(roomId);
  for (const event of counted) deps.analytics?.room(roomId, event);
  return outcome;
}

/** Advances every timed phase that is due. Returns how many moved. */
export async function advanceDuePhases(
  deps: Deps,
  onError: (error: unknown, roomId: string) => void,
): Promise<number> {
  const { rows } = await deps.db.query<{ roomId: string; phaseId: string }>(
    `SELECT room_id AS "roomId", phase_id AS "phaseId" FROM matches
     WHERE phase_ends_at <= $1 ORDER BY phase_ends_at LIMIT 100`,
    [deps.now()],
  );
  let advanced = 0;
  for (const { roomId, phaseId } of rows) {
    try {
      if ((await advancePhase(deps, roomId, phaseId)) === 'advanced') advanced += 1;
    } catch (error) {
      onError(error, roomId);
    }
  }
  return advanced;
}

async function liveMatch({ tx, room }: CommandContext): Promise<StoredMatch> {
  requireStatus(room, 'in-match');
  const match = await loadMatch(tx, room.id);
  if (!match || match.phase.name === 'ended') throw new AppError('wrong-state', 'The match is over');
  return match;
}

/**
 * Untimed rooms only: the phase ends when everyone who has not dropped out has said they are ready to
 * move on. It takes at least three, the number a vote needs.
 */
export async function markDone(
  deps: Deps,
  roomId: string,
  token: string,
  input: { phaseId: string; commandId: string },
): Promise<{ done: true }> {
  const command = { id: input.commandId, type: 'phase.done', payload: { phaseId: input.phaseId } };
  const counted: UsageEvent[] = [];
  const response = await runCommand(deps, roomId, token, command, async (context) => {
    const { tx, room, session, now } = context;
    const match = await liveMatch(context);
    if (!room.untimed) throw new AppError('wrong-state', 'Timed rooms move on by the clock');
    if (match.phase.id !== input.phaseId) throw new AppError('stale-phase', 'That phase has ended');
    if (match.phase.pause) throw new AppError('wrong-state', 'The match is paused');
    if (match.phase.name === 'ballot' && !(await loadBallotBox(tx, match)).ballots[session.seat]) {
      throw new AppError('wrong-state', 'Cast your vote first');
    }
    await tx.query(
      'INSERT INTO phase_done (match_id, phase_id, seat) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING',
      [match.id, match.phase.id, session.seat],
    );
    const { rows } = await tx.query<{ done: number; waiting: number }>(
      `SELECT count(d.seat)::int AS done, count(*) FILTER (WHERE d.seat IS NULL AND NOT s.gone)::int AS waiting
       FROM seats s LEFT JOIN phase_done d ON d.match_id = $1 AND d.phase_id = $2 AND d.seat = s.seat
       WHERE s.room_id = $3`,
      [match.id, match.phase.id, room.id],
    );
    const { done, waiting } = rows[0]!;
    if (waiting === 0 && done >= MIN_BALLOTS) await moveOn({ deps, tx, room, match, now, counted });
    return { done: true as const };
  });
  for (const event of counted) deps.analytics?.room(roomId, event);
  return response;
}

/** Host only. The time left in the phase is kept. */
export async function pauseMatch(
  deps: Deps,
  roomId: string,
  token: string,
  input: { commandId: string },
): Promise<{ paused: true }> {
  const command = { id: input.commandId, type: 'room.pause', payload: {} };
  let paused = false;
  const response = await runCommand(deps, roomId, token, command, async (context) => {
    const { tx, room, session, now } = context;
    requireHost(room, session.seat);
    const match = await liveMatch(context);
    if (match.phase.pause) throw new AppError('wrong-state', 'The match is already paused');
    await pausePhase(tx, match, 'host', now);
    paused = true;
    return { paused: true as const };
  });
  if (paused) deps.analytics?.room(roomId, { name: 'match_paused', reason: 'host' });
  return response;
}

/** Host only. The phase gets a new ID, so anything sent for the old one is refused. */
export async function resumeMatch(
  deps: Deps,
  roomId: string,
  token: string,
  input: { commandId: string },
): Promise<{ paused: false }> {
  const command = { id: input.commandId, type: 'room.resume', payload: {} };
  return runCommand(deps, roomId, token, command, async (context) => {
    const { tx, room, session, now } = context;
    requireHost(room, session.seat);
    const match = await liveMatch(context);
    const { pause } = match.phase;
    if (!pause) throw new AppError('wrong-state', 'The match is not paused');
    const endsAt = pause.remainingMs === null ? null : new Date(now.getTime() + pause.remainingMs);
    await tx.query(
      `UPDATE matches SET phase_id = gen_random_uuid(), phase_ends_at = $2, pause_reason = NULL,
              pause_remaining_ms = NULL WHERE id = $1`,
      [match.id, endsAt],
    );
    return { paused: false as const };
  });
}
