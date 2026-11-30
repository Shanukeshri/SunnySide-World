import puppeteer from 'puppeteer-core';
import { mkdir } from 'node:fs/promises';

const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const OUTPUT_DIR = 'test-results/houses-demo';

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

    const results = await page.evaluate(() => {
      const { world, cam, generateProceduralHouse } = window.__v2;
      world.regenerate(world.seed, true, false);
      world.ensureChunksAround(20, 14, 4);

      const setHeight = (x, y, h) => {
        const c = world.getTerrainCell(x, y);
        if (c) c.height = h;
      };

      const h1 = generateProceduralHouse(world.blockMap, 4, 3, 2, 101, {
        shape: 'L_shape',
        paletteIndex: 0,
        targetRooms: 3,
        setHeight,
      });
      const h2 = generateProceduralHouse(world.blockMap, 23, 3, 2, 202, {
        shape: 'T_shape',
        paletteIndex: 1,
        targetRooms: 3,
        setHeight,
      });
      const h3 = generateProceduralHouse(world.blockMap, 4, 17, 2, 303, {
        shape: 'stepped',
        paletteIndex: 2,
        targetRooms: 3,
        setHeight,
      });
      const h4 = generateProceduralHouse(world.blockMap, 23, 17, 2, 404, {
        shape: 'rectangle',
        paletteIndex: 3,
        targetRooms: 4,
        setHeight,
      });

      cam.x = 20 * 32;
      cam.y = 14 * 32;
      cam.zoom = 0.82;

      return [h1, h2, h3, h4];
    });

    console.log('Generated demo houses:', JSON.stringify(results));
    await wait(800);
    await page.screenshot({ path: `${OUTPUT_DIR}/procedural_houses_demo.png` });
    console.log('📸 Captured procedural_houses_demo.png');
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
