import puppeteer from 'puppeteer-core';
import fs from 'fs';

const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

async function main() {
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox']
  });
  const page = await browser.newPage();
  await page.goto('http://localhost:3000', { waitUntil: 'networkidle0' });

  const result = await page.evaluate(async () => {
    const img = new Image();
    img.src = '/spr_tileset_sunnysideworld_16px.png';
    await new Promise(r => img.onload = r);

    // Let's create a canvas of the tileset
    const c = document.createElement('canvas');
    c.width = 640;
    c.height = 320;
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, 0, 0, 640, 320, 0, 0, 640, 320);
    return c.toDataURL('image/png');
  });

  const base64Data = result.replace(/^data:image\/png;base64,/, '');
  fs.writeFileSync('test-results/v2-verification/tileset_sample.png', base64Data, 'base64');
  console.log('Saved tileset sample');
  await browser.close();
}
main().catch(console.error);
