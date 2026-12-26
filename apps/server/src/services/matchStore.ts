/** Maps the engine's MatchState to rows and back. Every function runs inside the room's lock. */
import { randomUUID } from 'node:crypto';
import {
  NIGHT_FERRY_VARIANTS,
  PHASE_SECONDS,
  type Ballot,
  type BallotBox,
  type JobAssignment,
  type MatchState,
  type RoundResult,
  type RoundScore,
  type Seat,
  type VariantId,
} from '@inside-man/engine';
import type { Tx } from '../db/pool.js';

export interface RoundAttempt {
  readonly roundNumber: number;
  readonly attempt: number;
  readonly phaseId: string;
  readonly deadline: Date | null;
  readonly closedAt: Date | null;
}

export interface StoredMatch {
  readonly id: string;
  readonly variant: VariantId;
  readonly state: MatchState;
  /** The most recent round attempt, open or closed. */
  readonly latest: RoundAttempt;
}

/** Briefing, discussion and ballot share one deadline until Phase 3 adds phase timers. */
export const ROUND_SECONDS =
  PHASE_SECONDS.briefing + PHASE_SECONDS.discussion + PHASE_SECONDS.ballot;

export async function openRound(
  tx: Tx,
  matchId: string,
  state: MatchState,
  untimed: boolean,
  now: Date,
): Promise<string> {
  const phaseId = randomUUID();
  const deadline = untimed ? null : new Date(now.getTime() + ROUND_SECONDS * 1000);
  await tx.query(
    `INSERT INTO round_attempts (match_id, round_number, attempt, phase_id, opened_at, ballot_deadline)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [matchId, state.roundNumber, state.attempt, phaseId, now, deadline],
  );
  return phaseId;
}

export async function insertMatch(
  tx: Tx,
  roomId: string,
  variant: VariantId,
  state: MatchState,
  now: Date,
): Promise<string> {
  const id = randomUUID();
  await tx.query(
    `INSERT INTO matches (id, room_id, number, variant, status, round_number, attempt, insider_first, started_at)
     SELECT $1, $2, coalesce(max(number), 0) + 1, $3, $4, $5, $6, $7, $8 FROM matches WHERE room_id = $2`,
    [id, roomId, variant, state.status, state.roundNumber, state.attempt, state.insiders.first, now],
  );
  for (const [seat, job] of Object.entries(state.jobs)) {
    await tx.query('INSERT INTO job_assignments (match_id, seat, job) VALUES ($1, $2, $3)', [
      id,
      Number(seat),
      job,
    ]);
  }
  return id;
}

async function loadResults(tx: Tx, matchId: string): Promise<RoundResult[]> {
  const results = await tx.query<Omit<RoundResult, 'scores'>>(
    `SELECT round_number AS "roundNumber", attempt, chosen_route AS "chosenRoute",
            correct_route AS "correctRoute", success, tally, tied
     FROM round_results WHERE match_id = $1 ORDER BY round_number`,
    [matchId],
  );
  const scores = await tx.query<RoundScore & { round_number: number }>(
    `SELECT round_number, seat, allegiance, earned, available, reason
     FROM scores WHERE match_id = $1 ORDER BY round_number, seat`,
    [matchId],
  );
  return results.rows.map((result) => ({
    ...result,
    scores: scores.rows
      .filter((row) => row.round_number === result.roundNumber)
      .map(({ round_number: _, ...score }) => score),
  }));
}

/** Rebuilds the engine state exactly from the database. Nothing is kept in memory between commands. */
export async function loadMatch(tx: Tx, roomId: string): Promise<StoredMatch | null> {
  const match = await tx.query<{
    id: string;
    variant: VariantId;
    status: MatchState['status'];
    roundNumber: number;
    attempt: number;
    first: Seat;
    second: Seat | null;
  }>(
    `SELECT id, variant, status, round_number AS "roundNumber", attempt,
            insider_first AS first, insider_second AS second
     FROM matches WHERE room_id = $1 ORDER BY number DESC LIMIT 1`,
    [roomId],
  );
  const row = match.rows[0];
  if (!row) return null;

  const jobs = await tx.query<{ seat: Seat; job: JobAssignment[Seat] }>(
    'SELECT seat, job FROM job_assignments WHERE match_id = $1',
    [row.id],
  );
  const latest = await tx.query<RoundAttempt>(
    `SELECT round_number AS "roundNumber", attempt, phase_id AS "phaseId",
            ballot_deadline AS deadline, closed_at AS "closedAt"
     FROM round_attempts WHERE match_id = $1 ORDER BY round_number DESC, attempt DESC LIMIT 1`,
    [row.id],
  );

  return {
    id: row.id,
    variant: row.variant,
    latest: latest.rows[0]!,
    state: {
      mission: NIGHT_FERRY_VARIANTS[row.variant],
      jobs: Object.fromEntries(jobs.rows.map(({ seat, job }) => [seat, job])) as JobAssignment,
      insiders: row.second === null ? { first: row.first } : { first: row.first, second: row.second },
      status: row.status,
      roundNumber: row.roundNumber,
      attempt: row.attempt,
      results: await loadResults(tx, row.id),
    },
  };
}

export async function loadBallotBox(tx: Tx, match: StoredMatch): Promise<BallotBox> {
  const { roundNumber, attempt, phaseId, deadline } = match.latest;
  const { rows } = await tx.query<{ seat: Seat; route: Ballot['route']; revision: number; acceptedAt: Date }>(
    `SELECT seat, route, revision, accepted_at AS "acceptedAt" FROM ballots
     WHERE match_id = $1 AND round_number = $2 AND attempt = $3`,
    [match.id, roundNumber, attempt],
  );
  return {
    phaseId,
    deadline: deadline?.getTime() ?? null,
    ballots: Object.fromEntries(
      rows.map(({ seat, route, revision, acceptedAt }) => [
        seat,
        { route, revision, acceptedAt: acceptedAt.getTime() },
      ]),
    ),
  };
}

export async function saveBallot(tx: Tx, match: StoredMatch, seat: Seat, ballot: Ballot): Promise<void> {
  await tx.query(
    `INSERT INTO ballots (match_id, round_number, attempt, seat, route, revision, accepted_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (match_id, round_number, attempt, seat)
     DO UPDATE SET route = excluded.route, revision = excluded.revision, accepted_at = excluded.accepted_at`,
    [
      match.id,
      match.latest.roundNumber,
      match.latest.attempt,
      seat,
      ballot.route,
      ballot.revision,
      new Date(ballot.acceptedAt),
    ],
  );
}

async function insertResult(tx: Tx, matchId: string, result: RoundResult, now: Date): Promise<void> {
  await tx.query(
    `INSERT INTO round_results
       (match_id, round_number, attempt, chosen_route, correct_route, success, tally, tied, resolved_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [
      matchId,
      result.roundNumber,
      result.attempt,
      result.chosenRoute,
      result.correctRoute,
      result.success,
      JSON.stringify(result.tally),
      result.tied,
      now,
    ],
  );
  for (const score of result.scores) {
    await tx.query(
      `INSERT INTO scores (match_id, round_number, seat, allegiance, earned, available, reason)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [matchId, result.roundNumber, score.seat, score.allegiance, score.earned, score.available, score.reason],
    );
  }
}

/** Persists the outcome of closing the latest attempt. */
export async function saveClose(tx: Tx, match: StoredMatch, next: MatchState, now: Date): Promise<void> {
  await tx.query(
    'UPDATE round_attempts SET closed_at = $4 WHERE match_id = $1 AND round_number = $2 AND attempt = $3',
    [match.id, match.latest.roundNumber, match.latest.attempt, now],
  );
  for (const result of next.results.slice(match.state.results.length)) {
    await insertResult(tx, match.id, result, now);
  }
  await saveProgress(tx, match.id, next, now);
}

export async function saveProgress(tx: Tx, matchId: string, state: MatchState, now: Date): Promise<void> {
  const ended = state.status === 'completed' || state.status === 'unranked';
  await tx.query(
    `UPDATE matches SET status = $2, round_number = $3, attempt = $4, insider_second = $5, ended_at = $6
     WHERE id = $1`,
    [matchId, state.status, state.roundNumber, state.attempt, state.insiders.second ?? null, ended ? now : null],
  );
}
