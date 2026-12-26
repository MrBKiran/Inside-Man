import { loadConfig } from './config.js';
import { assertSchemaCurrent } from './db/migrator.js';
import { createPool } from './db/pool.js';
import { buildServer } from './server.js';
import { postHogAnalytics } from './services/analytics.js';
import { cryptoRandom } from './services/deps.js';

const config = loadConfig(process.env);
const db = createPool(config.DATABASE_URL);
await assertSchemaCurrent(db);

const analytics =
  config.POSTHOG_KEY === undefined
    ? undefined
    : postHogAnalytics({
        key: config.POSTHOG_KEY,
        host: config.POSTHOG_HOST,
        onError: (reason) => console.warn(JSON.stringify({ level: 40, msg: 'analytics not sent', reason })),
      });

const app = await buildServer(
  { db, now: () => new Date(), random: cryptoRandom, ...(analytics ? { analytics } : {}) },
  {
    allowedOrigins: config.ALLOWED_ORIGINS,
    trustProxy: config.TRUST_PROXY,
    ...(config.CLIENT_IP_HEADER === undefined ? {} : { clientIpHeader: config.CLIENT_IP_HEADER }),
    ...(config.WEB_DIR === undefined ? {} : { webDir: config.WEB_DIR }),
    logger: { level: config.LOG_LEVEL },
  },
);
// Without a listener, a dropped idle connection would crash the process.
db.on('error', (error) => app.log.error({ reason: error.message }, 'idle database connection failed'));

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    app.log.info({ signal }, 'shutting down');
    void app.close().then(() => db.end());
  });
}

await app.listen({ host: config.HOST, port: config.PORT });
