import puppeteer from 'puppeteer-core';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const ARTIFACT_DIR = '/Users/shanukeshri983/.gemini/antigravity/brain/76369d80-252b-4756-a824-008c51ab7832';
const MAIN_PROOF_PATH = path.join(ARTIFACT_DIR, 'proof_non_blocks_and_farm.png');
const CLOSEUP_PROOF_PATH = path.join(ARTIFACT_DIR, 'proof_farm_block_closeup.png');
const CAMERA_PROOF_PATH = path.join(ARTIFACT_DIR, 'proof_camera_fluid_inertia.png');

function wait(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function run() {
  await mkdir(ARTIFACT_DIR, { recursive: true });

  console.log('🌾 Starting Showcase for Non-Block Placeables, Updated Farm Block & Fluid Camera...\n');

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

    console.log('--- Step 2: Placing All Non-Block Structures & Updated Farm Blocks ---');
    const setupResult = await page.evaluate(() => {
      const engine = window.survivalEngine;
      const renderer = window.survivalRenderer;
      if (!engine || !renderer) return { success: false, error: 'Engine or Renderer not ready' };

      // Ensure flat world flag
      engine.isFlatWorld = true;
      engine.worldManager.isFlatWorld = true;

      // Clear all wandering animals, old structures, and old blocks
      engine.animals = [];
      engine.placedStructures = [];
      engine.placedBlocks = [];
      engine.blockMap.clear();
      engine.worldManager.chunks.clear();
      engine.worldManager.villages = [];
      engine.worldManager.villagePlannedSites = [];

      // Grid start position
      const startX = 20;
      const startY = 17;

      // ── ROW 1: Crafting, Industry, Cooking, Well & Storage (Y = 18) ──
      const row1Items = [
        { type: 'campfire', x: startX, y: startY + 1 },
        { type: 'workbench', x: startX + 3, y: startY + 1 },
        { type: 'chest', x: startX + 6, y: startY + 1 },
        { type: 'stone_oven', x: startX + 9, y: startY + 1 },
        { type: 'brewing_stand', x: startX + 12, y: startY + 1 },
        { type: 'water_well', x: startX + 15, y: startY + 1 },
        { type: 'chimney', x: startX + 18, y: startY + 1 },
        { type: 'windmill_kit', x: startX + 21, y: startY + 1 },
      ];

      for (const item of row1Items) {
        engine.addPlacedStructure(item.type, item.x, item.y, false);
      }

      // ── ROW 2: Architectural Pieces, Floors, Walls, Doors, Bed, Crate, Bridge, Boat (Y = 22) ──
      const row2Items = [
        { type: 'wood_floor', x: startX, y: startY + 5 },
        { type: 'stone_floor', x: startX + 3, y: startY + 5 },
        { type: 'wood_wall', x: startX + 6, y: startY + 5 },
        { type: 'wall_window', x: startX + 9, y: startY + 5 },
        { type: 'wood_door', x: startX + 12, y: startY + 5 },
        { type: 'stone_wall', x: startX + 15, y: startY + 5 },
        { type: 'bed', x: startX + 18, y: startY + 5 },
        { type: 'crate_wood', x: startX + 21, y: startY + 5 },
        { type: 'wood_bridge', x: startX + 24, y: startY + 5 },
        { type: 'coracle', x: startX + 27, y: startY + 5 },
      ];

      for (const item of row2Items) {
        engine.addPlacedStructure(item.type, item.x, item.y, false);
      }

      // ── ROW 3: Farm Infrastructure & Crops on Tilled Farmland Soil (Y = 26) ──
      engine.addPlacedStructure('farm_fence', startX, startY + 9, false);
      engine.addPlacedStructure('farm_fence', startX + 1, startY + 9, false);
      engine.addPlacedStructure('farm_gate', startX + 2, startY + 9, false);

      // Farm soil plot 1: Empty planting hole with octagonal mound
      engine.addPlacedStructure('farm_soil', startX + 5, startY + 9, false);

      // Farm soil plot 2: Planted with ripe carrots
      engine.addPlacedStructure('farm_soil', startX + 8, startY + 9, false);
      engine.worldManager.addResourceToWorld({
        id: engine.worldManager.getResourceId(startX + 8, startY + 9),
        type: 'crop',
        x: startX + 8,
        y: startY + 9,
        w: 1,
        h: 1,
        health: 5,
        maxHealth: 5,
        lootItem: 'carrot',
        secondaryLoot: 'seeds',
        isDepleted: false,
      });

      // Farm soil plot 3: Planted with cabbage
      engine.addPlacedStructure('farm_soil', startX + 11, startY + 9, false);
      engine.worldManager.addResourceToWorld({
        id: engine.worldManager.getResourceId(startX + 11, startY + 9),
        type: 'crop',
        x: startX + 11,
        y: startY + 9,
        w: 1,
        h: 1,
        health: 5,
        maxHealth: 5,
        lootItem: 'cabbage',
        secondaryLoot: 'seeds',
        isDepleted: false,
      });

      // Farm soil plot 4: Planted with pumpkin
      engine.addPlacedStructure('farm_soil', startX + 14, startY + 9, false);
      engine.worldManager.addResourceToWorld({
        id: engine.worldManager.getResourceId(startX + 14, startY + 9),
        type: 'crop',
        x: startX + 14,
        y: startY + 9,
        w: 1,
        h: 1,
        health: 5,
        maxHealth: 5,
        lootItem: 'pumpkin',
        secondaryLoot: 'seeds',
        isDepleted: false,
      });

      // ── ROW 4: Updated 3D Farm Block (`block_farmland`) Exhibition (Y = 30-33) ──
      // 1. Single empty 3D block_farmland (warm soil base, beveled octagonal mound, central dark hole)
      engine.place3DBlock('block_farmland', startX, startY + 13, 0, true);

      // 2. Single 3D block_farmland with mature carrots growing out of the central hole!
      engine.place3DBlock('block_farmland', startX + 3, startY + 13, 0, true);
      engine.worldManager.addResourceToWorld({
        id: engine.worldManager.getResourceId(startX + 3, startY + 13),
        type: 'crop',
        x: startX + 3,
        y: startY + 13,
        w: 1,
        h: 1,
        health: 5,
        maxHealth: 5,
        lootItem: 'carrot',
        secondaryLoot: 'seeds',
        isDepleted: false,
      });

      // 3. Multi-block farm field layout (5x3 patch) exactly matching media_1795971346574_2a651d22.png!
      const farmPatchX = startX + 7;
      const farmPatchY = startY + 13;
      for (let fy = 0; fy < 3; fy++) {
        for (let fx = 0; fx < 5; fx++) {
          const bx = farmPatchX + fx;
          const by = farmPatchY + fy;
          engine.place3DBlock('block_farmland', bx, by, 0, true);

          // Alternating carrot crops matching user reference image
          if ((fx + fy) % 2 === 0 || fx === 0 || fx === 3) {
            engine.worldManager.addResourceToWorld({
              id: engine.worldManager.getResourceId(bx, by),
              type: 'crop',
              x: bx,
              y: by,
              w: 1,
              h: 1,
              health: 5,
              maxHealth: 5,
              lootItem: 'carrot',
              secondaryLoot: 'seeds',
              isDepleted: false,
            });
          }
        }
      }

      // 4. Vertical Stack Demonstration: Dirt block + Farmland block on top
      const stackX = startX + 14;
      const stackY = startY + 13;
      engine.place3DBlock('block_dirt', stackX, stackY, 0, true);
      engine.place3DBlock('block_farmland', stackX, stackY, 1, true);
      engine.worldManager.addResourceToWorld({
        id: engine.worldManager.getResourceId(stackX, stackY),
        type: 'crop',
        x: stackX,
        y: stackY,
        w: 1,
        h: 1,
        health: 5,
        maxHealth: 5,
        lootItem: 'carrot',
        secondaryLoot: 'seeds',
        isDepleted: false,
      });

      // ── 5. SINGLE DEDICATED TEST BLOCK SETUP (User Request) ──
      // "no body in front of it , make its opacity 0.5 with each line of its border to be solid black"
      const testBlockX = startX + 18;
      const testBlockY = startY + 13;
      engine.place3DBlock('block_test', testBlockX, testBlockY, 0, true);
      const placedTestBlock = engine.getBlockAt(testBlockX, testBlockY, 0);
      if (placedTestBlock) {
        placedTestBlock.opacity = 0.5;
      }

      // NO BODY in front of it:
      // Player moved completely away to the left beside the walkway so the front is 100% unobstructed
      engine.player.x = startX + 15.0;
      engine.player.y = startY + 13.0;
      engine.player.z = 0;
      engine.player.facing = 'RIGHT';
      engine.player.direction = 'RIGHT';
      engine.player.activeHeldItem = 'wooden_shovel';

      // One person sticking directly to its back edge (north back edge), and Test Dummy to the right side
      engine.remotePlayers = [
        {
          id: 'person_back_edge',
          name: 'Person (Back Edge)',
          x: testBlockX,
          y: testBlockY - 0.65,
          z: 0,
          facing: 'DOWN',
          direction: 'DOWN',
          activeHeldItem: null,
        },
        {
          id: 'test_dummy',
          name: 'Test Dummy',
          x: testBlockX + 1.5,
          y: testBlockY + 0.1,
          z: 0,
          facing: 'LEFT',
          direction: 'LEFT',
          activeHeldItem: null,
        },
      ];

      // Set hotbar
      engine.hotbar = [
        { slotIndex: 0, item: 'block_farmland', count: 64 },
        { slotIndex: 1, item: 'farm_soil', count: 64 },
        { slotIndex: 2, item: 'seeds', count: 64 },
        { slotIndex: 3, item: 'carrot', count: 64 },
        { slotIndex: 4, item: 'campfire', count: 10 },
        { slotIndex: 5, item: 'workbench', count: 5 },
        { slotIndex: 6, item: 'chest', count: 5 },
        { slotIndex: 7, item: 'wood_wall', count: 32 },
        { slotIndex: 8, item: 'water_well', count: 2 },
        { slotIndex: 9, item: 'windmill_kit', count: 1 },
      ];
      engine.activeHotbarIndex = 0;

      // Camera view centered nicely
      renderer.snapCameraTo(startX + 13.0, startY + 8.5);
      renderer.zoom = 2.4;
      renderer.disableClouds = true;

      return {
        success: true,
        placedStructuresCount: engine.placedStructures.length,
        placedBlocksCount: engine.placedBlocks.length,
      };
    });

    console.log('   Setup result:', setupResult);
    await wait(1800);

    console.log('--- Step 3: Capturing Main Showcase Screenshot (Crystal Clear) ---');
    await page.screenshot({ path: MAIN_PROOF_PATH });
    console.log('   Saved main showcase to:', MAIN_PROOF_PATH);

    console.log('--- Step 4: Capturing Close-Up of Test Block, Test Dummy & Positioned Persons ---');
    await page.evaluate(() => {
      const renderer = window.survivalRenderer;
      if (renderer) {
        // Zoom in close to testBlock at startX + 18 = 38, startY + 13 = 30
        renderer.snapCameraTo(38.6, 29.8);
        renderer.zoom = 5.5;
        renderer.disableClouds = true;
      }
    });
    await wait(800);
    await page.screenshot({ path: CLOSEUP_PROOF_PATH });
    console.log('   Saved close-up to:', CLOSEUP_PROOF_PATH);

    console.log('--- Step 5: Capturing Clouds Overhead in World Space ---');
    const CLOUDS_PROOF_PATH = path.join(ARTIFACT_DIR, 'proof_clouds_and_world_drift.png');
    await page.evaluate(() => {
      const renderer = window.survivalRenderer;
      if (renderer) {
        renderer.disableClouds = false;
        renderer.snapCameraTo(30.0, 23.0);
        renderer.zoom = 1.85;
      }
    });
    await wait(800);
    await page.screenshot({ path: CLOUDS_PROOF_PATH });
    console.log('   Saved clouds proof to:', CLOUDS_PROOF_PATH);

    console.log('--- Step 5: Testing Fluid Inertial Camera Movement ---');
    // Restore zoom and test inertial camera tracking
    await page.evaluate(() => {
      const renderer = window.survivalRenderer;
      if (renderer) {
        renderer.zoom = 2.4;
      }
    });
    await wait(400);

    const cameraTrajectory = await page.evaluate(async () => {
      const engine = window.survivalEngine;
      const renderer = window.survivalRenderer;
      if (!engine || !renderer) return null;

      const samples = [];
      const initialPlayerX = engine.player.x;
      const initialCamX = renderer.cameraX;

      // Start player walking rightwards for 18 frames
      for (let frame = 0; frame < 30; frame++) {
        if (frame < 18) {
          engine.player.x += 0.35; // moving right
          engine.player.direction = 'RIGHT';
          engine.player.facing = 'RIGHT';
        }
        await new Promise((r) => setTimeout(r, 16));
        const dist = Math.hypot(engine.player.x - renderer.cameraX, engine.player.y - renderer.cameraY);
        samples.push({
          frame,
          playerX: engine.player.x.toFixed(2),
          cameraX: renderer.cameraX.toFixed(2),
          distance: dist.toFixed(2),
          camVx: renderer.camVx.toFixed(2),
        });
      }

      return { initialPlayerX, initialCamX, samples };
    });

    console.log('   Camera trajectory samples (first 6):', cameraTrajectory?.samples?.slice(0, 6));
    console.log('   Camera trajectory samples (last 6):', cameraTrajectory?.samples?.slice(-6));

    await wait(400);
    await page.screenshot({ path: CAMERA_PROOF_PATH });
    console.log('   Saved camera in-motion proof to:', CAMERA_PROOF_PATH);

    console.log('\n✅ All proofs captured successfully!');
  } catch (err) {
    console.error('Error during showcase:', err);
    throw err;
  } finally {
    await browser.close();
  }
}

run();
