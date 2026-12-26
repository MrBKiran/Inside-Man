import { createHash, randomBytes } from 'node:crypto';

/** 256 random bits. The database keeps only the hash, so a leaked dump cannot be replayed. */
export function newToken(): string {
  return randomBytes(32).toString('base64url');
}

export function sha256(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}
