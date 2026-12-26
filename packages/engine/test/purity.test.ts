import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const source = fileURLToPath(new URL('../src/', import.meta.url));
const files = readdirSync(source, { recursive: true, encoding: 'utf8' }).filter((file) =>
  file.endsWith('.ts'),
);

describe('engine independence', () => {
  it('finds the source files', () => {
    expect(files.length).toBeGreaterThan(8);
  });

  it.each(files)('%s imports only engine files and uses no ambient time or randomness', (file) => {
    const code = readFileSync(source + file, 'utf8');
    const imports = [...code.matchAll(/(?:\bfrom\s+|\bimport\s*\(?\s*)'([^']+)'/g)].map((m) => m[1]!);
    expect(imports.filter((path) => !path.startsWith('.'))).toEqual([]);
    expect(code).not.toMatch(/Math\.random|Date\.now|new Date\b|setTimeout|setInterval/);
  });
});
