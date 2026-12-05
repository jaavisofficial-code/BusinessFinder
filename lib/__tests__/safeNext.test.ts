import { describe, expect, it } from 'vitest';
import { projectUrl, safeNext } from '@/lib/supabase/config';

describe('safeNext', () => {
  it('keeps paths on this site', () => {
    expect(safeNext('/?q=dentists&n=25')).toBe('/?q=dentists&n=25');
    expect(safeNext('/?auth=reset')).toBe('/?auth=reset');
  });
  it('rejects anything that could leave the site', () => {
    for (const bad of ['https://evil.example', '//evil.example', '/\\evil.example', '/\t/evil.example', '/\\/evil.example','javascript:alert(1)', '', null, undefined]) {
      expect(safeNext(bad)).toBe('/');
    }
  });
});

describe('projectUrl', () => {
  it('keeps only the project address', () => {
    expect(projectUrl('https://abc.supabase.co/rest/v1/')).toBe('https://abc.supabase.co');
    expect(projectUrl(' https://abc.supabase.co/ ')).toBe('https://abc.supabase.co');
    expect(projectUrl('https://abc.supabase.co')).toBe('https://abc.supabase.co');
    expect(projectUrl('')).toBe('');
    expect(projectUrl(undefined)).toBe('');
    expect(projectUrl('not a url')).toBe('');
  });
});
