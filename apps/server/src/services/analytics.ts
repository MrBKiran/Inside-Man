/**
 * Anonymous usage counts, sent from the server to PostHog. The browser loads no analytics code, so
 * no address, token, cookie or recording can leave it.
 *
 * Never add names, room or match IDs, allegiances, jobs, evidence, ballots, routes or decks to a
 * property. `test/analytics.test.ts` checks a whole match against this.
 */
import { createHash, createHmac, randomBytes } from 'node:crypto';

export type Screen = 'home' | 'join' | 'rejoin' | 'room';
export type Device = 'phone' | 'tablet' | 'desktop';

export type UsageEvent =
  | { name: 'room_created'; untimed: boolean }
  | { name: 'player_joined'; players: number }
  | { name: 'match_started'; untimed: boolean }
  | { name: 'match_paused'; reason: 'host' | 'disconnect' | 'quorum' }
  | { name: 'match_finished'; ranked: boolean; untimed: boolean }
  | { name: 'rematch_started' }
  | { name: 'seat_recovered' };

export interface Analytics {
  /** Something that happened in a room. Call it only after the change is committed. */
  room(roomId: string, event: UsageEvent): void;
  /** One page load. The address and browser are only used to count visitors, and are not sent. */
  page(screen: Screen, visitor: { address: string; userAgent: string }): void;
  close(): Promise<void>;
}

export interface PostHogOptions {
  /** The project's public ingestion key, which can only add events. */
  readonly key: string;
  readonly host: string;
  readonly onError: (reason: string) => void;
  readonly flushMs?: number;
  readonly send?: typeof fetch;
}

const MAX_QUEUED = 500;
const BATCH = 100;

export function deviceOf(userAgent: string): Device {
  if (/iPad|Tablet/i.test(userAgent)) return 'tablet';
  return /Mobi|iPhone|Android/i.test(userAgent) ? 'phone' : 'desktop';
}

export function postHogAnalytics(options: PostHogOptions): Analytics {
  const { key, host, onError, send = fetch } = options;
  const queue: object[] = [];
  let sending = Promise.resolve();
  // A new salt each day and each start, so a visitor cannot be followed over time.
  let salt = { day: '', value: '' };

  function push(event: string, distinctId: string, properties: object): void {
    if (queue.length >= MAX_QUEUED) queue.shift();
    queue.push({
      event,
      distinct_id: distinctId,
      timestamp: new Date().toISOString(),
      // No person profiles and no location: the address PostHog would see is this server's.
      properties: { ...properties, app: 'inside-man', $process_person_profile: false, $geoip_disable: true },
    });
  }

  async function deliver(): Promise<void> {
    while (queue.length > 0) {
      const batch = queue.splice(0, BATCH);
      try {
        const response = await send(new URL('/batch/', host), {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ api_key: key, batch }),
          signal: AbortSignal.timeout(5000),
        });
        // Counts are not worth retrying: a lost batch is reported and forgotten.
        if (!response.ok) onError(`status ${response.status}`);
      } catch (error) {
        onError((error as Error).message);
      }
    }
  }
  const flush = () => (sending = sending.then(deliver));
  const timer = setInterval(flush, options.flushMs ?? 10_000);
  timer.unref();

  return {
    room(roomId, { name, ...properties }) {
      // Events of one room can be followed together, without sending its ID.
      push(name, `room_${createHash('sha256').update(roomId).digest('hex').slice(0, 24)}`, properties);
    },
    page(screen, { address, userAgent }) {
      const day = new Date().toISOString().slice(0, 10);
      if (salt.day !== day) salt = { day, value: randomBytes(32).toString('hex') };
      const id = createHmac('sha256', salt.value).update(`${address}|${userAgent}`).digest('hex').slice(0, 24);
      push('page_viewed', `visitor_${id}`, { screen, device: deviceOf(userAgent) });
    },
    async close() {
      clearInterval(timer);
      await flush();
    },
  };
}
