import type { Tx } from '../db/pool.js';
import { inTransaction } from '../db/pool.js';
import type { Deps } from './deps.js';
import { AppError } from './errors.js';
import { lockRoom, type Room } from './rooms.js';
import { sha256 } from './secrets.js';
import { authenticate, type Session } from './sessions.js';

export interface Command {
  readonly id: string;
  readonly type: string;
  /** Everything the player chose. Reusing an ID with a different payload is refused. */
  readonly payload: Readonly<Record<string, string | number | boolean>>;
}

export interface CommandContext {
  readonly tx: Tx;
  readonly room: Room;
  readonly session: Session;
  readonly now: Date;
}

function hashPayload(command: Command): Buffer {
  const entries = Object.entries(command.payload).sort(([a], [b]) => (a < b ? -1 : 1));
  return sha256(JSON.stringify([command.type, entries]));
}

/** Runs `work` for an authenticated seat inside the room's lock. */
export async function asSeat<T>(
  deps: Deps,
  roomId: string,
  token: string,
  work: (context: CommandContext) => Promise<T>,
  lock: 'UPDATE' | 'SHARE' = 'UPDATE',
): Promise<T> {
  return inTransaction(deps.db, async (tx) => {
    const room = await lockRoom(tx, roomId, lock);
    if (!room) throw new AppError('unauthorized', 'Sign in to this room again');
    const now = deps.now();
    const session = await authenticate(tx, roomId, token, now);
    return work({ tx, room, session, now });
  });
}

/**
 * Makes a player command safe to retry. The stored response of an accepted command is returned
 * unchanged; a refused command leaves no receipt and is checked again.
 */
export async function runCommand<T extends object>(
  deps: Deps,
  roomId: string,
  token: string,
  command: Command,
  work: (context: CommandContext) => Promise<T>,
): Promise<T> {
  const result = await asSeat(deps, roomId, token, async (context) => {
    const { tx, session, now } = context;
    const hash = hashPayload(command);
    const { rows } = await tx.query<{ payload_hash: Buffer; response: T }>(
      'SELECT payload_hash, response FROM command_receipts WHERE session_id = $1 AND command_id = $2',
      [session.id, command.id],
    );
    const receipt = rows[0];
    if (receipt) {
      if (!receipt.payload_hash.equals(hash)) {
        throw new AppError('command-reused', 'That command ID was already used for something else');
      }
      return receipt.response;
    }

    const response = await work(context);
    await tx.query(
      `INSERT INTO command_receipts (session_id, command_id, command_type, payload_hash, response, created_at)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [session.id, command.id, command.type, hash, JSON.stringify(response), now],
    );
    return response;
  });
  deps.events?.publish(roomId);
  return result;
}
