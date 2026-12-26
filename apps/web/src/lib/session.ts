/**
 * Where this browser keeps its seat. The tab's own copy wins, so five tabs can hold five seats;
 * a new tab falls back to the seat last used on this device.
 */
import type { SeatCredentials } from '@inside-man/contracts';

const key = (roomId: string) => `inside-man:seat:${roomId}`;

function read(store: Storage, roomId: string): SeatCredentials | null {
  try {
    const raw = store.getItem(key(roomId));
    const value = raw ? (JSON.parse(raw) as Partial<SeatCredentials>) : null;
    return value?.roomId === roomId && typeof value.sessionToken === 'string' && value.seat
      ? (value as SeatCredentials)
      : null;
  } catch {
    return null;
  }
}

export function loadSeat(roomId: string): SeatCredentials | null {
  return read(sessionStorage, roomId) ?? read(localStorage, roomId);
}

export function saveSeat(seat: SeatCredentials): void {
  const raw = JSON.stringify(seat);
  for (const store of [sessionStorage, localStorage]) {
    try {
      store.setItem(key(seat.roomId), raw);
    } catch {
      // Private browsing may refuse storage. The seat then lasts until the page is closed.
    }
  }
  memory.set(seat.roomId, seat);
}

/** Forgets a dead sign-in without touching a different one another tab saved since. */
export function forgetSeat(seat: SeatCredentials): void {
  memory.delete(seat.roomId);
  for (const store of [sessionStorage, localStorage]) {
    if (read(store, seat.roomId)?.sessionToken === seat.sessionToken) store.removeItem(key(seat.roomId));
  }
}

const memory = new Map<string, SeatCredentials>();
export const findSeat = (roomId: string): SeatCredentials | null => memory.get(roomId) ?? loadSeat(roomId);
