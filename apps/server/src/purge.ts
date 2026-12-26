/**
 * Operator's deletion tool. With no argument it removes every room nobody can reach any more (the
 * server also does this hourly). `--room <id>` removes one room now, for a deletion request.
 */
import { parseArgs } from 'node:util';
import { z } from 'zod';
import { loadConfig } from './config.js';
import { createPool, inTransaction } from './db/pool.js';
import { cryptoRandom } from './services/deps.js';
import { deleteRoom, purgeExpiredRooms } from './services/retention.js';

const { values } = parseArgs({ options: { room: { type: 'string' } } });
const room = z.uuid().optional().parse(values.room);
const db = createPool(loadConfig(process.env).DATABASE_URL);
try {
  if (room === undefined) {
    const count = await purgeExpiredRooms({ db, now: () => new Date(), random: cryptoRandom });
    console.log(`Deleted ${count} expired room(s).`);
  } else {
    const deleted = await inTransaction(db, (tx) => deleteRoom(tx, room));
    console.log(deleted ? 'Room deleted.' : 'No room has that ID.');
  }
} finally {
  await db.end();
}
