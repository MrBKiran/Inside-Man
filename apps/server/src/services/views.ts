import type { MatchView, RoomView } from '@inside-man/contracts';
import { allegianceOf, currentInsider, type Seat } from '@inside-man/engine';
import type { Tx } from '../db/pool.js';
import { asSeat } from './commands.js';
import type { Deps } from './deps.js';
import { loadBallotBox, loadMatch, type StoredMatch } from './matchStore.js';
import { listSeats } from './rooms.js';

/** Fields are listed one by one so that nothing secret can be copied across by accident. */
async function matchView(tx: Tx, match: StoredMatch, seat: Seat): Promise<MatchView> {
  const { state, latest } = match;
  const open = latest.closedAt === null;
  const ballot = open ? (await loadBallotBox(tx, match)).ballots[seat] : undefined;
  return {
    status: state.status as MatchView['status'],
    round: state.roundNumber,
    attempt: state.attempt,
    phaseId: open ? latest.phaseId : null,
    ballotDeadline: open ? (latest.deadline?.toISOString() ?? null) : null,
    you: {
      allegiance: allegianceOf(seat, currentInsider(state)),
      ballot: ballot ? { route: ballot.route, revision: ballot.revision } : null,
    },
  };
}

export async function getRoomView(deps: Deps, roomId: string, token: string): Promise<RoomView> {
  return asSeat(
    deps,
    roomId,
    token,
    async ({ tx, room, session }) => {
      const seats = await listSeats(tx, roomId);
      const match = await loadMatch(tx, roomId);
      return {
        roomId,
        status: room.status,
        untimed: room.untimed,
        seat: session.seat,
        players: seats.map(({ seat, name, ready }) => ({
          seat,
          name,
          ready,
          host: seat === room.hostSeat,
          job: match?.state.jobs[seat] ?? null,
        })),
        match: match ? await matchView(tx, match, session.seat) : null,
      };
    },
    'SHARE',
  );
}
