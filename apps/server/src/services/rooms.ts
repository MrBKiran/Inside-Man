import type { RoomStatus } from '@inside-man/contracts';
import type { Seat } from '@inside-man/engine';
import type { Tx } from '../db/pool.js';
import { AppError } from './errors.js';

export interface Room {
  readonly id: string;
  readonly status: RoomStatus;
  readonly untimed: boolean;
  readonly hostSeat: Seat;
}

export interface OccupiedSeat {
  readonly seat: Seat;
  readonly name: string;
  readonly ready: boolean;
  /** Past the reconnect grace. */
  readonly gone: boolean;
}

/**
 * Locks the room row for the rest of the transaction. Every write takes this lock first,
 * so changes to one room happen one at a time, even across several server processes.
 */
export async function lockRoom(tx: Tx, roomId: string, mode: 'UPDATE' | 'SHARE' = 'UPDATE'): Promise<Room | null> {
  const { rows } = await tx.query<Room>(
    `SELECT id, status, untimed, host_seat AS "hostSeat" FROM rooms WHERE id = $1 FOR ${mode}`,
    [roomId],
  );
  return rows[0] ?? null;
}

export async function listSeats(tx: Tx, roomId: string): Promise<OccupiedSeat[]> {
  const { rows } = await tx.query<OccupiedSeat>(
    'SELECT seat, name, ready, gone FROM seats WHERE room_id = $1 ORDER BY seat',
    [roomId],
  );
  return rows;
}

export function requireStatus(room: Room, status: RoomStatus): void {
  if (room.status !== status) {
    throw new AppError('wrong-state', `Not allowed while the room is ${room.status}`);
  }
}

export function requireHost(room: Room, seat: Seat): void {
  if (room.hostSeat !== seat) throw new AppError('forbidden', 'Only the host can do that');
}
