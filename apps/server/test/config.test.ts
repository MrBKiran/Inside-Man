import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';

const DATABASE_URL = 'postgres://user:secret-password@localhost:5433/inside_man';

describe('configuration', () => {
  it('applies safe local defaults', () => {
    expect(loadConfig({ DATABASE_URL })).toMatchObject({
      HOST: '127.0.0.1',
      PORT: 3000,
      ALLOWED_ORIGINS: ['http://localhost:5173'],
      TRUST_PROXY: false,
    });
  });

  it('reads a list of origins', () => {
    const config = loadConfig({ DATABASE_URL, ALLOWED_ORIGINS: 'https://a.example, https://b.example' });
    expect(config.ALLOWED_ORIGINS).toEqual(['https://a.example', 'https://b.example']);
  });

  it('names a bad variable without printing any value', () => {
    expect(() => loadConfig({})).toThrow('DATABASE_URL');
    expect(() => loadConfig({ DATABASE_URL, PORT: 'secret-password' })).toThrow(/^(?!.*secret).*PORT/);
  });
});
