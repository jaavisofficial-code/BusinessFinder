import { describe, expect, it } from 'vitest';
import { safeNext } from '@/lib/supabase/config';

describe('safeNext', () => {
  it('keeps paths on this site', () => {
    expect(safeNext('/?q=dentists&n=25')).toBe('/?q=dentists&n=25');
    expect(safeNext('/reset-password')).toBe('/reset-password');
  });
  it('rejects anything that could leave the site', () => {
    for (const bad of ['https://evil.example', '//evil.example', '/\\evil.example', '/\t/evil.example', '/\\/evil.example','javascript:alert(1)', '', null, undefined]) {
      expect(safeNext(bad)).toBe('/');
    }
  });
});
