import puppeteer from 'puppeteer-core';
import { mkdir } from 'node:fs/promises';

const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const APP_URL = 'http://localhost:3000/?autostart=1';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function run() {
  await mkdir('test-results', { recursive: true });
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: 'new',
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-web-security',
      '--use-fake-ui-for-media-stream',
      '--use-fake-device-for-media-stream',
      '--autoplay-policy=no-user-gesture-required',
    ],
  });

  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 768 });
    page.on('pageerror', (e) => console.error('[PageError]', e.message));

    await page.goto(APP_URL, { waitUntil: 'networkidle2' });
    await sleep(1500);

    // 1. Test diagonal facing: first move LEFT so flipX = true, then move UP-RIGHT (W+D)
    await page.keyboard.down('a');
    await sleep(250);
    await page.keyboard.up('a');
    const facingAfterLeft = await page.evaluate(() => window.__v2.entities.player.facing);

    await page.keyboard.down('w');
    await page.keyboard.down('d');
    await sleep(300);
    const facingDiagUpRight = await page.evaluate(() => ({
      facing: window.__v2.entities.player.facing,
      flipX: window.__v2.entities.playerEntity.anim.flipX,
    }));
    await page.keyboard.up('w');
    await page.keyboard.up('d');

    // Now move UP-LEFT (W+A)
    await page.keyboard.down('w');
    await page.keyboard.down('a');
    await sleep(300);
    const facingDiagUpLeft = await page.evaluate(() => ({
      facing: window.__v2.entities.player.facing,
      flipX: window.__v2.entities.playerEntity.anim.flipX,
    }));
    await page.keyboard.up('w');
    await page.keyboard.up('a');

    console.log('Facing check:', { facingAfterLeft, facingDiagUpRight, facingDiagUpLeft });
    if (facingDiagUpRight.facing !== 'RIGHT' || facingDiagUpRight.flipX !== false) {
      throw new Error('Diagonal UP-RIGHT did not strictly face RIGHT!');
    }
    if (facingDiagUpLeft.facing !== 'LEFT' || facingDiagUpLeft.flipX !== true) {
      throw new Error('Diagonal UP-LEFT did not strictly face LEFT!');
    }

    // 2. Test house collision bounds
    const houseCheck = await page.evaluate(() => {
      const e = window.__v2.entities;
      for (const chunk of window.__v2.world.chunks.values()) {
        const h = chunk.props.find((p) => p.type === 'house');
        if (h) {
          const centerBlocked = !e.detector.isWalkable(h.x + 0.5, h.y - 0.5);
          const sideWallBlocked = !e.detector.isWalkable(h.x - 1.5, h.y - 0.5);
          const doorFrontWalkable = e.detector.isWalkable(h.x + 0.5, h.y + 1.4);
          return { hx: h.x, hy: h.y, centerBlocked, sideWallBlocked, doorFrontWalkable };
        }
      }
      return null;
    });
    console.log('House collision check:', houseCheck);
    if (!houseCheck?.centerBlocked || !houseCheck?.sideWallBlocked) {
      throw new Error('House collision check failed!');
    }

    // 3. Test mouse actions & tools
    await page.keyboard.press('5'); // Watering can
    await page.mouse.click(640, 384);
    await sleep(150);
    const waterAction = await page.evaluate(() => ({
      tool: window.__v2.entities.activeTool,
      action: window.__v2.entities.playerEntity.anim.action,
      vfxCount: window.__v2.entities.vfx.length,
    }));
    console.log('Mouse Watering check:', waterAction);

    await page.keyboard.press('3'); // Sword
    await page.mouse.click(680, 384);
    await sleep(120);
    const swordAction = await page.evaluate(() => ({
      tool: window.__v2.entities.activeTool,
      action: window.__v2.entities.playerEntity.anim.action,
    }));
    console.log('Mouse Sword check:', swordAction);

    await page.keyboard.press('7'); // Build / Hammer
    await page.mouse.click(660, 410);
    await sleep(120);

    // 4. Check entities, enemies, birds, crops, and no fences overlapping houses
    const worldStats = await page.evaluate(() => {
      const e = window.__v2.entities;
      let cropCount = 0;
      const houses = [];
      const fences = [];
      for (const ch of window.__v2.world.chunks.values()) {
        for (const p of ch.props) {
          if (p.type === 'house') houses.push(p);
          if (p.type === 'fence') fences.push(p);
        }
        for (const c of ch.cells) {
          const b = window.__v2.world.blockMap.getBlock(c.x, c.y, c.height - 1);
          if (b && (b.type === 'wheat_crop' || b.type === 'tilled_soil')) cropCount++;
        }
      }
      let overlappingFences = 0;
      for (const f of fences) {
        for (const h of houses) {
          if (Math.abs(f.x - h.x) <= 3.5 && f.y >= h.y - 3.5 && f.y <= h.y + 1.4) {
            overlappingFences++;
          }
        }
      }
      return {
        animals: e.animals.length,
        npcs: e.npcs.length,
        enemies: e.enemies.length,
        birds: e.birds.length,
        cropCount,
        overlappingFences,
      };
    });
    console.log('World stats:', worldStats);
    if (worldStats.overlappingFences > 0) {
      throw new Error(`Found ${worldStats.overlappingFences} fences overlapping houses!`);
    }

    await page.screenshot({ path: 'test-results/v2_tab1_gameplay.png' });

    // Pan slightly toward village farm/houses for a clear overview screenshot
    await page.evaluate(() => {
      for (const chunk of window.__v2.world.chunks.values()) {
        const h = chunk.props.find((p) => p.type === 'house');
        if (h) {
          window.__v2.cam.x = h.x * 32;
          window.__v2.cam.y = (h.y + 4) * 32;
          window.__v2.entities.playerEntity.position.x = h.x + 0.5;
          window.__v2.entities.playerEntity.position.y = h.y + 1.5;
          break;
        }
      }
    });
    await sleep(300);
    await page.screenshot({ path: 'test-results/v2_tab1_village_farm.png' });

    console.log('All checks passed & new screenshots saved!');
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
