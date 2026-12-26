import { randomUUID } from 'node:crypto';
import type { InvitationCreated, SeatCredentials } from '@inside-man/contracts';
import { SEATS, type Seat } from '@inside-man/engine';
import { inTransaction, type Tx } from '../db/pool.js';
import { asSeat, runCommand } from './commands.js';
import type { Deps } from './deps.js';
import { AppError } from './errors.js';
import { listSeats, lockRoom, requireHost, requireStatus } from './rooms.js';
import { newToken, sha256 } from './secrets.js';
import { createSession } from './sessions.js';

export const INVITATION_MINUTES = 60;
const MAX_OPEN_INVITATIONS = 20;

async function addSeat(tx: Tx, roomId: string, seat: Seat, name: string, now: Date): Promise<void> {
  // Not connected yet: the live connection clears `absent_since`.
  await tx.query('INSERT INTO seats (room_id, seat, name, joined_at, absent_since) VALUES ($1, $2, $3, $4, $4)', [
    roomId,
    seat,
    name,
    now,
  ]);
}

export async function createRoom(
  deps: Deps,
  input: { name: string; untimed: boolean },
): Promise<SeatCredentials> {
  const credentials = await inTransaction(deps.db, async (tx): Promise<SeatCredentials> => {
    const roomId = randomUUID();
    const now = deps.now();
    await tx.query(
      `INSERT INTO rooms (id, status, untimed, host_seat, created_at, updated_at)
       VALUES ($1, 'lobby', $2, 1, $3, $3)`,
      [roomId, input.untimed, now],
    );
    await addSeat(tx, roomId, 1, input.name, now);
    const session = await createSession(tx, roomId, 1, now);
    return { roomId, seat: 1, sessionToken: session.token };
  });
  deps.analytics?.room(credentials.roomId, { name: 'room_created', untimed: input.untimed });
  return credentials;
}

export async function createInvitation(
  deps: Deps,
  roomId: string,
  token: string,
): Promise<InvitationCreated> {
  return asSeat(deps, roomId, token, async ({ tx, room, session, now }) => {
    requireHost(room, session.seat);
    requireStatus(room, 'lobby');
    if ((await listSeats(tx, roomId)).length >= SEATS.length) {
      throw new AppError('room-full', 'All five seats are taken');
    }
    const { rows } = await tx.query<{ open: number }>(
      `SELECT count(*)::int AS open FROM invitations
       WHERE room_id = $1 AND used_at IS NULL AND expires_at > $2`,
      [roomId, now],
    );
    if (rows[0]!.open >= MAX_OPEN_INVITATIONS) {
      throw new AppError('too-many-invitations', 'Use an invitation you already created');
    }
    const invitationToken = newToken();
    const expiresAt = new Date(now.getTime() + INVITATION_MINUTES * 60_000);
    await tx.query(
      `INSERT INTO invitations (id, room_id, token_hash, created_at, expires_at)
       VALUES ($1, $2, $3, $4, $5)`,
      [randomUUID(), roomId, sha256(invitationToken), now, expiresAt],
    );
    return { invitationToken, expiresAt: expiresAt.toISOString() };
  });
}

interface InvitationRow {
  id: string;
  usedCommandId: string | null;
  usedSeat: Seat | null;
  usedName: string | null;
}

/**
 * Redeems a single-use invitation. Repeating the same request (same invitation, command ID and name)
 * after a lost response reissues that seat's session and takes no second seat.
 */
export async function joinRoom(
  deps: Deps,
  roomId: string,
  input: { invitationToken: string; name: string; commandId: string },
): Promise<SeatCredentials> {
  const refused = () => new AppError('invalid-invitation', 'That invitation is not valid any more');
  /** Set only when a new seat is taken, not when a lost reply is repeated. */
  let players: number | undefined;
  const credentials = await inTransaction(deps.db, async (tx) => {
    const room = await lockRoom(tx, roomId);
    if (!room) throw refused();
    const now = deps.now();
    const { rows } = await tx.query<InvitationRow>(
      `SELECT i.id, i.used_command_id AS "usedCommandId", s.seat AS "usedSeat", t.name AS "usedName"
       FROM invitations i
       LEFT JOIN sessions s ON s.id = i.used_session_id
       LEFT JOIN seats t ON t.room_id = s.room_id AND t.seat = s.seat
       WHERE i.token_hash = $1 AND i.room_id = $2 AND i.expires_at > $3`,
      [sha256(input.invitationToken), roomId, now],
    );
    const invitation = rows[0];
    if (!invitation) throw refused();

    let seat: Seat;
    if (invitation.usedCommandId !== null) {
      const sameRequest =
        invitation.usedCommandId === input.commandId && invitation.usedName === input.name;
      if (!sameRequest || invitation.usedSeat === null) throw refused();
      seat = invitation.usedSeat;
    } else {
      requireStatus(room, 'lobby');
      const seats = await listSeats(tx, roomId);
      const free = SEATS.find((candidate) => seats.every((taken) => taken.seat !== candidate));
      if (free === undefined) throw new AppError('room-full', 'All five seats are taken');
      if (seats.some((taken) => taken.name.toLowerCase() === input.name.toLowerCase())) {
        throw new AppError('name-taken', 'Someone in this room already uses that name');
      }
      seat = free;
      await addSeat(tx, roomId, seat, input.name, now);
      players = seats.length + 1;
    }

    const session = await createSession(tx, roomId, seat, now);
    await tx.query(
      `UPDATE invitations SET used_at = coalesce(used_at, $2), used_command_id = $3, used_session_id = $4
       WHERE id = $1`,
      [invitation.id, now, input.commandId, session.id],
    );
    return { roomId, seat, sessionToken: session.token };
  });
  deps.events?.publish(roomId);
  if (players !== undefined) deps.analytics?.room(roomId, { name: 'player_joined', players });
  return credentials;
}

export async function setReady(
  deps: Deps,
  roomId: string,
  token: string,
  input: { ready: boolean; commandId: string },
): Promise<{ ready: boolean }> {
  const command = { id: input.commandId, type: 'room.ready', payload: { ready: input.ready } };
  return runCommand(deps, roomId, token, command, async ({ tx, room, session }) => {
    requireStatus(room, 'lobby');
    await tx.query('UPDATE seats SET ready = $3 WHERE room_id = $1 AND seat = $2', [
      roomId,
      session.seat,
      input.ready,
    ]);
    return { ready: input.ready };
  });
}

/** Frees a lobby seat. The host role passes to the lowest seat; an empty room closes. */
export async function leaveRoom(deps: Deps, roomId: string, token: string): Promise<void> {
  await asSeat(deps, roomId, token, async ({ tx, room, session, now }) => {
    requireStatus(room, 'lobby');
    await tx.query('DELETE FROM seats WHERE room_id = $1 AND seat = $2', [roomId, session.seat]);
    const remaining = await listSeats(tx, roomId);
    const next = remaining[0];
    if (!next) {
      await tx.query(
        "UPDATE rooms SET status = 'closed', closed_at = $2, updated_at = $2 WHERE id = $1",
        [roomId, now],
      );
    } else if (session.seat === room.hostSeat) {
      await tx.query('UPDATE rooms SET host_seat = $2, updated_at = $3 WHERE id = $1', [
        roomId,
        next.seat,
        now,
      ]);
    }
  });
  deps.events?.publish(roomId);
}
