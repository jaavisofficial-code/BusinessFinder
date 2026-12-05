import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { SUPABASE_PUBLIC_KEY, SUPABASE_URL, authConfigured } from '@/lib/supabase/config';

/** Keeps the Supabase session fresh: refreshes an expiring token and writes the new cookies. */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  if (!authConfigured) return response;

  const supabase = createServerClient(SUPABASE_URL, SUPABASE_PUBLIC_KEY, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list, headers) => {
        for (const { name, value } of list) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of list) response.cookies.set(name, value, options);
        for (const [key, value] of Object.entries(headers ?? {})) response.headers.set(key, value);
      },
    },
  });
  // Don't put code between client creation and this call: it is what triggers the refresh.
  await supabase.auth.getClaims();
  return response;
}

export const config = {
  // Skip static files and the auth callbacks (they set their own cookies).
  matcher: ['/((?!_next/static|_next/image|auth/|favicon.ico|icon.png|apple-icon.png|logo|.*\\.(?:png|jpg|jpeg|svg|webp|ico)$).*)'],
};
