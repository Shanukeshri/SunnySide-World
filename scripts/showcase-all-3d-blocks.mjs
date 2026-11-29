import puppeteer from 'puppeteer-core';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const ARTIFACT_DIR = '/Users/shanukeshri983/.gemini/antigravity/brain/76369d80-252b-4756-a824-008c51ab7832';
const SCREENSHOT_PATH = path.join(ARTIFACT_DIR, 'proof_all_placeable_3d_blocks_showcase.png');

function wait(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function run() {
  await mkdir(ARTIFACT_DIR, { recursive: true });

  console.log('🧱 Starting Showcase for All Placeable 3D Blocks in Flat World...\n');

  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--window-size=1600,1000'],
  });

  try {
    const page = (await browser.pages())[0];
    await page.setViewport({ width: 1600, height: 1000 });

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
    await page.click('#btn-menu-singleplayer');
    await page.waitForFunction(() => !!window.survivalEngine && !!window.survivalRenderer, { timeout: 10000 });
    await wait(1000);

    console.log('--- Step 2: Setting up Pristine Flat Ground and Placing All 19 3D Blocks ---');
    const setupResult = await page.evaluate(() => {
      const engine = window.survivalEngine;
      const renderer = window.survivalRenderer;
      if (!engine || !renderer) return { success: false, error: 'Engine or Renderer not ready' };

      // Ensure flat world flag
      engine.isFlatWorld = true;
      engine.worldManager.isFlatWorld = true;

      // Clear all wandering animals and pre-existing structures for a pristine showcase
      engine.animals = [];
      engine.placedStructures = [];
      engine.placedBlocks = [];
      engine.blockMap.clear();

      // Clear any chunks that had village stamps and regenerate as clean flat grass
      engine.worldManager.chunks.clear();
      engine.worldManager.villages = [];
      engine.worldManager.villagePlannedSites = [];

      // Configure player position on flat ground
      const px = 25;
      const py = 23;
      engine.player.x = px;
      engine.player.y = py;
      engine.player.z = 0;
      engine.player.vx = 0;
      engine.player.vy = 0;
      engine.player.vz = 0;
      engine.player.facing = 'DOWN';
      engine.player.direction = 'DOWN';
      engine.player.action = 'IDLE';

      // All 19 placeable 3D block materials
      const terrainBlocks = [
        'block_grass',
        'block_dirt',
        'block_farmland',
        'block_sand',
        'block_sandstone',
        'block_stone',
        'block_stone_slab',
        'block_path',
        'block_mossy_stone',
      ];

      const architectureBlocks = [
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

      // 1. Right next to the player (Row y = 23)
      // Comparison: 1-tier stone right next to player (demonstrates player-scale match)
      engine.place3DBlock('block_stone', px - 2, py, 0, true);
      engine.place3DBlock('block_grass', px - 4, py, 0, true);
      // 2-tier stacked wood block next to player
      engine.place3DBlock('block_wood', px + 2, py, 0, true);
      engine.place3DBlock('block_wood', px + 2, py, 1, true);
      // 3-tier stacked brick castle tower with battlements next to player
      engine.place3DBlock('block_brick', px + 4, py, 0, true);
      engine.place3DBlock('block_brick', px + 4, py, 1, true);
      engine.place3DBlock('block_brick', px + 4, py, 2, true);

      // 2. Row 1: Terrain & Earth blocks in front of player (y = 26)
      const startX1 = 21;
      terrainBlocks.forEach((mat, idx) => {
        engine.place3DBlock(mat, startX1 + idx, py + 3, 0, true);
      });

      // 3. Row 2: Architecture & Structure blocks in front of player (y = 29)
      const startX2 = 20;
      architectureBlocks.forEach((mat, idx) => {
        engine.place3DBlock(mat, startX2 + idx, py + 6, 0, true);
      });

      // Populate hotbar with blocks for visual completeness
      const allMaterials = [...terrainBlocks, ...architectureBlocks];
      engine.hotbar = allMaterials.slice(0, 10).map((mat, i) => ({
        slotIndex: i,
        item: mat,
        count: 64,
      }));
      engine.activeHotbarIndex = 0;

      // Adjust camera to frame player and all showcased blocks perfectly
      renderer.cameraX = px;
      renderer.cameraY = py + 2.8;
      renderer.zoom = 3.2;

      return {
        success: true,
        placedCount: engine.placedBlocks.length,
        playerPos: { x: engine.player.x, y: engine.player.y },
      };
    });

    console.log('Setup result:', JSON.stringify(setupResult, null, 2));

    // Wait for render loop to draw frames
    await wait(1200);

    // Keep camera locked in place right before screenshot
    await page.evaluate(() => {
      const engine = window.survivalEngine;
      const renderer = window.survivalRenderer;
      if (engine && renderer) {
        engine.player.vx = 0;
        engine.player.vy = 0;
        renderer.cameraX = 25.0;
        renderer.cameraY = 25.8;
        renderer.zoom = 3.2;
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
