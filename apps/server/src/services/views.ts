/**
 * Builds what one seat may see. Fields are listed one by one so that nothing secret can be copied
 * across by accident.
 */
import type { DebriefView, MatchView, ReportView, RoomView } from '@inside-man/contracts';
import {
  allegianceOf,
  buildCard,
  buildDebrief,
  MIN_BALLOTS,
  ROUNDS_PER_HALF,
  type BallotBox,
  type MatchState,
  type Seat,
} from '@inside-man/engine';
import { inTransaction, type Tx } from '../db/pool.js';
import { asSeat } from './commands.js';
import type { Deps } from './deps.js';
import { loadBallotBox, loadMatch, type StoredMatch } from './matchStore.js';
import { listSeats, lockRoom, type OccupiedSeat, type Room } from './rooms.js';

interface Snapshot {
  readonly room: Room;
  readonly now: Date;
  readonly seats: readonly OccupiedSeat[];
  readonly match: (StoredMatch & {
    readonly box: BallotBox;
    readonly reports: readonly (ReportView & { readonly round: number })[];
    readonly doneSeats: readonly Seat[];
  }) | null;
}

async function loadSnapshot(tx: Tx, room: Room, now: Date): Promise<Snapshot> {
  const seats = await listSeats(tx, room.id);
  // After a rematch the old match is history, not the room's current one.
  const match = room.status === 'lobby' ? null : await loadMatch(tx, room.id);
  if (!match) return { room, now, seats, match: null };

  const reports = await tx.query<{ seat: Seat; report: ReportView['report']; at: Date; round: number }>(
    `SELECT seat, body AS report, created_at AS at, round_number AS round FROM public_reports
     WHERE match_id = $1 ORDER BY position`,
    [match.id],
  );
  const done = await tx.query<{ seat: Seat }>(
    'SELECT seat FROM phase_done WHERE match_id = $1 AND phase_id = $2 ORDER BY seat',
    [match.id, match.phase.id],
  );
  return {
    room,
    now,
    seats,
    match: {
      ...match,
      box: await loadBallotBox(tx, match),
      reports: reports.rows.map((row) => ({ ...row, at: row.at.toISOString() })),
      doneSeats: done.rows.map((row) => row.seat),
    },
  };
}

export function debriefView(state: MatchState): DebriefView {
  const debrief = buildDebrief(state);
  return {
    ranked: debrief.ranked,
    team: debrief.team,
    jobs: debrief.jobs,
    insiders: { first: debrief.insiders.first, second: debrief.insiders.second ?? null },
    rounds: debrief.rounds.map((result) => {
      const round = state.mission.rounds[result.roundNumber - 1]!;
      return {
        round: result.roundNumber,
        attempt: result.attempt,
        chosenRoute: result.chosenRoute,
        correctRoute: result.correctRoute,
        success: result.success,
        tied: result.tied,
        tally: result.tally,
        validPrefixes: round.valid,
        budget: round.budget,
        limit: round.limit,
        scores: result.scores.map(({ seat, earned, available }) => ({ seat, earned, available })),
        evidence: result.evidence,
      };
    }),
    players: debrief.players,
  };
}

function matchView(match: NonNullable<Snapshot['match']>, seat: Seat, present: number): MatchView {
  const { state, phase } = match;
  // During the result the engine has already moved on; players are still looking at the last round.
  const round = phase.name === 'result' ? state.results.at(-1)!.roundNumber : state.roundNumber;
  const attempt = phase.name === 'result' ? state.results.at(-1)!.attempt : state.attempt;
  // The new allegiance stays hidden until the handoff, even though it is already drawn.
  const insider = round <= ROUNDS_PER_HALF ? state.insiders.first : state.insiders.second!;
  const inRound = phase.name === 'briefing' || phase.name === 'discussion' || phase.name === 'ballot';
  const ballot = inRound ? match.box.ballots[seat] : undefined;

  return {
    status: state.status as MatchView['status'],
    round,
    attempt,
    phase: phase.name,
    phaseId: phase.id,
    endsAt: phase.endsAt?.toISOString() ?? null,
    paused: phase.pause && {
      reason: phase.pause.reason,
      remainingMs: phase.pause.remainingMs,
    },
    results: state.results.map((result) => ({
      round: result.roundNumber,
      chosenRoute: result.chosenRoute,
      success: result.success,
      tied: result.tied,
    })),
    reports: match.reports
      .filter((report) => report.round === round)
      .map(({ seat: author, report, at }) => ({ seat: author, report, at })),
    doneSeats: match.doneSeats,
    doneNeeded: Math.max(MIN_BALLOTS, present),
    debrief: phase.name === 'ended' ? debriefView(state) : null,
    you: {
      allegiance: allegianceOf(seat, insider),
      ballot: ballot ? { route: ballot.route, revision: ballot.revision } : null,
      card: inRound ? buildCard(state.mission, state.roundNumber, state.jobs[seat]) : null,
    },
  };
}

function seatView({ room, now, seats, match }: Snapshot, seat: Seat): RoomView {
  return {
    roomId: room.id,
    serverTime: now.toISOString(),
    status: room.status,
    untimed: room.untimed,
    seat,
    players: seats.map((player) => ({
      seat: player.seat,
      name: player.name,
      ready: player.ready,
      host: player.seat === room.hostSeat,
      job: match?.state.jobs[player.seat] ?? null,
    })),
    match: match ? matchView(match, seat, seats.filter((player) => !player.gone).length) : null,
  };
}

export async function getRoomView(deps: Deps, roomId: string, token: string): Promise<RoomView> {
  return asSeat(
    deps,
    roomId,
    token,
    async ({ tx, room, session, now }) => seatView(await loadSnapshot(tx, room, now), session.seat),
    'SHARE',
  );
}

/**
 * Views for several live sessions of one room, all from the same moment.
 * A session that was replaced, left or expired gets no entry.
 */
export async function getSessionViews(
  deps: Deps,
  roomId: string,
  sessionIds: readonly string[],
): Promise<Map<string, RoomView>> {
  return inTransaction(deps.db, async (tx) => {
    const room = await lockRoom(tx, roomId, 'SHARE');
    if (!room) return new Map();
    const now = deps.now();
    const { rows } = await tx.query<{ id: string; seat: Seat }>(
      `SELECT id, seat FROM sessions
       WHERE room_id = $1 AND id = ANY($2) AND revoked_at IS NULL AND expires_at > $3`,
      [roomId, sessionIds, now],
    );
    const snapshot = await loadSnapshot(tx, room, now);
    return new Map(rows.map(({ id, seat }) => [id, seatView(snapshot, seat)]));
  });
}
