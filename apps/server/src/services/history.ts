/** Finished matches in a room. Everything in them was already revealed in their debriefs. */
import type { MatchHistory, PastMatch } from '@inside-man/contracts';
import type { Seat } from '@inside-man/engine';
import { asSeat } from './commands.js';
import type { Deps } from './deps.js';
import { loadMatch } from './matchStore.js';
import { debriefView } from './views.js';

/** Only matches the caller sat in: a newcomer to a seat does not get its earlier holder's history. */
export async function getMatchHistory(deps: Deps, roomId: string, token: string): Promise<MatchHistory> {
  return asSeat(
    deps,
    roomId,
    token,
    async ({ tx, session }) => {
      const { rows } = await tx.query<{ id: string; number: number; endedAt: Date }>(
        `SELECT m.id, m.number, m.ended_at AS "endedAt" FROM matches m
         JOIN seats s ON s.room_id = m.room_id AND s.seat = $2
         WHERE m.room_id = $1 AND m.phase = 'ended' AND m.started_at >= s.joined_at
         ORDER BY m.number DESC LIMIT 20`,
        [roomId, session.seat],
      );
      const matches: PastMatch[] = [];
      for (const row of rows) {
        const match = (await loadMatch(tx, roomId, row.number))!;
        const players = await tx.query<{ seat: Seat; name: string }>(
          'SELECT seat, name FROM match_players WHERE match_id = $1 ORDER BY seat',
          [row.id],
        );
        matches.push({
          number: row.number,
          endedAt: row.endedAt.toISOString(),
          players: players.rows,
          debrief: debriefView(match.state),
        });
      }
      return { matches };
    },
    'SHARE',
  );
}
