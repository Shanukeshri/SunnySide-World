import puppeteer from 'puppeteer-core';
import { mkdir } from 'node:fs/promises';

const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const OUTPUT_DIR = 'test-results/v2-verification';

function wait(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function run() {
  await mkdir(OUTPUT_DIR, { recursive: true });
  console.log('🚀 Verifying Minecraft-like Voxel World Generation in Browser...');

  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--window-size=1440,900'],
  });

  const errors = [];
  try {
    const page = (await browser.pages())[0];
    await page.setViewport({ width: 1440, height: 900 });

    page.on('console', (msg) => {
      if (msg.type() === 'error' && !msg.text().includes('favicon.ico')) {
        console.error('Browser console error:', msg.text());
        errors.push(msg.text());
      }
    });
    page.on('pageerror', (err) => {
      console.error('Browser page error:', err);
      errors.push(err.message);
    });

    console.log('[1/6] Loading http://localhost:3000/ ...');
    await page.goto('http://localhost:3000/', { waitUntil: 'networkidle0' });
    await wait(1500);

    // 1. Normal View (Clean textured voxel world, no debug grid)
    await page.screenshot({ path: `${OUTPUT_DIR}/01_normal_view.png` });
    console.log('📸 Captured 01_normal_view.png');

    // 2. Debug: Heightmap view
    await page.keyboard.press('h');
    await wait(500);
    await page.screenshot({ path: `${OUTPUT_DIR}/02_debug_heightmap.png` });
    console.log('📸 Captured 02_debug_heightmap.png');
    await page.keyboard.press('h'); // toggle off

    // 3. Debug: Biome view
    await page.keyboard.press('b');
    await wait(500);
    await page.screenshot({ path: `${OUTPUT_DIR}/03_debug_biomes.png` });
    console.log('📸 Captured 03_debug_biomes.png');
    await page.keyboard.press('b'); // toggle off

    // 4. Debug: Caves & Underground cutaway view
    await page.keyboard.press('u');
    await wait(500);
    await page.screenshot({ path: `${OUTPUT_DIR}/04_debug_caves_underground.png` });
    console.log('📸 Captured 04_debug_caves_underground.png');
    await page.keyboard.press('u'); // toggle off

    // 5. Debug: Hydrology flow overlay
    await page.keyboard.press('w');
    await wait(500);
    await page.screenshot({ path: `${OUTPUT_DIR}/05_debug_hydrology_flow.png` });
    console.log('📸 Captured 05_debug_hydrology_flow.png');
    await page.keyboard.press('w'); // toggle off

    // 6. Smooth Pan to explore connected mountain ranges & valleys
    console.log('[2/6] Panning camera to mountain ranges...');
    await page.keyboard.down('KeyS');
    await page.keyboard.down('KeyD');
    await wait(2200);
    await page.keyboard.up('KeyS');
    await page.keyboard.up('KeyD');
    await wait(800);

    await page.screenshot({ path: `${OUTPUT_DIR}/06_panned_mountains_valleys.png` });
    console.log('📸 Captured 06_panned_mountains_valleys.png');

    // 7. Heights Test Mode (Stage 1 Test Map)
    console.log('[3/6] Activating Heights Test Mode (Stage 1 Elevation Test Map)...');
    await page.keyboard.press('t'); // toggle heights test mode
    await wait(800);
    await page.screenshot({ path: `${OUTPUT_DIR}/07_heights_test_1_2_4_6.png` });
    console.log('📸 Captured 07_heights_test_1_2_4_6.png');

    // 8. Heights Test Mode with Heightmap Debug Overlay
    await page.keyboard.press('h'); // toggle heightmap
    await wait(500);
    await page.screenshot({ path: `${OUTPUT_DIR}/08_heights_test_debug_heightmap.png` });
    console.log('📸 Captured 08_heights_test_debug_heightmap.png');
    await page.keyboard.press('h'); // toggle off

    // 9. Heights Test Mode with Collision & Traversal Overlay
    await page.keyboard.press('f'); // toggle collision
    await wait(500);
    await page.screenshot({ path: `${OUTPUT_DIR}/09_heights_test_debug_collision.png` });
    console.log('📸 Captured 09_heights_test_debug_collision.png');
    await page.keyboard.press('f'); // toggle off

    // 10. Hover over cliff edge at (20, 8) to inspect diagnostic panel
    console.log('[4/6] Hovering over Cliff edge Z=8 dropping to Z=2...');
    await page.mouse.move(864, 274);
    await wait(500);
    await page.screenshot({ path: `${OUTPUT_DIR}/10_heights_test_cliff_hover.png` });
    console.log('📸 Captured 10_heights_test_cliff_hover.png');

    // 11. Hover over Stepped Terrace ladder at (6, 7) to verify ladder traversal readout
    console.log('[5/6] Hovering over Stepped Terrace ladder...');
    await page.mouse.move(416, 290);
    await wait(500);
    await page.screenshot({ path: `${OUTPUT_DIR}/11_heights_test_ladder_hover.png` });
    console.log('📸 Captured 11_heights_test_ladder_hover.png');

    await page.keyboard.press('t'); // toggle back to full world

    console.log('✅ Browser verification complete. Total errors:', errors.length);
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error('Fatal verification error:', err);
  process.exit(1);
});
