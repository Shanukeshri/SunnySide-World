import puppeteer from 'puppeteer-core';
import { mkdir } from 'node:fs/promises';

const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const OUTPUT_DIR = 'test-results/v2-exploration';

function wait(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function run() {
  await mkdir(OUTPUT_DIR, { recursive: true });
  console.log('🌍 Exploring generated world (far & zoomed-in)...');

  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--window-size=1440,900'],
  });

  try {
    const page = (await browser.pages())[0];
    await page.setViewport({ width: 1440, height: 900 });

    await page.goto('http://localhost:3000/', { waitUntil: 'domcontentloaded' });
    await wait(2500);

    // 1. Default view at spawn
    await page.screenshot({ path: `${OUTPUT_DIR}/01_spawn_default.png` });
    console.log('📸 01_spawn_default.png');

    // 2. Zoomed out (far view) at spawn
    await page.mouse.move(720, 450);
    for (let i = 0; i < 6; i++) {
      await page.mouse.wheel({ deltaY: 120 });
      await wait(100);
    }
    await wait(800);
    await page.screenshot({ path: `${OUTPUT_DIR}/02_far_spawn.png` });
    console.log('📸 02_far_spawn.png');

    // 3. Pan South-East while zoomed out
    await page.keyboard.down('KeyS');
    await page.keyboard.down('KeyD');
    await wait(2000);
    await page.keyboard.up('KeyS');
    await page.keyboard.up('KeyD');
    await wait(800);
    await page.screenshot({ path: `${OUTPUT_DIR}/03_far_southeast.png` });
    console.log('📸 03_far_southeast.png');

    // 4. Pan North-West while zoomed out
    await page.keyboard.down('KeyW');
    await page.keyboard.down('KeyA');
    await wait(3500);
    await page.keyboard.up('KeyW');
    await page.keyboard.up('KeyA');
    await wait(800);
    await page.screenshot({ path: `${OUTPUT_DIR}/04_far_northwest.png` });
    console.log('📸 04_far_northwest.png');

    // 5. Zoomed in (close-up) on North-West region
    for (let i = 0; i < 10; i++) {
      await page.mouse.wheel({ deltaY: -120 });
      await wait(100);
    }
    await wait(800);
    await page.screenshot({ path: `${OUTPUT_DIR}/05_zoomed_in_northwest.png` });
    console.log('📸 05_zoomed_in_northwest.png');

    // 6. Pan East while zoomed in to inspect transitions, cliffs, water
    await page.keyboard.down('KeyD');
    await wait(1800);
    await page.keyboard.up('KeyD');
    await wait(800);
    await page.screenshot({ path: `${OUTPUT_DIR}/06_zoomed_in_east.png` });
    console.log('📸 06_zoomed_in_east.png');

    // 7. Pan South while zoomed in
    await page.keyboard.down('KeyS');
    await wait(1800);
    await page.keyboard.up('KeyS');
    await wait(800);
    await page.screenshot({ path: `${OUTPUT_DIR}/07_zoomed_in_south.png` });
    console.log('📸 07_zoomed_in_south.png');

    console.log('✅ Exploration capture complete.');
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
