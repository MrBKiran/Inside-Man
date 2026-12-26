import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const source = fileURLToPath(new URL('../src/', import.meta.url));
const files = readdirSync(source, { recursive: true, encoding: 'utf8' }).filter((file) => /\.tsx?$/.test(file));

describe('browser bundle boundary', () => {
  it('finds the source files', () => {
    expect(files.length).toBeGreaterThan(20);
  });

  // The engine holds the answers and the secret assignments.
  it.each(files)('%s imports nothing from the engine or server', (file) => {
    const code = readFileSync(source + file, 'utf8');
    expect(code).not.toMatch(/@inside-man\/(engine|server)|packages\/engine|apps\/server/);
  });
});
