import puppeteer from 'puppeteer-core';
import { mkdir } from 'node:fs/promises';

const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const OUTPUT_DIR = 'test-results/block-rings';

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

    await page.evaluate(() => {
      const { world, cam } = window.__v2;
      world.regenerate(world.seed, true, false);
      world.ensureChunksAround(18, 12, 3);

      const placeRing = (cx, cy, blockType, raiseHeight) => {
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const tx = cx + dx;
            const ty = cy + dy;
            const cell = world.getTerrainCell(tx, ty);
            if (!cell) continue;
            if (raiseHeight) {
              const tz = cell.height;
              world.placeBlock(blockType, tx, ty, tz, 'player');
              cell.height = tz + 1;
            } else {
              // Remove grass top block and place fence flush on the ground tier
              const tz = cell.height - 1;
              world.removeTopBlock(tx, ty, 'player');
              world.placeBlock(blockType, tx, ty, tz, 'player');
            }
          }
        }
      };

      // 1. 3x3 Fence border (flush on grass)
      placeRing(12, 11, 'fence', false);
      // 2. 3x3 Wood Wall border (raised)
      placeRing(17, 11, 'wood_wall', true);
      // 3. 3x3 Stone Wall border (raised)
      placeRing(22, 11, 'stone_wall', true);

      cam.x = 17 * 32;
      cam.y = 11 * 32;
      cam.zoom = 1.4;
    });

    await wait(800);
    await page.screenshot({ path: `${OUTPUT_DIR}/connected_fence_wall_3x3.png` });
    console.log('📸 Captured connected_fence_wall_3x3.png');
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
