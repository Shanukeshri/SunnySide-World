import puppeteer from 'puppeteer-core';
import fs from 'fs';

const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

async function main() {
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: true,
  });
  const page = await browser.newPage();
  await page.goto('http://localhost:3000');

  const base64 = await page.evaluate(async () => {
    const img = new Image();
    img.src = '/spr_tileset_sunnysideworld_16px.png';
    await new Promise(r => img.onload = r);

    // Let's create an annotated canvas with 16px grid lines and coordinate numbers
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 512;
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, 0, 0);

    ctx.strokeStyle = 'rgba(255, 0, 0, 0.4)';
    ctx.lineWidth = 1;
    for (let x = 0; x < 1024; x += 16) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 512); ctx.stroke();
    }
    for (let y = 0; y < 512; y += 16) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(1024, y); ctx.stroke();
    }

    return c.toDataURL('image/png');
  });

  fs.writeFileSync('test-results/v2-verification/tileset_grid.png', base64.replace(/^data:image\/png;base64,/, ''), 'base64');
  console.log('Saved tileset_grid.png');
  await browser.close();
}
main().catch(console.error);
