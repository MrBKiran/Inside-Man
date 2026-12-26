/** The caller's address, for rate limits. */
import type { IncomingHttpHeaders } from 'node:http';
import { isIP } from 'node:net';

/**
 * Behind a chain of proxies, X-Forwarded-For ends in proxy addresses that everyone shares. Some
 * hosts put the caller's own address in a header of its own, which `header` names. Set it only when
 * every request passes through the proxy that writes it, or callers can choose their own address.
 */
export function clientAddress(headers: IncomingHttpHeaders, header: string | undefined, fallback: string): string {
  const value = header === undefined ? undefined : headers[header];
  return typeof value === 'string' && isIP(value) !== 0 ? value : fallback;
}
