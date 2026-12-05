# BusinessFinder

Find real businesses ("Dental clinics in Austin, TX"), get up to 100 results with
**name, email, website, phone, address and rating**, page through them and export a CSV.
Nothing is stored: results live in Redis for one hour and then disappear.

Everything is free and self-hosted: no paid APIs, proxies or hosting plans.

```
Browser ──POST /api/search──▶ Next.js (web) ──queue──▶ Redis ◀── Worker(s): Playwright → Google Maps
   ▲                              │                                         └─ fetch → company websites (emails)
   └──── live updates (SSE) ◀─────┘
```

- **web**: the search page plus a small API. It puts searches on a queue and streams progress to the browser.
- **worker**: opens Google Maps in a headless Chromium browser, collects the places, then visits each
  company's website (homepage + contact/about pages) to find email addresses.
- **redis**: the job queue and a 1-hour home for results. The same search within the hour returns instantly.

## Run it (Docker, recommended)

You need Docker Desktop (Windows/macOS) or Docker Engine (Linux).

```bash
cd leadfinder
docker compose up --build -d
```

Open http://localhost:3000. To stop it: `docker compose down`.

## Run it for development

```bash
cd leadfinder
npm install
npx playwright install chromium
cp .env.example .env.local                                # REDIS_URL=redis://localhost:6379
docker run -d --name leadfinder-redis -p 6379:6379 redis:7-alpine
npm run dev                                               # terminal 1 → http://localhost:3000
npm run worker                                            # terminal 2 (add HEADLESS=false to watch the browser)
```

Tests: `npm test`. To include the live Google Maps test: `LIVE=1 npm test` (bash) or
`$env:LIVE=1; npm test` (PowerShell).

## Deploy for free (Oracle Cloud Always Free)

Oracle's Always Free tier includes an ARM VM (up to 4 cores and 24 GB RAM) at no cost.

1. Create an **Ampere A1** instance running Ubuntu 24.04. Open ports 80 and 443 in the VCN security list.
2. SSH in and install Docker: `curl -fsSL https://get.docker.com | sh`.
3. Copy the `leadfinder/` folder over (git clone or `scp`), then run `docker compose up --build -d`.
4. Put [Caddy](https://caddyserver.com) in front (free, and it handles HTTPS automatically):
   `caddy reverse-proxy --from yourdomain.com --to localhost:3000`.
   This step is required: the app only listens on `127.0.0.1`, and the per-visitor rate limit trusts
   the visitor IP that the proxy adds.

Vercel and similar serverless hosts **won't work**: the worker needs a real browser running for minutes.

## Scaling

| Setting | Where | Default |
|---|---|---|
| Searches one worker runs at once | `WORKER_CONCURRENCY` in `docker-compose.yml` | 2 |
| Number of workers | `docker compose up -d --scale worker=3` | 1 |
| New searches per visitor | `RATE_LIMIT` / `RATE_WINDOW_SECONDS` in `lib/jobs.ts` | 5 per 10 min |

Extra searches wait in the queue, and the page shows the visitor their position. Each worker needs roughly
1 GB of RAM at concurrency 2.

## Good to know

- **Google may rate-limit.** If Maps shows a CAPTCHA, the worker stops, keeps the results it already has,
  tells the user to try again in a few minutes, and pauses new searches for 10 minutes. Heavy use from one
  server IP makes this more likely. Scraping Google is against its terms of service, so use this responsibly.
- **Not every business publishes an email.** In testing, about 6 in 10 clinics had one on their website.
  Rows without one still show the phone and website.
- A search's link (`?job=…`) can be refreshed or shared for one hour.
