import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { expect, it } from 'vitest';

it('extracts place details from the panel when run under tsx', () => {
  const script = path.join(import.meta.dirname, 'fixtures', 'extract.mts');
  const out = execFileSync(process.execPath, [path.resolve('node_modules/tsx/dist/cli.mjs'), script], { encoding: 'utf8' });
  expect(JSON.parse(out.trim().split('\n').pop()!)).toEqual({
    name: 'Sunrise Family Clinic', category: 'Medical clinic', address: '1 Main St, Houston, TX 77002',
    phone: '+17135550100', website: 'https://sunriseclinic.example.org/', rating: '4.7', reviews: '1,234',
  });
}, 60_000);
