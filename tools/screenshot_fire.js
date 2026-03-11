#!/usr/bin/env node
/**
 * Fire viz screenshot tool.
 * Usage:  node tools/screenshot_fire.js [output.png] [--frames N] [--bass 0.3] [--energy 0.2]
 *
 * Takes a screenshot of fire_test.html after N animation frames.
 * Saves the PNG so Claude can read it and iterate on the fire viz.
 */
// playwright is installed globally via npx cache
const playwrightPath = require('child_process')
  .execSync('node -e "console.log(require.resolve(\'playwright\'))" 2>/dev/null || echo ""')
  .toString().trim();
// eslint-disable-next-line import/no-dynamic-require
const { chromium } = playwrightPath
  ? require(playwrightPath.replace('/index.js', ''))
  : require('/Users/jpthomp137/.npm/_npx/e41f203b7505f1fb/node_modules/playwright');
const path = require('path');
const fs   = require('fs');

async function main() {
  const args = process.argv.slice(2);
  const outFile = args.find(a => a.endsWith('.png')) || '/tmp/fire_test.png';
  const frames  = parseInt(args[args.indexOf('--frames')  + 1] || '120', 10);  // ~2s at 60fps
  const bass    = parseFloat(args[args.indexOf('--bass')   + 1] || '0.3');
  const energy  = parseFloat(args[args.indexOf('--energy') + 1] || '0.2');
  const beat    = args.includes('--beat');

  const browser = await chromium.launch({ headless: true });
  const page    = await browser.newPage();
  await page.setViewportSize({ width: 1280, height: 720 });

  const htmlPath = path.resolve(__dirname, '..', 'fire_test.html');
  await page.goto('file://' + htmlPath);

  // Inject audio values
  await page.evaluate(({ bass, energy, beat }) => {
    window._testAudio = { bass, energy, beat };
    const c = document.querySelector('input[id="bass"]');
    if (c) { c.value = bass; c.dispatchEvent(new Event('input')); }
    const e = document.querySelector('input[id="energy"]');
    if (e) { e.value = energy; e.dispatchEvent(new Event('input')); }
    if (beat) {
      const b = document.querySelector('input[id="beat"]');
      if (b) { b.checked = true; b.dispatchEvent(new Event('change')); }
    }
  }, { bass, energy, beat });

  // Wait until N frames have rendered
  await page.waitForFunction(targetFrames => window.getFrameCount() >= targetFrames, frames, { timeout: 10000 });

  // Grab canvas data URL and save as PNG
  const dataURL = await page.evaluate(() => window.getScreenshotDataURL());
  const base64  = dataURL.replace(/^data:image\/png;base64,/, '');
  fs.writeFileSync(outFile, Buffer.from(base64, 'base64'));

  await browser.close();
  console.log(`Saved: ${outFile}  (frames=${frames}, bass=${bass}, energy=${energy})`);
}

main().catch(err => { console.error(err); process.exit(1); });
