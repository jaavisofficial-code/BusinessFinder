// One shared Chromium per server instance. On Vercel (Linux, no browser installed) we use
// @sparticuz/chromium, a Chromium build made for serverless; locally, Playwright's own Chromium
// (install once with: npx playwright-core install chromium).
import { chromium, type Browser } from 'playwright-core';

const onServerless = !!(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
const g = globalThis as unknown as { __bfBrowser?: Promise<Browser> | null };

async function launch(): Promise<Browser> {
  if (onServerless) {
    const { default: serverless } = await import('@sparticuz/chromium');
    serverless.setGraphicsMode = false; // no GPU on serverless; skips unpacking swiftshader
    return chromium.launch({
      executablePath: await serverless.executablePath(),
      args: [...serverless.args, '--disable-blink-features=AutomationControlled'],
      headless: true,
    });
  }
  return chromium.launch({
    headless: process.env.HEADLESS !== 'false',
    args: ['--disable-blink-features=AutomationControlled', '--disable-dev-shm-usage'],
  });
}

/** The instance's browser, launched on first use and relaunched if it crashed. */
export function getBrowser(): Promise<Browser> {
  if (!g.__bfBrowser) {
    const p = launch().then((b) => {
      b.on('disconnected', () => { if (g.__bfBrowser === p) g.__bfBrowser = null; });
      return b;
    });
    p.catch(() => { if (g.__bfBrowser === p) g.__bfBrowser = null; });
    g.__bfBrowser = p;
  }
  return g.__bfBrowser;
}
