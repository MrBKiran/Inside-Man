/**
 * Serves the built web client. The files are read once at start-up and looked up by exact name, so a
 * request can never reach anything else on disk.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { extname, join, relative, sep } from 'node:path';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Screen } from '../services/analytics.js';

const TYPES: Readonly<Record<string, string>> = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

/** Addresses that belong to the server and never fall back to the client page. */
const SERVER_PATHS = /^\/(v1|socket\.io|health|ping|assets)(\/|$)/;

/** Programs that fetch pages but are not visitors. */
const BOTS = /bot|crawl|spider|monitor|preview|curl|wget|python|http-?client/i;

/** The screen a person is opening, or nothing for anything else. The path itself is never kept. */
function screenOpened(request: FastifyRequest, path: string): Screen | undefined {
  const { accept = '', 'user-agent': agent = '' } = request.headers;
  if (request.method !== 'GET' || !accept.includes('text/html') || BOTS.test(agent)) return undefined;
  if (path === '/') return 'home';
  return /^\/(join|rejoin|room)\/[^/]+$/.exec(path)?.[1] as Screen | undefined;
}

function readFiles(directory: string): Map<string, Buffer> {
  const files = new Map<string, Buffer>();
  for (const entry of readdirSync(directory, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const path = join(entry.parentPath, entry.name);
    files.set(`/${relative(directory, path).split(sep).join('/')}`, readFileSync(path));
  }
  return files;
}

export function registerClient(
  app: FastifyInstance,
  directory: string,
  onPage?: (screen: Screen, request: FastifyRequest) => void,
): void {
  const files = readFiles(directory);
  const page = files.get('/index.html');
  if (!page) throw new Error('WEB_DIR has no index.html. Build the client first: npm run build');

  app.get('/*', { config: { rateLimit: false } }, (request, reply) => {
    const path = request.url.split('?', 1)[0]!;
    const file = path === '/' ? undefined : files.get(path);
    if (file) {
      // Vite puts a content hash in every name under /assets, so those never change.
      const cache = path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache';
      return reply
        .header('cache-control', cache)
        .type(TYPES[extname(path)] ?? 'application/octet-stream')
        .send(file);
    }
    // Every other address is a screen of the single-page client, such as /room/{id}.
    if (SERVER_PATHS.test(path)) return reply.callNotFound();
    const screen = onPage && screenOpened(request, path);
    if (screen) onPage(screen, request);
    return reply.header('cache-control', 'no-cache').type(TYPES['.html']!).send(page);
  });
}
