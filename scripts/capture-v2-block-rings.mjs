import puppeteer from 'puppeteer-core';
import { mkdir } from 'node:fs/promises';

const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const OUTPUT_DIR = 'test-results/block-rings';

function wait(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

const ALL_V2_ITEMS = [
  // 30 BlockTypes
  { block: 'grass', biome: 'lush_meadow', label: 'grass' },
  { block: 'dirt', biome: 'lush_meadow', label: 'dirt' },
  { block: 'stone', biome: 'lush_meadow', label: 'stone' },
  { block: 'sand', biome: 'lush_meadow', label: 'sand' },
  { block: 'snow', biome: 'lush_meadow', label: 'snow' },
  { block: 'mud', biome: 'lush_meadow', label: 'mud' },
  { block: 'water_bed', biome: 'lush_meadow', label: 'water_bed' },
  { block: 'cobble_road', biome: 'lush_meadow', label: 'cobble_road' },
  { block: 'dirt_path', biome: 'lush_meadow', label: 'dirt_path' },
  { block: 'bridge', biome: 'lush_meadow', label: 'bridge' },
  { block: 'pier', biome: 'lush_meadow', label: 'pier' },
  { block: 'wood_floor', biome: 'lush_meadow', label: 'wood_floor' },
  { block: 'stone_floor', biome: 'lush_meadow', label: 'stone_floor' },
  { block: 'wood_wall', biome: 'lush_meadow', label: 'wood_wall' },
  { block: 'stone_wall', biome: 'lush_meadow', label: 'stone_wall' },
  { block: 'plaster_wall', biome: 'lush_meadow', label: 'plaster_wall' },
  { block: 'brick_wall', biome: 'lush_meadow', label: 'brick_wall' },
  { block: 'window_wall', biome: 'lush_meadow', label: 'window_wall' },
  { block: 'door_closed', biome: 'lush_meadow', label: 'door_closed' },
  { block: 'door_open', biome: 'lush_meadow', label: 'door_open' },
  { block: 'roof_tile', biome: 'lush_meadow', label: 'roof_tile' },
  { block: 'fence', biome: 'lush_meadow', label: 'fence' },
  { block: 'cliff_ladder', biome: 'lush_meadow', label: 'cliff_ladder' },
  { block: 'cave_entrance', biome: 'lush_meadow', label: 'cave_entrance' },
  { block: 'tilled_soil', biome: 'lush_meadow', label: 'tilled_soil' },
  { block: 'wheat_crop', biome: 'lush_meadow', label: 'wheat_crop' },
  { block: 'magic_grass', biome: 'lush_meadow', label: 'magic_grass' },
  { block: 'ore_coal', biome: 'lush_meadow', label: 'ore_coal' },
  { block: 'ore_iron', biome: 'lush_meadow', label: 'ore_iron' },
  { block: 'ore_gold', biome: 'lush_meadow', label: 'ore_gold' },
  // Biome ground variations
  { block: 'grass', biome: 'autumn_forest', label: 'biome:autumn_forest' },
  { block: 'grass', biome: 'swamp_ruins', label: 'biome:swamp_ruins' },
  { block: 'grass', biome: 'desert_badlands', label: 'biome:desert_badlands' },
  { block: 'grass', biome: 'crystal_grove', label: 'biome:crystal_grove' },
  { block: 'stone', biome: 'mountain_ridge', label: 'biome:mountain_ridge' },
  { block: 'grass', biome: 'lush_meadow', label: 'biome:lush_meadow' },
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

    const placed = await page.evaluate((items) => {
      const v2 = window.__v2;
      if (!v2) return { error: 'no __v2' };
      const { world, cam } = v2;

      world.regenerate(world.seed, true, false);
      world.ensureChunksAround(18, 14, 4);

      const baseX = 4;
      const baseY = 3;
      const cols = 6;
      const spacing = 5;

      items.forEach((item, idx) => {
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const cx = baseX + col * spacing;
        const cy = baseY + row * spacing;

        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue; // missing middle piece
            const tx = cx + dx;
            const ty = cy + dy;
            const topZ = world.blockMap.getColumnTopZ(tx, ty);
            const tz = Math.max(1, topZ + 1);
            world.placeBlock(item.block, tx, ty, tz, 'player');
            const cell = world.getTerrainCell(tx, ty);
            if (cell) {
              if (tz + 1 > cell.height) cell.height = tz + 1;
              cell.biome = item.biome;
            }
          }
        }
      });

      cam.x = 17 * 32;
      cam.y = 15 * 32;
      cam.zoom = 0.72;

      return { count: items.length };
    }, ALL_V2_ITEMS);

    console.log('V2 all blocks & variations placed:', placed);
    await wait(800);
    await page.screenshot({ path: `${OUTPUT_DIR}/v2_all_blocks_3x3.png` });
    console.log('📸 Captured v2_all_blocks_3x3.png');
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
