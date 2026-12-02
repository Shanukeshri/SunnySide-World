import puppeteer from 'puppeteer-core';
import { mkdir } from 'node:fs/promises';

const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const APP_URL = 'http://localhost:3000/';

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
    const page1 = await browser.newPage();
    await page1.setViewport({ width: 1280, height: 768 });
    page1.on('pageerror', (e) => console.error('[Tab1 Error]', e.message));

    await page1.goto(APP_URL, { waitUntil: 'networkidle2' });
    await sleep(1200);
    await page1.screenshot({ path: 'test-results/v2-mp-menu.png' });

    // Enter game & host multiplayer on Tab 1
    await page1.evaluate(() => {
      document.getElementById('main-menu')?.classList.add('hidden');
      window.__v2.enterGameView();
      window.__v2.startMultiplayer(undefined, { skipLobby: true });
    });

    let roomCode = '';
    for (let i = 0; i < 40; i++) {
      await sleep(500);
      const st = await page1.evaluate(() => {
        const net = window.__v2.getNetClient();
        return {
          connected: net?.connectionState === 'CONNECTED',
          roomCode: net?.roomCode,
          isHost: net?.isHost,
        };
      });
      if (st.connected && st.roomCode) {
        roomCode = st.roomCode;
        console.log('Tab 1 Host connected:', st);
        break;
      }
    }
    if (!roomCode) throw new Error('Tab 1 Host failed to connect');

    // Open Tab 2 and join the same room
    const page2 = await browser.newPage();
    await page2.setViewport({ width: 1280, height: 768 });
    page2.on('pageerror', (e) => console.error('[Tab2 Error]', e.message));

    await page2.goto(APP_URL, { waitUntil: 'networkidle2' });
    await sleep(1200);

    await page2.evaluate((code) => {
      document.getElementById('main-menu')?.classList.add('hidden');
      window.__v2.enterGameView();
      window.__v2.startMultiplayer(code, { skipLobby: true });
    }, roomCode);

    for (let i = 0; i < 40; i++) {
      await sleep(500);
      const st2 = await page2.evaluate(() => {
        const net = window.__v2.getNetClient();
        return {
          connected: net?.connectionState === 'CONNECTED',
          remoteCount: window.__v2.entities.remotePlayers.size,
          animals: window.__v2.entities.animals.length,
          npcs: window.__v2.entities.npcs.length,
        };
      });
      if (st2.connected && st2.remoteCount > 0 && st2.animals > 0) {
        console.log('Tab 2 Guest connected & synced:', st2);
        break;
      }
    }

    // Move Tab 1 right and down for 1.2s
    await page1.bringToFront();
    const hostBefore = await page1.evaluate(() => ({
      x: window.__v2.entities.player.x,
      y: window.__v2.entities.player.y,
    }));
    await page1.keyboard.down('d');
    await sleep(900);
    await page1.keyboard.up('d');
    await page1.keyboard.down('s');
    await sleep(500);
    await page1.keyboard.up('s');
    // Trigger action (Space) & place a block near center
    await page1.keyboard.press(' ');
    await page1.mouse.click(640, 384);
    await sleep(150);

    const animDuringAction = await page2.evaluate(() => {
      const r = Array.from(window.__v2.entities.remotePlayers.values())[0];
      return r ? { bs: r.behaviorState, af: r.entity.anim.currentFrame } : null;
    });
    console.log('Tab 2 saw Tab 1 action anim:', animDuringAction);

    // Move Tab 2 slightly left so both are clearly visible
    await page2.bringToFront();
    await page2.keyboard.down('a');
    await sleep(500);
    await page2.keyboard.up('a');
    await sleep(600);

    const state1 = await page1.evaluate(() => {
      const e = window.__v2.entities;
      return {
        seed: window.__v2.world.seed,
        local: { x: +e.player.x.toFixed(2), y: +e.player.y.toFixed(2), facing: e.player.facing },
        remotes: Array.from(e.remotePlayers.values()).map((r) => ({
          x: +r.x.toFixed(2),
          y: +r.y.toFixed(2),
          facing: r.facing,
          bs: r.behaviorState,
        })),
        animalsCount: e.animals.length,
        npcsCount: e.npcs.length,
        sampleAnimal: e.animals[0] ? { id: e.animals[0].id, x: +e.animals[0].position.x.toFixed(2), y: +e.animals[0].position.y.toFixed(2) } : null,
        sampleNpc: e.npcs[0] ? { id: e.npcs[0].id, x: +e.npcs[0].position.x.toFixed(2), y: +e.npcs[0].position.y.toFixed(2) } : null,
        blocksCount: window.__v2.world.blockMap.getBlockCount(),
      };
    });

    const state2 = await page2.evaluate(() => {
      const e = window.__v2.entities;
      return {
        seed: window.__v2.world.seed,
        local: { x: +e.player.x.toFixed(2), y: +e.player.y.toFixed(2), facing: e.player.facing },
        remotes: Array.from(e.remotePlayers.values()).map((r) => ({
          x: +r.x.toFixed(2),
          y: +r.y.toFixed(2),
          facing: r.facing,
          bs: r.behaviorState,
        })),
        animalsCount: e.animals.length,
        npcsCount: e.npcs.length,
        sampleAnimal: e.animals[0] ? { id: e.animals[0].id, x: +e.animals[0].position.x.toFixed(2), y: +e.animals[0].position.y.toFixed(2) } : null,
        sampleNpc: e.npcs[0] ? { id: e.npcs[0].id, x: +e.npcs[0].position.x.toFixed(2), y: +e.npcs[0].position.y.toFixed(2) } : null,
        blocksCount: window.__v2.world.blockMap.getBlockCount(),
      };
    });

    console.log('Host Before:', hostBefore);
    console.log('Tab 1 (Host) State:', JSON.stringify(state1, null, 2));
    console.log('Tab 2 (Guest) State:', JSON.stringify(state2, null, 2));

    await page1.screenshot({ path: 'test-results/v2-mp-tab1-host.png' });
    await page2.screenshot({ path: 'test-results/v2-mp-tab2-guest.png' });
    console.log('Screenshots saved to test-results/v2-mp-*.png');
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
