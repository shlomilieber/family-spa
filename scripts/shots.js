// צילומי מסך מקומיים: מגיש את האתר מקומית ומצלם 4 תמונות ל-/workspace/spa-previews/.
// הרצה: scripts/shots.sh   (משתמש ב-playwright-core וב-google-chrome שעל המכונה)
// לא שולח דבר: מייל התור נבנה מ-Code.gs עם נתוני דוגמה ומוצג מקובץ זמני.
'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');
const vm = require('vm');
const { chromium } = require('/workspace/family-spa-redesign/node_modules/playwright-core');

const ROOT = path.join(__dirname, '..');
const OUT = process.env.SHOTS_OUT || '/workspace/spa-previews';
const PORT = Number(process.env.SHOTS_PORT || 8795);
const BASE = 'http://127.0.0.1:' + PORT + '/';
const CHROME = '/usr/bin/google-chrome';

const SHOTS = [
  { file: 'shot-home-desktop.png', url: BASE + 'index.html', ctx: { viewport: { width: 1440, height: 900 } } },
  { file: 'shot-home-mobile.png', url: BASE + 'index.html',
    ctx: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
  { file: 'shot-feedback.png', url: BASE + 'feedback.html', ctx: { viewport: { width: 1440, height: 900 } }, fullPage: true },
  { file: 'shot-booking-email.png', email: true, ctx: { viewport: { width: 720, height: 900 } }, fullPage: true }
];

function bookingEmailHtml() {
  // בונה את מייל התור החדש מתוך Code.gs עם נתוני דוגמה, בלי לשלוח דבר.
  const ctx = {
    Utilities: { formatDate(d, tz, p) {
      const o = {};
      new Intl.DateTimeFormat('en-GB', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
        .formatToParts(d).forEach((x) => { o[x.type] = x.value; });
      return p.replace('yyyy', o.year).replace('MM', o.month).replace('dd', o.day).replace('HH', o.hour).replace('mm', o.minute);
    } },
    Logger: { log() {} }
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'apps-script', 'Code.gs'), 'utf8'), ctx);
  const booking = { code: 'AB23CD', date: '2026-12-22', time: '17:00', treatment: 'עיסוי גוף (row-2)', duration: 15, price: 5,
    name: 'דנה כהן', phone: '050-0000000', email: '', family: '', notes: '' };
  const upcoming = [Object.assign({ cancelled: false }, booking)];
  return ctx.buildScheduleEmail_('new', booking, upcoming,
    { siteName: 'ספאדום', tagline: 'בואו לחוויה משותפת מרגיעה וכיפית' }, '16.12.2026 20:00').htmlBody;
}

function portFree(port) {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.once('error', () => resolve(false));
    s.once('listening', () => s.close(() => resolve(true)));
    s.listen(port, '127.0.0.1');
  });
}

async function waitForServer(server) {
  for (let i = 0; i < 40; i++) {
    if (server.exitCode !== null) throw new Error('the local server exited (code ' + server.exitCode + ')');
    try {
      const r = await fetch(BASE + 'index.html');
      if (r.ok) return;
    } catch (e) { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('the local server did not start on port ' + PORT);
}

(async () => {
  if (!(await portFree(PORT))) throw new Error('port ' + PORT + ' is already in use (set SHOTS_PORT to another port)');
  fs.mkdirSync(OUT, { recursive: true });
  // תוצר ישן של גרסה קודמת של הסקריפט
  fs.rmSync(path.join(OUT, 'shot-booking-email.html'), { force: true });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'spa-shots-'));
  const emailFile = path.join(tmp, 'booking-email.html');
  fs.writeFileSync(emailFile, bookingEmailHtml());

  const server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  let browser;
  const problems = [];
  try {
    await waitForServer(server);
    browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] });
    for (const shot of SHOTS) {
      const page = await browser.newPage(Object.assign({ reducedMotion: 'reduce' }, shot.ctx));
      page.on('pageerror', (err) => problems.push(shot.file + ': page error: ' + err.message));
      page.on('console', (msg) => { if (msg.type() === 'error') console.warn('  console error (' + shot.file + '): ' + msg.text()); });
      await page.goto(shot.email ? 'file://' + emailFile : shot.url, { waitUntil: 'networkidle' });
      await page.waitForTimeout(1500);
      const file = path.join(OUT, shot.file);
      await page.screenshot({ path: file, fullPage: !!shot.fullPage });
      await page.close();
      console.log(file);
    }
  } finally {
    if (browser) await browser.close();
    server.kill();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  if (problems.length) throw new Error(problems.join('\n'));
})().catch((e) => { console.error('shots failed: ' + (e && e.message ? e.message : e)); process.exit(1); });
