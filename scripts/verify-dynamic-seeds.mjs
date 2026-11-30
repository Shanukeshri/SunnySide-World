import puppeteer from 'puppeteer-core';
import { mkdir } from 'node:fs/promises';

const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const OUTPUT_DIR = 'test-results/dynamic-seeds';

function wait(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function run() {
  await mkdir(OUTPUT_DIR, { recursive: true });
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--window-size=1440,900'],
  });

  try {
    const page = (await browser.pages())[0];
    await page.setViewport({ width: 1440, height: 900 });
    await page.goto('http://localhost:3000/', { waitUntil: 'domcontentloaded' });
    await wait(1500);

    // Capture Seed 1 (default spawn)
    await page.evaluate(() => {
      const { world, cam } = window.__v2;
      world.regenerate('dynamic-seed-alpha', false, false);
      cam.x = 18 * 32;
      cam.y = 12 * 32;
      cam.zoom = 0.72;
    });
    await wait(800);
    await page.screenshot({ path: `${OUTPUT_DIR}/01_seed_alpha.png` });
    console.log('📸 01_seed_alpha.png');

    // Capture Seed 2 (same spawn coords, different seed)
    await page.evaluate(() => {
      const { world, cam } = window.__v2;
      world.regenerate('dynamic-seed-beta', false, false);
      cam.x = 18 * 32;
      cam.y = 12 * 32;
      cam.zoom = 0.72;
    });
    await wait(800);
    await page.screenshot({ path: `${OUTPUT_DIR}/02_seed_beta.png` });
    console.log('📸 02_seed_beta.png');
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
