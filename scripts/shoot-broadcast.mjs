// Screenshot a Broadcast-studio demo mid-animation, served from src (CC_SRC=1).
//
// Usage:
//   node scripts/shoot-broadcast.mjs --port 5301 --label "Zone lock" \
//     --at 300,900,1800 --out /tmp/shots/zone [--dark] [--theme Forest] [--full]
//
// Boots its own Vite server against demo/ on --port, scrolls to #broadcast,
// clicks the button whose text matches --label (substring), and saves one PNG
// per --at offset (ms after the click) as <out>-<ms>.png. Board-only crop by
// default; --full captures the whole studio. Console errors are printed.
// --theme picks a board theme by name from the playground's theme picker;
// --dark emulates a dark color scheme AND defaults the board to 'Slate' (the
// demo site has no dark page theme, so the board theme is what changes).
// SHOOT_GL=swiftshader|gpu picks the WebGL backend for the 3D demos.

import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const arg = (name, def) => {
  const i = argv.indexOf(`--${name}`);
  if (i === -1) return def;
  const v = argv[i + 1];
  return v === undefined || v.startsWith('--') ? true : v;
};

const PORT = Number(arg('port', 5390));
const LABEL = String(arg('label', ''));
const AT = String(arg('at', '500,1500')).split(',').map(Number);
const OUT = String(arg('out', path.join(ROOT, 'shots', 'shot')));
const DARK = !!arg('dark', false);
const FULL = !!arg('full', false);
const THEME = arg('theme', DARK ? 'Slate' : null);
const URL = `http://localhost:${PORT}/#broadcast`;

fs.mkdirSync(path.dirname(OUT), { recursive: true });

const server = spawn('npx', ['vite', '--port', String(PORT), '--strictPort'], {
  cwd: path.join(ROOT, 'demo'),
  env: { ...process.env, CC_SRC: '1', CC_NO_HMR: '1' },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let serverLog = '';
server.stdout.on('data', (d) => { serverLog += d; });
server.stderr.on('data', (d) => { serverLog += d; });

const kill = () => { try { server.kill('SIGTERM'); } catch { /* gone */ } };
process.on('exit', kill);

try {
  for (let i = 0; i < 80 && !/Local:/.test(serverLog); i++) await delay(250);
  if (!/Local:/.test(serverLog)) throw new Error(`vite did not start:\n${serverLog}`);

  const { chromium } = await import('playwright');
  const CHROME = process.env.PW_CHROMIUM
    ?? (fs.existsSync('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome') ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : undefined);
  // WebGL: headless Chrome normally gets a GPU context; if not, set
  // SHOOT_GL=swiftshader to force the software rasteriser.
  const glArgs = process.env.SHOOT_GL === 'swiftshader'
    ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
    : process.env.SHOOT_GL === 'gpu' ? ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] : [];
  const browser = await chromium.launch({ ...(CHROME ? { executablePath: CHROME } : {}), args: glArgs });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
    deviceScaleFactor: 2,
    colorScheme: DARK ? 'dark' : 'light',
  });
  page.on('console', (m) => { if (m.type() === 'error') console.log(`[console.error] ${m.text()}`); });
  page.on('pageerror', (e) => console.log(`[pageerror] ${e.message}`));

  await page.goto(URL, { waitUntil: 'networkidle' });
  if (THEME) {
    const pick = page.getByRole('button', { name: new RegExp(`^\\s*${THEME}\\s*$`, 'i') }).first();
    await pick.scrollIntoViewIfNeeded();
    await pick.click();
    await delay(200);
  }
  const section = page.locator('#broadcast');
  await section.scrollIntoViewIfNeeded();
  await delay(400);

  const board = section.locator('[data-broadcast-host]').first().locator('xpath=ancestor::div[@tabindex="-1"][1]');
  if (LABEL) {
    const btn = section.getByRole('button', { name: new RegExp(LABEL.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') }).first();
    await btn.scrollIntoViewIfNeeded();
    // Keep the board in view after scrolling to the button.
    await board.scrollIntoViewIfNeeded();
    const t0 = Date.now();
    await btn.click();
    for (const ms of AT.sort((a, b) => a - b)) {
      const wait = ms - (Date.now() - t0);
      if (wait > 0) await delay(wait);
      const file = `${OUT}-${ms}.png`;
      if (FULL) await section.screenshot({ path: file });
      else {
        // Pad the crop so effects that overflow the board are captured.
        const box = await board.boundingBox();
        await page.screenshot({
          path: file,
          clip: box
            ? { x: Math.max(0, box.x - 40), y: Math.max(0, box.y - 40), width: box.width + 80, height: box.height + 80 }
            : undefined,
        });
      }
      console.log(`saved ${file}`);
    }
  } else {
    await section.screenshot({ path: `${OUT}-idle.png` });
    console.log(`saved ${OUT}-idle.png`);
  }
  await browser.close();
} finally {
  kill();
}
process.exit(0);
