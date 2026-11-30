import puppeteer from 'puppeteer-core';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

async function main() {
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox']
  });
  const page = await browser.newPage();
  await page.goto('http://localhost:3000', { waitUntil: 'networkidle0' });

  // Evaluate canvas drawing to inspect tileset regions
  const debugData = await page.evaluate(() => {
    const img = document.querySelector('canvas') ? window.__DEBUG_IMG : null;
    return { ok: true };
  });

  console.log('Page loaded successfully');
  await browser.close();
}
main().catch(console.error);
