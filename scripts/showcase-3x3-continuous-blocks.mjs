import puppeteer from 'puppeteer-core';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const ARTIFACT_DIR = '/Users/shanukeshri983/.gemini/antigravity/brain/76369d80-252b-4756-a824-008c51ab7832';
const SCREENSHOT_PATH = path.join(ARTIFACT_DIR, 'proof_3x3_continuous_hollow_blocks_showcase.png');

function wait(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function run() {
  await mkdir(ARTIFACT_DIR, { recursive: true });

  console.log('🧱 Starting Showcase for 3x3 Continuous Hollow Squares in Flat World...\n');

  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--window-size=1920,1080'],
  });

  try {
    const page = (await browser.pages())[0];
    await page.setViewport({ width: 1920, height: 1080 });

    page.on('console', (msg) => {
      const txt = msg.text();
      if (txt.includes('error') || txt.includes('Error')) {
        console.log('   [Browser Console Error]:', txt);
      }
    });

    console.log('--- Step 1: Navigating to Flat World ---');
    await page.goto('http://localhost:3000/?flat=true', { waitUntil: 'load', timeout: 15000 });
    await wait(1500);

    // Click singleplayer
    await page.waitForSelector('#btn-menu-singleplayer');
    await page.click('#btn-menu-singleplayer');
    await page.waitForFunction(() => !!window.survivalEngine && !!window.survivalRenderer, { timeout: 10000 });
    await wait(1200);

    console.log('--- Step 2: Placing 19 3x3 Continuous Hollow Squares (2 Blocks Apart) ---');
    const setupResult = await page.evaluate(() => {
      const engine = window.survivalEngine;
      const renderer = window.survivalRenderer;
      if (!engine || !renderer) return { success: false, error: 'Engine or Renderer not ready' };

      // Ensure flat world flag
      engine.isFlatWorld = true;
      engine.worldManager.isFlatWorld = true;

      // Clear all wandering animals and pre-existing structures
      engine.animals = [];
      engine.placedStructures = [];
      engine.placedBlocks = [];
      engine.blockMap.clear();

      // Clean flat wilderness chunks
      engine.worldManager.chunks.clear();
      engine.worldManager.villages = [];
      engine.worldManager.villagePlannedSites = [];

      // All 19 placeable 3D block materials
      const allMaterials = [
        'block_grass',
        'block_dirt',
        'block_farmland',
        'block_sand',
        'block_sandstone',
        'block_stone',
        'block_stone_slab',
        'block_path',
        'block_mossy_stone',
        'block_wood',
        'block_log',
        'block_brick',
        'block_plaster',
        'block_roof_terracotta',
        'block_roof_slate',
        'block_roof_wood',
        'block_glass',
        'block_iron',
        'block_gold',
      ];

      // Hollow 3x3 square perimeter offsets (missing center block at dx: 1, dy: 1)
      const HOLLOW_3X3_OFFSETS = [
        { dx: 0, dy: 0 },
        { dx: 1, dy: 0 },
        { dx: 2, dy: 0 },
        { dx: 0, dy: 1 },
        // { dx: 1, dy: 1 } is missing in between!
        { dx: 2, dy: 1 },
        { dx: 0, dy: 2 },
        { dx: 1, dy: 2 },
        { dx: 2, dy: 2 },
      ];

      // Layout: 5 columns x 4 rows
      // Each square is 3x3, with a 2-block gap between each square -> step = 3 + 2 = 5 blocks!
      const startX = 20;
      const startY = 21;
      const step = 5;

      allMaterials.forEach((mat, idx) => {
        const col = idx % 5;
        const row = Math.floor(idx / 5);
        const ox = startX + col * step;
        const oy = startY + row * step;

        for (const offset of HOLLOW_3X3_OFFSETS) {
          engine.place3DBlock(mat, ox + offset.dx, oy + offset.dy, 0, true);
        }
      });

      // Special demonstration in the 5th spot of row 4 (col 4, row 3 -> ox = 40, oy = 36):
      // Vertical stacking of Grass block directly above Dirt block, showing seamless continuation!
      const stackOx = startX + 4 * step + 1; // 41
      const stackOy = startY + 3 * step + 1; // 37
      engine.place3DBlock('block_dirt', stackOx, stackOy, 0, true);
      engine.place3DBlock('block_grass', stackOx, stackOy, 1, true);

      // Position player in the central 2-block avenue between the squares
      engine.player.x = 31.0;
      engine.player.y = 29.5;
      engine.player.z = 0;
      engine.player.vx = 0;
      engine.player.vy = 0;
      engine.player.vz = 0;
      engine.player.facing = 'DOWN';
      engine.player.direction = 'DOWN';
      engine.player.action = 'IDLE';

      // Place companion character inside the hollow center of the stone square
      engine.remotePlayers = [
        {
          id: 'companion1',
          name: 'Builder',
          x: 21.0,
          y: 27.0,
          z: 0,
          facing: 'DOWN',
          direction: 'DOWN',
          activeHeldItem: 'wooden_hammer',
        },
      ];

      // Hotbar equipped with materials
      engine.hotbar = allMaterials.slice(0, 10).map((mat, i) => ({
        slotIndex: i,
        item: mat,
        count: 64,
      }));
      engine.activeHotbarIndex = 0;

      // Lock camera directly over the center of the showcase
      renderer.cameraX = 31.0;
      renderer.cameraY = 29.5;
      renderer.zoom = 2.0;

      return {
        success: true,
        placedCount: engine.placedBlocks.length,
        materialsCount: allMaterials.length,
        squaresCount: allMaterials.length,
        playerPos: { x: engine.player.x, y: engine.player.y },
      };
    });

    console.log('Setup result:', JSON.stringify(setupResult, null, 2));

    // Wait for render frames to settle
    await wait(1500);

    // Keep camera locked in place right before screenshot
    await page.evaluate(() => {
      const engine = window.survivalEngine;
      const renderer = window.survivalRenderer;
      if (engine && renderer) {
        engine.player.vx = 0;
        engine.player.vy = 0;
        renderer.cameraX = 31.0;
        renderer.cameraY = 29.5;
        renderer.zoom = 2.0;
      }
    });

    await wait(800);

    console.log('--- Step 3: Capturing Screenshot ---');
    await page.screenshot({ path: SCREENSHOT_PATH, fullPage: false });
    console.log(`✅ Screenshot captured and saved to: ${SCREENSHOT_PATH}`);

  } catch (err) {
    console.error('Error during showcase run:', err);
  } finally {
    await browser.close();
  }
}

run();
