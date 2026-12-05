import type { EmailOtpType } from '@supabase/supabase-js';
import { NextResponse, type NextRequest } from 'next/server';
import { safeNext } from '@/lib/supabase/config';
import { createSupabaseServer } from '@/lib/supabase/server';

/**
 * Where people land after Google sign-in, the sign-up confirmation email, or a password-reset email.
 *  - ?code=…                 Google, and Supabase's default email templates (same browser only)
 *  - ?token_hash=…&type=…    the email templates in the README (work in any browser or mail app)
 * Then it signs them in and goes to ?next= (a path on this site).
 */
export async function GET(req: NextRequest) {
  const url = req.nextUrl;
  const p = url.searchParams;
  const type = p.get('type') as EmailOtpType | null;
  const next = safeNext(p.get('next'), type === 'recovery' ? '/?auth=reset' : '/');
  const supabase = await createSupabaseServer();

  let ok = false;
  if (supabase && p.get('code')) {
    const { error } = await supabase.auth.exchangeCodeForSession(p.get('code')!);
    if (error) console.error('[auth/callback] code:', error.message);
    ok = !error;
  } else if (supabase && p.get('token_hash') && type) {
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: p.get('token_hash')! });
    if (error) console.error('[auth/callback] token:', error.message);
    ok = !error;
  }

  if (ok) {
    const to = new URL(next, url.origin);
    if (p.get('welcome') === '1') to.searchParams.set('welcome', '1');
    return NextResponse.redirect(to);
  }
  // Back to where they were (e.g. their search), with the login popup open and an explanation.
  const failed = new URL(next.includes('auth=reset') ? '/' : next, url.origin);
  failed.searchParams.set('auth', 'login');
  failed.searchParams.set('error', p.get('error_description') ? 'provider' : 'link');
  return NextResponse.redirect(failed);
}
