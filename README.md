# BusinessFinder

Find real businesses ("Dental clinics in Austin, TX") and get up to 100 results with
**name, email, website, phone, address and rating**. You can page through them, filter them and export a CSV.

- **Anyone can search.** Signed-out visitors see a blurred preview of 10 results. The real names, emails
  and phones are replaced on the server, so the blur can't be bypassed from the browser.
- **Free accounts get 100 results a day.** Sign up with email and password (with email confirmation) or with Google.
  The allowance resets at midnight in each user's own timezone.
- **Nothing is stored except accounts and daily counts.** Results stream to the browser and disappear when the tab closes.

```
Browser ──POST /api/search──▶ one Vercel function (up to 300 s)
   ▲                              ├─ Supabase: who is this? reserve today's results
   │                              ├─ headless Chromium → Google Maps (places + details)
   └── live results (NDJSON) ◀────┘─ fetch → each company website (emails)
```

## 1. Set up Supabase (free plan is fine)

1. Create a project at [supabase.com](https://supabase.com).
2. **Database:** open **SQL Editor → New query**, paste all of [`supabase/schema.sql`](supabase/schema.sql), and click **Run**.
   This creates the `profiles` and `daily_usage` tables and the allowance functions. It is safe to run again.
3. **URLs:** under **Authentication → URL Configuration**:
   - **Site URL**: your live address, e.g. `https://businessfinder.vercel.app`
   - **Redirect URLs**: add `https://businessfinder.vercel.app/**` and `http://localhost:3000/**`
     (and your custom domain, if you add one later)
4. **Email sign-up:** under **Authentication → Sign In / Providers → Email**, keep **Confirm email** on.
5. **Google sign-in:**
   1. In [Google Cloud Console](https://console.cloud.google.com/apis/credentials), create an
      **OAuth client ID** of type **Web application**.
   2. Under **Authorized redirect URIs**, add the callback URL shown in Supabase under
      **Authentication → Sign In / Providers → Google**. It looks like `https://<project-ref>.supabase.co/auth/v1/callback`.
   3. Paste the Client ID and Client secret into that Supabase Google page and enable it.
6. **Email links that work on any device (recommended):** Supabase's default links only work in the same
   browser the person signed up in. Under **Authentication → Emails**, change two templates:
   - **Confirm signup**: set the link to `{{ .RedirectTo }}&token_hash={{ .TokenHash }}&type=email`
   - **Reset password**: set the link to `{{ .RedirectTo }}&token_hash={{ .TokenHash }}&type=recovery`

   For example: `<a href="{{ .RedirectTo }}&token_hash={{ .TokenHash }}&type=email">Confirm your email</a>`.
   This relies on the redirect URLs from step 3.
7. **If sign-up fails with a 500 error:** open **Logs → Auth** in Supabase to see the reason.
   "Error sending confirmation email" means the SMTP settings are wrong: check the host, port (587), username and
   password, and that the sender address or domain is verified with your email provider.
8. **Sending email:** Supabase's built-in sender only allows a few emails per hour and is meant for testing.
   For real users, connect your own SMTP under **Authentication → Emails → SMTP Settings**. Brevo and Resend both have free tiers.

## 2. Deploy to Vercel

1. Push the `leadfinder/` folder to a GitHub repository.
2. In Vercel, choose **Add New → Project** and import the repository.
   If `leadfinder/` is a subfolder of the repo, set **Root Directory** to `leadfinder`.
3. Add the environment variables below, then deploy.

| Variable | Where to find it |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | The **Project URL**, e.g. `https://abcd.supabase.co`, from the **Connect** button or Project Settings → Data API. Not the `…/rest/v1/` address. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | The publishable key (`sb_publishable_…`). The legacy `anon` key also works, under the name `NEXT_PUBLIC_SUPABASE_ANON_KEY`. |
| `SUPABASE_SECRET_KEY` | The secret key (`sb_secret_…`). The legacy `service_role` key also works, under the name `SUPABASE_SERVICE_ROLE_KEY`. **Server only, never share it.** |

The search function is configured for 300 seconds (`maxDuration` in `app/api/search/route.ts`). That is the
Hobby maximum, and Fluid compute must be on (it is by default for new projects).

Without the Supabase variables the site still works, but in preview-only mode with no accounts.

## Run it locally

```bash
cd leadfinder
npm install
npx playwright-core install chromium   # local browser; Vercel uses @sparticuz/chromium instead
cp .env.example .env.local             # then fill in the Supabase values
npm run dev                            # http://localhost:3000
```

Set `HEADLESS=false` to watch the browser work.

Tests: `npm test`. These include the database schema, which runs on an in-process Postgres.
To include the live Google Maps test, use `LIVE=1 npm test` (bash) or `$env:LIVE=1; npm test` (PowerShell).

## Optional settings

| Variable | Default | What it does |
|---|---|---|
| `DAILY_RESULT_LIMIT` | `100` | Results a signed-in user may get per day. |
| `SEARCH_BUDGET_MS` | `270000` | A search wraps up with what it has after this long. Keep it about 30 s under `maxDuration`. |
| `SEARCH_CONCURRENCY` | `2` | Searches one function instance runs at once. Extra visitors are retried automatically for a few seconds. |
| `SEARCH_RATE_LIMIT` | `5` | Signed-out previews per visitor (IP) per 10 minutes. Signed-in users may start 20 searches per 10 minutes. |

## How the daily allowance works

- Results are what count, not searches. A 25-result search uses 25 of the 100.
- When a search starts, the server reserves the results it asked for. When the search ends, anything not
  delivered is given back: a stopped search, fewer businesses found, or an error.
- If fewer results are left than asked for, the search is capped at what's left and the page says so.
- "Today" means the calendar day in the user's timezone. The timezone is taken from the browser at sign-up,
  or on the first search for Google sign-ups. It is then fixed, so it can't be switched to get extra resets.
  To change one, edit `profiles.timezone` in Supabase's Table Editor.

## Good to know

- **Timing.** About 20 s for 10 results and 2–3 minutes for 100. If a search would run past the time
  limit, it stops early, keeps everything found and says so. Visitors can also press **Stop** at any time.
- **Google may block Vercel's servers.** If Google Maps shows a CAPTCHA, the search ends with the results it
  already has, and that server instance pauses new searches for 5 minutes. Vercel's IP addresses are shared
  and datacenter-based, so this is more likely there than from a home connection. Scraping Google is against
  its terms of service, so use this responsibly.
- **Rate limits apply per instance.** The per-visitor rate limit and concurrency cap live in memory and are
  best-effort. The daily allowance is exact, because it lives in the database.
- **The Vercel Hobby plan is for personal, non-commercial use.** Commercial use needs Vercel Pro.
- **Logging in keeps the preview.** A signed-out preview also carries its real results, encrypted with a server-only
  key the browser can't read. After logging in (even via Google or the confirmation email, within an hour), the page
  swaps the blurred rows for the real ones without searching again. They count toward the daily allowance.
- **Not every business publishes an email.** In testing, about 6 in 10 had one on their website.
