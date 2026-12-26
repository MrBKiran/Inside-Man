/** Response headers that limit what a page from this server may load, and who may frame it. */
import { isIP } from 'node:net';

/**
 * The client bundles its own code, styles and fonts, so everything comes from this origin. The one
 * exception is the paper grain in the stylesheet, which is a `data:` image.
 */
export function securityHeaders(allowedOrigins: readonly string[]): Record<string, string> {
  const origins = allowedOrigins.map((origin) => new URL(origin));
  // `'self'` covers WebSockets in current browsers; naming them too covers older ones.
  const sockets = origins.map(({ protocol, host }) => `${protocol === 'https:' ? 'wss' : 'ws'}://${host}`);
  const headers: Record<string, string> = {
    'content-security-policy': [
      "default-src 'self'",
      "img-src 'self' data:",
      `connect-src 'self' ${sockets.join(' ')}`.trim(),
      "object-src 'none'",
      "base-uri 'none'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join('; '),
    'cross-origin-opener-policy': 'same-origin',
    'permissions-policy': 'camera=(), microphone=(), geolocation=()',
    'referrer-policy': 'no-referrer',
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
  };
  // Browsers remember this, so it is sent only for a real HTTPS domain, never for localhost or an address.
  const isDomain = ({ protocol, hostname }: URL) =>
    protocol === 'https:' && hostname !== 'localhost' && isIP(hostname.replace(/^\[|\]$/g, '')) === 0;
  if (origins.length > 0 && origins.every(isDomain)) {
    headers['strict-transport-security'] = 'max-age=31536000';
  }
  return headers;
}
