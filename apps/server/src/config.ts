import { z } from 'zod';

/** Comma-separated origins. Each is reduced to the exact form a browser sends, without a final slash. */
const origins = z
  .string()
  .transform((value) => value.split(',').map((item) => item.trim()).filter(Boolean))
  .pipe(z.array(z.url({ protocol: /^https?$/ }).transform((value) => new URL(value).origin)));

const schema = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  HOST: z.string().min(1).default('127.0.0.1'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  /** Browser origins that may call the API. */
  ALLOWED_ORIGINS: origins.default(['http://localhost:5173']),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'silent']).default('info'),
  /** Set true only behind a reverse proxy, so rate limits see the real client address. */
  TRUST_PROXY: z.enum(['true', 'false']).default('false').transform((value) => value === 'true'),
  /** Folder of the built web client. Set in production so this server serves the whole game. */
  WEB_DIR: z.string().min(1).optional(),
});

export type Config = z.infer<typeof schema>;

/** Reports which variables are wrong without echoing their values. */
export function loadConfig(env: NodeJS.ProcessEnv): Config {
  const result = schema.safeParse(env);
  if (!result.success) {
    const names = [...new Set(result.error.issues.map((issue) => String(issue.path[0])))];
    throw new Error(`Invalid or missing configuration: ${names.join(', ')}. See .env.example.`);
  }
  return result.data;
}
