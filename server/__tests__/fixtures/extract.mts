// Runs under tsx (like the production worker) to prove the in-browser code survives tsx's transform.
import fs from 'node:fs';
import { chromium } from 'playwright-core';
import { extractPlaceData } from '@/server/maps';
const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent(fs.readFileSync(new URL('./place.html', import.meta.url), 'utf8'));
console.log(JSON.stringify(await extractPlaceData(page)));
await browser.close();
