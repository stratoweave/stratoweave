// Makes the screenshots and the clip of the Fleet Manager guide, in
// docs/images/fleet-manager, from a fresh `just demo-big`. It runs the
// demo's campaign through the europe window, so start the demo again before
// each run. Start it while the demo's asia and americas windows are closed,
// between 09:00 and 13:30 UTC or between 20:00 and 02:30 UTC, so that the
// europe window runs alone, as the captions say. `just docs-captures` runs
// it. The clip needs ffmpeg with libx264: on the PATH, or in FFMPEG.
//
// `just docs-captures pages` makes only the captures that need no run, from
// any demo-big, in about a minute.

import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const API = process.env.FLEETMGR_API ?? 'http://127.0.0.1:18200';
const AUTH = process.env.FLEETMGR_AUTH ?? 'admin:admin';
const FFMPEG = process.env.FFMPEG ?? 'ffmpeg';
const OUT = fileURLToPath(new URL('../../docs/images/fleet-manager/', import.meta.url));
const CAMPAIGN = 'fleet-upgrade';
const CAMPAIGN_PATH = `software:software/upgrade-campaign=${CAMPAIGN}`;
const PAGES_ONLY = process.argv[2] === 'pages';
if (process.argv.length > 2 && !(PAGES_ONLY && process.argv.length === 3)) {
  throw new Error('Usage: just docs-captures [pages]');
}
// The first demo device to fail: it loses its BGP session on the new
// release and rolls back.
const ROLLS_BACK = 'cpe-0005';
const FRAME_EVERY_MS = 12_000;
const CLIP_SECONDS = 20;
const CLIP_WIDTH = 1600;
const VIEWPORT = { width: 1280, height: 800 };
// Screen pixels per CSS pixel, as on a HiDPI screen.
const SCALE = 2;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function readData(path) {
  const url = `${API}/restconf/data/${path}`;
  const res = await fetch(url, {
    redirect: 'error',
    headers: {
      Accept: 'application/yang-data+json',
      Authorization: `Basic ${Buffer.from(AUTH).toString('base64')}`
    }
  });
  if (!res.ok) throw new Error(`GET ${url}: ${res.status} ${res.statusText}`);
  return res.json();
}

const campaignData = (path) => readData(`${CAMPAIGN_PATH}/${path}`);
const campaignState = async () => (await campaignData('state'))['software:state'];

// FLEETMGR_API can point at a different server. Check configured members,
// including any that have not yet reported a status, before capturing or running.
async function requireDemo() {
  const fleet = await readData(
    'fleetmgr:fleet?content=config&fields=device(name;address;extra-adapter;mock(enabled;software/failure))'
  );
  const devices = fleet['fleetmgr:fleet']?.device ?? [];
  const mocks = new Map(devices.map((d) => [d.name, d]));
  if (
    mocks.size !== 1000 ||
    devices.some((d) => d.mock?.enabled !== true || d.address?.length || d['extra-adapter']?.length) ||
    mocks.get(ROLLS_BACK)?.mock?.software?.failure !== 'bgp-lost'
  ) {
    throw new Error(`Expected the 1000 mock devices of just demo-big at ${API}`);
  }
  const data = await readData(`${CAMPAIGN_PATH}?fields=name;admin-state;device/name;state/run-since`);
  const campaign = data['software:upgrade-campaign']?.[0];
  const members = campaign?.device ?? [];
  if (
    campaign?.name !== CAMPAIGN ||
    members.length !== 800 ||
    members.some((d) => !mocks.has(d.name)) ||
    !members.some((d) => d.name === ROLLS_BACK)
  ) {
    throw new Error(`Expected the 800 mock members of ${CAMPAIGN} at ${API}`);
  }
  if (!PAGES_ONLY && (campaign['admin-state'] === 'run' || campaign.state?.['run-since'] !== undefined)) {
    throw new Error(`${CAMPAIGN} has run already: start the demo again`);
  }
}

async function until(what, test, minutes) {
  const end = Date.now() + minutes * 60_000;
  while (!(await test())) {
    if (Date.now() > end) throw new Error(`Gave up waiting for ${what} after ${minutes} min`);
    await sleep(1000);
  }
}

// No hover, focus ring or scroll in a capture.
async function settle(page) {
  await page.mouse.move(VIEWPORT.width - 1, VIEWPORT.height - 1);
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    document.querySelector('.app-content')?.scrollTo(0, 0);
  });
  await sleep(500);
}

// The box from the top of first to the bottom of last, with a margin. The
// page scrolls inside .app-content, so the viewport grows to show it all.
async function region(page, first, last) {
  const box = async () => {
    const a = await first.boundingBox();
    const b = await last.boundingBox();
    const x = Math.min(a.x, b.x) - 16;
    const right = Math.max(a.x + a.width, b.x + b.width) + 16;
    return { x, y: a.y - 16, width: right - x, height: b.y + b.height + 32 - a.y };
  };
  let clip = await box();
  if (clip.y + clip.height > page.viewportSize().height) {
    await page.setViewportSize({ width: VIEWPORT.width, height: Math.ceil(clip.y + clip.height) });
    await settle(page);
    clip = await box();
  }
  return clip;
}

async function capture(page, file, first, last) {
  await settle(page);
  const clip = await region(page, first, last);
  await page.screenshot({ path: join(OUT, file), clip, animations: 'disabled' });
  await page.setViewportSize(VIEWPORT);
  console.log(`wrote ${file}`);
}

function ffmpeg(args) {
  const run = spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: 'inherit' });
  if (run.error) throw run.error;
  if (run.status !== 0) throw new Error(`ffmpeg exited with ${run.status}`);
}

await requireDemo();
const hasFfmpeg = !spawnSync(FFMPEG, ['-version']).error;
if (!hasFfmpeg && !PAGES_ONLY) console.log(`No ${FFMPEG}: no clip this time.`);

// The captures that need no run. Nothing is saved.
async function capturePages() {
  const p = await context.newPage();
  const header = p.locator('.page-header');

  // The Add device form, filled in, above the first rows of the fleet.
  await p.goto(`${API}/devices`);
  const sixth = p.getByRole('row', { name: /cpe-0006/ });
  await sixth.waitFor();
  await header.getByRole('button', { name: 'Add device', exact: true }).click();
  const form = p.locator('section.editor-card');
  await form.getByLabel(/^Name\b/).fill('edge-01');
  await form.getByLabel('Management address', { exact: true }).fill('192.0.2.10');
  await form.getByLabel(/^Username\b/).fill('netadmin');
  await form.getByLabel('Password', { exact: true }).fill('change-me');
  await capture(p, 'devices-add.png', header, sixth);

  // A folder of the image list, under the URL base.
  await p.goto(`${API}/images`);
  const drive = p.locator('section.drive');
  await drive.getByText('c8000v', { exact: true }).click();
  await drive.getByText('c8000v-universalk9.17.18.03a.SPA.bin', { exact: true }).waitFor();
  await capture(p, 'images-list.png', header, drive);

  // A new image in that folder, before its upload.
  await p.locator('input[type=file]').first().setInputFiles({
    name: 'c8000v-universalk9.17.18.04.SPA.bin',
    mimeType: 'application/octet-stream',
    buffer: Buffer.alloc(1024)
  });
  await p.waitForURL(/\/images\/new/);
  await p.getByRole('button', { name: /^Copy models from/ }).click();
  await capture(p, 'images-upload.png', header, p.locator('section.card').first());

  // A schedule and its week, without the list of windows under it.
  await p.goto(`${API}/schedules/americas`);
  await p.locator('.cal').waitFor();
  await capture(p, 'schedule-editor.png', header, p.locator('.cal'));

  // The redundancy group that the demo upgrades one at a time.
  await p.goto(`${API}/groups/hub`);
  await p.getByRole('row', { name: /cpe-0005/ }).waitFor();
  await capture(p, 'group-hub.png', header, p.locator('section.card').last());

  // The Choose images step of a new campaign, for the devices in no campaign.
  await p.goto(`${API}/campaigns/new`);
  await p.getByRole('button', { name: /^Select all/ }).click();
  await p.getByRole('button', { name: /^Next: images/ }).click();
  await p.getByRole('button', { name: /^Next: configure/ }).waitFor();
  const images = p.locator('section.card').first();
  await images.locator('select').first().waitFor();
  if ((await images.getByText('Release not reported').count()) > 0) {
    throw new Error('The demo devices have not reported their releases yet: try again in a minute');
  }
  // The bar under the step sticks to the bottom of the view: show it in its
  // place under the card instead.
  await p.addStyleTag({ content: '.step-bar { position: static !important; }' });
  await capture(p, 'new-campaign-images.png', p.locator('ol.steps'), p.locator('.step-bar'));

  // The settings of the campaign, with Prepare ahead on.
  await p.goto(`${API}/campaigns/${CAMPAIGN}`);
  await p.getByRole('button', { name: 'Schedule, pace and limits' }).click();
  await p.getByLabel('Prepare ahead', { exact: true }).check();
  const settings = p.locator('section.card', { has: p.getByRole('button', { name: 'Schedule, pace and limits' }) });
  await capture(p, 'campaign-settings.png', settings, settings);

  await p.goto(`${API}/users`);
  await p.getByRole('row', { name: /viewer/ }).waitFor();
  await capture(p, 'users.png', header, p.locator('section.card').first());
  await p.close();
}

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: VIEWPORT,
  deviceScaleFactor: SCALE,
  timezoneId: 'UTC',
  locale: 'en-GB',
  colorScheme: 'dark',
  reducedMotion: 'reduce'
});
const page = await context.newPage();
const [user, password] = AUTH.split(':');
await page.goto(API);
await page.locator('#login-name').fill(user);
await page.locator('#login-password').fill(password);
await page.getByRole('button', { name: 'Log in' }).click();
await page.waitForURL((url) => !url.pathname.startsWith('/login'));

if (PAGES_ONLY) {
  await capturePages();
  await browser.close();
  process.exit(0);
}

await until(
  'every device to read its release',
  async () => {
    const s = await campaignState();
    const rows = s['device-status'] ?? [];
    return rows.length === s.total && rows.every((r) => r.status === 'upgrade-needed' || r.status === 'up-to-date');
  },
  3
);

// The plan, before the run.
await page.goto(`${API}/campaigns/${CAMPAIGN}`);
const header = page.locator('.page-header');
const plan = page.locator('section.card', { has: page.getByRole('heading', { name: 'Plan', exact: true }) });
await header.getByText(/ placed in \d+ windows?/).waitFor();
await capture(page, 'campaign-plan.png', header, plan);

await capturePages();

// Run.
await page.goto(`${API}/campaigns/${CAMPAIGN}`);
await plan.waitFor();
await page.locator('.page-actions').getByRole('button', { name: 'Run', exact: true }).click();
await requireDemo();
await page.locator('dialog[open]').getByRole('button', { name: 'Run', exact: true }).click();
await until('the campaign to run', async () => (await campaignState())['run-since'] !== undefined, 1);

// The rolled back device, captured as soon as it rolls back, while the
// first page records the run.
const memberPage = (async () => {
  await until(
    `${ROLLS_BACK} to roll back`,
    async () => {
      const s = await campaignData(`state/device-status=${ROLLS_BACK}`);
      return s['software:device-status'][0].status === 'rolled-back';
    },
    60
  );
  const member = await context.newPage();
  await member.goto(`${API}/campaigns/${CAMPAIGN}/devices/${ROLLS_BACK}`);
  const card = member.locator('section.card.run');
  await card.getByText('rolled back', { exact: true }).filter({ visible: true }).first().waitFor();
  await capture(member, 'member-rolled-back.png', member.locator('.page-header'), card);
  await member.close();
})();
// Its error, if any, comes at the await below.
memberPage.catch(() => {});

// A frame every few seconds until no device has upgraded for a minute, made
// into a time-lapse of the header and the plan. That is the end of the
// europe window: the other windows open at their local midnight. The poster
// is the last frame.
async function recordRun(frames) {
  // The plan's height changes during the run. The frames leave room for
  // it, with the cards below the plan hidden, and are cut to the lowest
  // the plan got.
  await plan.evaluate((el) => (el.dataset.docsCapture = ''));
  await page.addStyleTag({ content: '[data-docs-capture] ~ * { visibility: hidden; }' });
  await settle(page);
  const box = await region(page, header, plan);
  const clip = { ...box, height: Math.ceil(box.height + 160) };
  await page.setViewportSize({ width: VIEWPORT.width, height: Math.ceil(clip.y + clip.height) });
  const frame = (n) => join(frames, `${String(n).padStart(5, '0')}.png`);
  let bottom = 0;
  let count = 0;
  let started = false;
  let idle = 0;
  while (idle * FRAME_EVERY_MS < 60_000) {
    count += 1;
    await page.screenshot({ path: frame(count), clip, animations: 'disabled' });
    const b = await plan.boundingBox();
    bottom = Math.max(bottom, b.y + b.height);
    const busy = ((await campaignState())['in-progress'] ?? 0) > 0;
    started ||= busy;
    idle = started && !busy ? idle + 1 : 0;
    await sleep(FRAME_EVERY_MS);
  }
  const height = Math.min(clip.height, Math.ceil(bottom + 16 - clip.y));
  await page.screenshot({ path: join(OUT, 'campaign-run.png'), clip: { ...clip, height }, animations: 'disabled' });
  const rate = Math.min(30, Math.max(6, Math.round(count / CLIP_SECONDS)));
  const cut = `crop=iw:${height * SCALE}:0:0,scale='min(${CLIP_WIDTH},iw)':-2,setsar=1`;
  ffmpeg(['-framerate', `${rate}`, '-i', join(frames, '%05d.png'), '-vf', cut, '-c:v', 'libx264',
    '-preset', 'veryslow', '-crf', '30', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an',
    join(OUT, 'campaign-run.mp4')]);
  console.log(`wrote campaign-run.mp4 (${count} frames, ${rate} a second) and campaign-run.png`);
}

const frames = mkdtempSync(join(tmpdir(), 'docs-captures-'));
try {
  if (hasFfmpeg) await recordRun(frames);
  await memberPage;
} finally {
  rmSync(frames, { recursive: true, force: true });
  await browser.close();
}
