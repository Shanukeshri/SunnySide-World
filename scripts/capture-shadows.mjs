import puppeteer from 'puppeteer-core';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const OUT_DIR = path.resolve('test-results/shadows');
const PDF_PATH = path.resolve('SunnySide_Sun_Shadows_Report.pdf');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const SHOTS = [];
async function snap(page, file, title, caption) {
  await sleep(450);
  const fp = path.join(OUT_DIR, file);
  await page.screenshot({ path: fp, fullPage: false });
  SHOTS.push({ file, fp, title, caption });
  console.log('Captured:', file);
}

async function run() {
  await mkdir(OUT_DIR, { recursive: true });
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--autoplay-policy=no-user-gesture-required'],
  });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 768 });
    await page.goto('http://localhost:3000/?autostart=1', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean(window.__v2), { timeout: 25000 });
    await sleep(1600);

    // Move to testHeightsMode to showcase BOTH height-aware cubic shadows AND morning/noon/sunset sweep!
    await page.evaluate(() => {
      const { world, entities, cam } = window.__v2;
      world.regenerate('shadow-test', false, true);
      world.ensureChunksAround(20, 10, 2);
      entities.resetForWorld(world);
      cam.x = 18 * 32;
      cam.y = 10 * 32 - 3 * 28;
      cam.zoom = 0.95;
    });

    await page.evaluate(() => window.__v2.setTimeAndWeather(7 * 60, 'clear'));
    await snap(page, '01_morning_cliffs.png', 'Morning Sun (07:00 AM) — Long West-Casting Shadows', 'Low morning sun in the east casts long cool-indigo heightmap shadows westward off the Z=8 cliff, Z=10 mountain, and stepped terraces.');

    await page.evaluate(() => window.__v2.setTimeAndWeather(12 * 60 + 30, 'clear'));
    await snap(page, '02_noon_cliffs.png', 'High Noon (12:30 PM) — Short Steep Shadows', 'Overhead noon sun produces steep sunSlope so cliff shadows shrink tightly close to block bases.');

    await page.evaluate(() => window.__v2.setTimeAndWeather(17 * 60 + 30, 'clear'));
    await snap(page, '03_sunset_cliffs.png', 'Sunset (05:30 PM) — Long East-Casting Shadows', 'Low golden sunset sun in the west swings long shadows eastward across lower terrain levels.');

    // Real village world with tree & house silhouette shadows!
    await page.evaluate(() => {
      const { world, entities, cam } = window.__v2;
      world.regenerate('minecraft-ridge-valley', false, false);
      world.ensureChunksAround(18, 12, 3);
      entities.resetForWorld(world);
      cam.x = entities.player.x * 32;
      cam.y = entities.player.y * 32 - entities.player.z * 28;
      cam.zoom = 1.35;
      window.__v2.setTimeAndWeather(8 * 60, 'clear');
    });
    await snap(page, '04_village_morning_silhouettes.png', 'Village Morning (08:00 AM) — Shape-Aware Tree & House Silhouettes', 'Pre-baked skewed sprite silhouettes cast exact leafy canopy, roof, and bush shapes angled away from the morning sun.');

    await page.evaluate(() => window.__v2.setTimeAndWeather(17 * 60, 'clear'));
    await snap(page, '05_village_sunset_silhouettes.png', 'Village Sunset (05:00 PM) — Swept Silhouette Shadows', 'Same village scene in late afternoon: every tree and house shadow sweeps smoothly to the opposite side.');

    // Explicit 1-block-high platform test (flat world + 1-block, 2-block, 3-block stone platforms side-by-side!)
    await page.evaluate(() => {
      const { world, entities, cam } = window.__v2;
      world.regenerate('one-block-shadow-test', true, false);
      world.ensureChunksAround(18, 12, 2);
      entities.resetForWorld(world);
      const gz = world.blockMap.getColumnTopZ(18, 12) + 1;
      // 1-block high (2x2)
      for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++)
        world.placeBlock('stone', 14 + dx, 11 + dy, gz, 'player', { skipSupportCheck: true });
      // 2-block high (2x2)
      for (let h = 0; h < 2; h++) for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++)
        world.placeBlock('stone', 18 + dx, 11 + dy, gz + h, 'player', { skipSupportCheck: true });
      // 3-block high (2x2)
      for (let h = 0; h < 3; h++) for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++)
        world.placeBlock('stone', 22 + dx, 11 + dy, gz + h, 'player', { skipSupportCheck: true });
      cam.x = 19 * 32;
      cam.y = 12 * 32 - gz * 28;
      cam.zoom = 1.45;
      window.__v2.setTimeAndWeather(8 * 60, 'clear');
    });
    await snap(page, '06_1_2_3_block_morning.png', '1-Block vs 2-Block vs 3-Block Platforms (08:00 AM)', 'Universal 2x2 sub-tile edge-accurate shadow march: even the 1-block-high platform (left) casts a clear, height-proportional shadow matching 2-block and 3-block platforms.');

    await page.evaluate(() => window.__v2.setTimeAndWeather(12 * 60 + 30, 'clear'));
    await snap(page, '07_1_2_3_block_noon.png', '1-Block vs 2-Block vs 3-Block Platforms (12:30 PM)', 'At high noon, the 1-block platform still casts a tight, accurate shadow right below its southern edge.');

    const cards = await Promise.all(SHOTS.map(async (s, i) => {
      const b64 = (await readFile(s.fp)).toString('base64');
      return `<section class="card"><h2>#${i + 1} ${s.title}</h2><img src="data:image/png;base64,${b64}" /><p>${s.caption}</p></section>`;
    }));
    const html = `<!doctype html><html><head><meta charset="utf-8" /><style>
      @page { size: A4 landscape; margin: 12mm; }
      body { font-family: -apple-system, sans-serif; margin: 0; color: #0f172a; }
      .card { page-break-after: always; border: 1.5px solid #cbd5e1; border-radius: 10px; padding: 14px; background: #f8fafc; }
      .card:last-of-type { page-break-after: auto; }
      h2 { margin: 0 0 8px 0; font-size: 18px; color: #451a03; }
      img { width: 100%; max-height: 150mm; object-fit: contain; border-radius: 8px; background: #0b131e; }
      p { margin: 8px 0 0 0; font-size: 13px; color: #334155; }
    </style></head><body>${cards.join('')}</body></html>`;
    await writeFile(path.join(OUT_DIR, 'report.html'), html, 'utf8');
    const pdfPage = await browser.newPage();
    await pdfPage.setContent(html, { waitUntil: 'load' });
    await pdfPage.pdf({ path: PDF_PATH, format: 'A4', landscape: true, printBackground: true });
    console.log('PDF saved:', PDF_PATH);
  } finally {
    await browser.close();
  }
}

run().catch((e) => { console.error(e); process.exit(1); });
