import puppeteer from 'puppeteer-core';
import { mkdir } from 'node:fs/promises';

const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const OUTPUT_DIR = 'test-results/block-rings';

function wait(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

const LEGACY_BLOCKS = [
  'block_grass',
  'block_dirt',
  'block_farmland',
  'block_sand',
  'block_stone',
  'block_stone_slab',
  'block_path',
  'block_wood',
  'block_log',
  'block_brick',
  'block_plaster',
  'block_glass',
  'block_iron',
  'block_gold',
  'block_mossy_stone',
  'block_sandstone',
  'block_test',
];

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

    // Click Single Player if present
    await page.evaluate(() => {
      const btn = Array.from(document.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Single Player')
      );
      if (btn) btn.click();
    });
    await wait(2000);

    const placed = await page.evaluate((blocks) => {
      const se = window.survivalEngine;
      if (!se || !se.player) return { error: 'no survivalEngine.player' };

      const baseX = Math.round(se.player.x) - 10;
      const baseY = Math.round(se.player.y) - 8;
      const cols = 6;
      const spacing = 4; // 3x3 ring + 1 tile gap

      blocks.forEach((mat, idx) => {
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const cx = baseX + col * spacing;
        const cy = baseY + row * spacing;

        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue; // missing middle piece
            const tx = cx + dx;
            const ty = cy + dy;
            const top = se.getTopBlock(tx, ty);
            const tz = top ? top.z + 1 : 0;
            se.place3DBlock(mat, tx, ty, tz, true);
          }
        }
      });

      return { count: blocks.length, baseX, baseY };
    }, LEGACY_BLOCKS);

    console.log('Legacy blocks placed:', placed);
    await wait(1000);
    await page.screenshot({ path: `${OUTPUT_DIR}/legacy_blocks_3x3.png` });
    console.log('📸 Captured legacy_blocks_3x3.png');
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
