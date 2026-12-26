import { loadConfig } from './config.js';
import { migrate } from './db/migrator.js';
import { createPool } from './db/pool.js';

const db = createPool(loadConfig(process.env).DATABASE_URL);
try {
  const applied = await migrate(db);
  console.log(applied.length ? `Applied: ${applied.join(', ')}` : 'Database is already up to date.');
} finally {
  await db.end();
}
