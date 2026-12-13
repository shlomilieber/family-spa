/* בדיקות למייל ההתראות שב-apps-script/Code.gs. הרצה: node tests/email-builder.test.js
 * טוען את Code.gs בתוך vm עם תחליפים לשירותי Apps Script, בלי תלויות חיצוניות.
 * כותב תצוגה מקדימה ל-/workspace/spa-e2e/email-preview.html (או לנתיב ב-EMAIL_PREVIEW_DIR).
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const CODE_PATH = path.join(__dirname, '..', 'apps-script', 'Code.gs');

function pad(n) {
  return (n < 10 ? '0' : '') + n;
}

function makeContext() {
  const sent = [];
  const logs = [];
  const props = {};
  const ctx = {
    console,
    sent,
    logs,
    props,
    Utilities: {
      formatDate(date, tz, pattern) {
        const parts = {};
        new Intl.DateTimeFormat('en-GB', {
          timeZone: tz,
          year: 'numeric', month: '2-digit', day: '2-digit',
          hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
        }).formatToParts(date).forEach((p) => { parts[p.type] = p.value; });
        return pattern
          .replace('yyyy', parts.year).replace('MM', parts.month).replace('dd', parts.day)
          .replace('HH', parts.hour).replace('mm', parts.minute);
      }
    },
    MailApp: { sendEmail(msg) { sent.push(msg); } },
    Logger: { log(m) { logs.push(String(m)); } },
    LockService: { getScriptLock() { return { tryLock() { return true; }, releaseLock() {} }; } },
    PropertiesService: { getScriptProperties() { return { getProperty(k) { return props[k] || null; } }; } },
    ContentService: { createTextOutput(t) { return { setMimeType() { return t; } }; }, MimeType: { JSON: 'json' } },
    SpreadsheetApp: { openById() { throw new Error('no sheet in tests'); } }
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(CODE_PATH, 'utf8'), ctx, { filename: 'Code.gs' });
  return ctx;
}

const G = makeContext();

// ---------- תאריך עברי (חשבון בלבד) ----------
assert.strictEqual(G.hebrewDate_('2027-01-03').full, 'כ״ד טבת תשפ״ז');
const knownHebrew = {
  '2026-09-12': 'א׳ תשרי תשפ״ז',
  '2026-12-05': 'כ״ה כסלו תשפ״ז',
  '2026-12-13': 'ג׳ טבת תשפ״ז',
  '2027-01-08': 'כ״ט טבת תשפ״ז',
  '2027-01-09': 'א׳ שבט תשפ״ז',
  '2027-02-07': 'ל׳ שבט תשפ״ז',
  '2027-02-08': 'א׳ אדר א׳ תשפ״ז',
  '2027-03-23': 'י״ד אדר ב׳ תשפ״ז',
  '2027-04-22': 'ט״ו ניסן תשפ״ז',
  '2027-10-02': 'א׳ תשרי תשפ״ח',
  '2026-03-03': 'י״ד אדר תשפ״ו',
  '2023-09-16': 'א׳ תשרי תשפ״ד',
  '2000-01-01': 'כ״ג טבת תש״ס'
};
for (const [iso, want] of Object.entries(knownHebrew)) {
  assert.strictEqual(G.hebrewDate_(iso).full, want, `hebrewDate_(${iso})`);
}
assert.strictEqual(G.hebrewDate_('2027-02-30'), null);
assert.strictEqual(G.hebrewDate_(''), null);
assert.strictEqual(G.hebrewGematria_(15), 'ט״ו');
assert.strictEqual(G.hebrewGematria_(5787), 'תשפ״ז');

// השוואה ללוח העברי של Intl ב-Node (ICU מלא), על פני 30 שנה
(function crossCheck() {
  let fmt;
  try {
    fmt = new Intl.DateTimeFormat('en-u-ca-hebrew', { day: 'numeric', month: 'numeric', year: 'numeric', timeZone: 'UTC' });
    fmt.formatToParts(new Date());
  } catch (e) {
    console.log('  (Intl hebrew calendar not available — skipping cross-check)');
    return;
  }
  let checked = 0;
  let prev = null;
  for (let t = Date.UTC(2010, 0, 1); t <= Date.UTC(2040, 0, 1); t += 86400000) {
    const iso = new Date(t).toISOString().slice(0, 10);
    const ours = G.hebrewDate_(iso);
    const p = {};
    fmt.formatToParts(new Date(t)).forEach((x) => { p[x.type] = x.value; });
    assert.strictEqual(ours.day, parseInt(p.day, 10), `day ${iso}`);
    assert.strictEqual(ours.year, parseInt(p.year, 10), `year ${iso}`);
    if (prev) {
      assert.ok(ours.day === prev.day + 1 || (ours.day === 1 && (prev.day === 29 || prev.day === 30)), `continuity ${iso}`);
    }
    prev = ours;
    checked++;
  }
  console.log(`  hebrew date matches Intl for ${checked} days (2010–2040)`);
})();

// ---------- נמענים ----------
assert.deepStrictEqual(
  Array.from(G.parseEmailList_(' a@x.com, B@x.com;b@X.com\nc@y.org  d@z.co.il ;; not-an-email , <e@w.net>')),
  ['a@x.com', 'B@x.com', 'c@y.org', 'd@z.co.il', 'e@w.net']
);
assert.deepStrictEqual(Array.from(G.parseEmailList_('')), []);
assert.deepStrictEqual(Array.from(G.parseEmailList_(null)), []);
G.props.NOTIFY_EMAILS = 'prop1@x.com, prop2@x.com, PROP1@x.com';
assert.deepStrictEqual(Array.from(G.notifyRecipients_({ notifyEmails: [] })), ['prop1@x.com', 'prop2@x.com']);
assert.deepStrictEqual(Array.from(G.notifyRecipients_({})), ['prop1@x.com', 'prop2@x.com']);
assert.deepStrictEqual(Array.from(G.notifyRecipients_({ notifyEmails: ['sheet@x.com'] })), ['sheet@x.com']);
delete G.props.NOTIFY_EMAILS;
assert.deepStrictEqual(Array.from(G.notifyRecipients_({ notifyEmails: [] })), []);

// readSettings_ קורא «מיילים להתראות» וגם כינויים
function fakeSettingsSheet(rows) {
  const values = [['מפתח', 'ערך']].concat(rows);
  return {
    getName() { return 'הגדרות'; },
    getDataRange() { return { getValues() { return values; }, getDisplayValues() { return values.map((r) => r.map(String)); } }; }
  };
}
function fakeSs(rows) {
  return { getSheets() { return [fakeSettingsSheet(rows)]; } };
}
let s = G.readSettings_(fakeSs([['שם הספא', 'ספא בית'], ['מיילים להתראות', 'a@x.com,\nb@x.com; A@X.com bad']]));
assert.deepStrictEqual(Array.from(s.notifyEmails), ['a@x.com', 'b@x.com']);
s = G.readSettings_(fakeSs([['notify_emails', 'z@x.com']]));
assert.deepStrictEqual(Array.from(s.notifyEmails), ['z@x.com']);
s = G.readSettings_(fakeSs([['מיילים להתראה', 'q@x.com']]));
assert.deepStrictEqual(Array.from(s.notifyEmails), ['q@x.com']);
s = G.readSettings_(fakeSs([['שם הספא', 'ספא בית']]));
assert.deepStrictEqual(Array.from(s.notifyEmails), []);

// catalog_ לא חושף את הכתובות
(function catalogPrivacy() {
  const C = makeContext();
  C.loadCore_ = () => ({
    ss: {},
    settings: Object.assign(C.readSettings_(fakeSs([['מיילים להתראות', 'secret@x.com']])), { siteName: 'ספא' }),
    treatments: [],
    hours: [],
    blocked: []
  });
  C.loadPhotos_ = () => ({ map: null, files: [] });
  C.readBlocked_ = () => [];
  C.readGallery_ = () => [];
  const out = C.catalog_();
  assert.ok(out.ok);
  assert.ok(!('notifyEmails' in out.settings), 'notifyEmails must not be in catalog');
  assert.ok(JSON.stringify(out).indexOf('secret@x.com') === -1, 'notify email leaked to catalog');
  assert.strictEqual(out.settings.daysAhead, 365);
})();

// ---------- בניית המייל ----------
const settings = {
  siteName: 'הספא של <אמא> & הבנות',
  tagline: 'רגע של שקט "בבית"',
  heroImage: ''
};
const newBooking = {
  code: 'NEW234',
  date: '2027-01-03',
  time: '10:00',
  treatment: 'עיסוי שוודי (massage)',
  duration: 60,
  name: 'דנה <b>"הכי"</b> & כהן',
  phone: '050-123 4567',
  email: 'dana@example.com',
  notes: 'רגישות לשמן <לבנדר>\nמעדיפה מוזיקה שקטה'
};
const upcoming = [
  // לא ממוין בכוונה
  { code: 'OLD777', date: '2027-01-10', time: '16:30', treatment: 'פדיקור', duration: 45, name: 'נועה', phone: '+972 52-765-4321', notes: '', cancelled: false },
  Object.assign({ cancelled: false }, newBooking),
  { code: 'OLD555', date: '2027-01-03', time: '08:30', treatment: 'טיפול פנים', duration: 90, name: 'מיכל', phone: '', notes: 'הגעה עם תינוקת', cancelled: false }
];
const now = new Date(Date.UTC(2026, 11, 13, 9, 15));
const mail = G.buildScheduleEmail_('new', newBooking, upcoming, settings, now);

assert.strictEqual(mail.subject, '✨ תור חדש ב-הספא של <אמא> & הבנות — לוח התורים המעודכן');
assert.ok(!/[\r\n]/.test(mail.subject));
const html = mail.htmlBody;
assert.ok(html.indexOf('<html dir="rtl" lang="he">') !== -1);
assert.ok(html.indexOf('✨ נקבע תור חדש!') !== -1);
assert.ok(html.indexOf('לוח התורים הקרובים המעודכן') !== -1);
assert.ok(html.indexOf('סה״כ 3 תורים קרובים מאושרים') !== -1);
// בריחת HTML
assert.ok(html.indexOf('<b>"הכי"</b>') === -1, 'raw name must not appear in HTML');
assert.ok(html.indexOf('דנה &lt;b&gt;&quot;הכי&quot;&lt;/b&gt; &amp; כהן') !== -1, 'escaped name present');
assert.ok(html.indexOf('הספא של &lt;אמא&gt; &amp; הבנות') !== -1, 'escaped siteName present');
assert.ok(html.indexOf('<אמא>') === -1);
assert.ok(html.indexOf('רגע של שקט &quot;בבית&quot;') !== -1, 'escaped tagline');
assert.ok(html.indexOf('רגישות לשמן &lt;לבנדר&gt;<br>מעדיפה מוזיקה שקטה') !== -1, 'escaped multiline notes');
// טלפון
assert.ok(html.indexOf('href="tel:0501234567"') !== -1, 'tel link');
assert.ok(html.indexOf('href="tel:+972527654321"') !== -1, 'intl tel link');
assert.strictEqual(G.telHref_('050-1234567<script>'), 'tel:0501234567');
assert.strictEqual(G.telHref_('12'), '');
// תאריכים וכותרות יום
assert.ok(html.indexOf('יום ראשון, 03.01.2027') !== -1, 'weekday + gregorian heading');
assert.ok(html.indexOf('כ״ד טבת תשפ״ז') !== -1, 'hebrew date');
assert.strictEqual(G.dayHeading_('2027-01-03'), 'יום ראשון, 03.01.2027 · כ״ד טבת תשפ״ז');
assert.ok(html.indexOf('יום ראשון, 10.01.2027') !== -1);
// מיון: 08:30 לפני 10:00 לפני 10.01
const listStart = html.indexOf('לוח התורים הקרובים המעודכן');
const iEarly = html.indexOf('טיפול פנים', listStart);
const iNew = html.indexOf('>עיסוי שוודי', listStart);
const iLater = html.indexOf('פדיקור', listStart);
assert.ok(iEarly > 0 && iNew > iEarly && iLater > iNew, 'chronological order');
assert.ok(html.indexOf('(massage)') === -1, 'technical treatment id hidden');
// תג «חדש» פעם אחת, בשורת התור החדש
assert.strictEqual((html.match(/>חדש<\/span>/g) || []).length, 1);
const badgeAt = html.indexOf('>חדש</span>');
assert.ok(badgeAt > iNew && badgeAt < iLater, 'badge on the new row');
// משך ושעת סיום
assert.ok(html.indexOf('60 דק׳') !== -1 && html.indexOf('90 דק׳') !== -1);
assert.ok(html.indexOf('עד <span dir="ltr">11:00</span>') !== -1, 'end time');
assert.ok(html.indexOf('10:00–11:00') !== -1, 'time range in banner');
// כותרת עם תמונה ושכבה
const hero = 'https://shlomilieber.github.io/family-spa/assets/images/email-hero.jpg';
assert.ok(html.indexOf('background="' + hero + '"') !== -1);
assert.ok(html.indexOf("background-image:url('" + hero + "')") !== -1);
assert.ok(html.indexOf('background-color:#2b2723') !== -1);
assert.ok(/rgba\(\d+,\d+,\d+,0\.\d+\)/.test(html), 'overlay rgba');
assert.ok(html.indexOf('https://shlomilieber.github.io/family-spa/') !== -1, 'footer site link');
assert.ok(html.indexOf('docs.google.com/spreadsheets') === -1, 'no sheet link');
assert.ok(html.indexOf('<script') === -1);
assert.ok(html.indexOf('אין כרגע תורים קרובים ביומן') === -1);
// טקסט פשוט
assert.ok(mail.body.indexOf('✨ נקבע תור חדש!') !== -1);
assert.ok(mail.body.indexOf('כ״ד טבת תשפ״ז') !== -1);
assert.ok(mail.body.indexOf('סה״כ 3 תורים קרובים מאושרים') !== -1);
assert.ok(mail.body.indexOf('[חדש]') !== -1);
assert.ok(mail.body.indexOf('050-123 4567') !== -1);
assert.ok(mail.body.indexOf('docs.google.com') === -1);

// תמונת כותרת מהגדרות
assert.strictEqual(G.emailHeroUrl_({ heroImage: 'https://example.com/a.jpg' }), 'https://example.com/a.jpg');
assert.strictEqual(G.emailHeroUrl_({ heroImage: 'images/a.jpg' }), hero);
assert.strictEqual(G.emailHeroUrl_({ heroImage: "https://x.com/a.jpg');x:url('" }), hero);
assert.strictEqual(
  G.emailHeroUrl_({ heroImage: 'https://drive.google.com/file/d/ABCDEFGHIJKL123/view?usp=sharing' }),
  'https://lh3.googleusercontent.com/d/ABCDEFGHIJKL123=w1600'
);

// ביטול עם 0 תורים קרובים, ושם ספא ריק
const cancelMail = G.buildScheduleEmail_(
  'cancel',
  { code: 'OLD555', date: '2027-01-03', time: '08:30', treatment: 'טיפול פנים', duration: 90, name: 'מיכל', phone: '', notes: '' },
  [],
  { siteName: '  ', tagline: '' },
  '13.12.2026 11:15'
);
assert.strictEqual(cancelMail.subject, '❌ בוטל תור ב-ספא משפחתי — לוח התורים המעודכן');
assert.ok(cancelMail.htmlBody.indexOf('❌ תור בוטל') !== -1);
assert.ok(cancelMail.htmlBody.indexOf('אין כרגע תורים קרובים ביומן') !== -1);
assert.ok(cancelMail.htmlBody.indexOf('סה״כ 0 תורים קרובים מאושרים') !== -1);
assert.ok(cancelMail.htmlBody.indexOf('לוח התורים המעודכן') !== -1, 'default subtitle');
assert.ok(cancelMail.htmlBody.indexOf('>חדש</span>') === -1);
assert.ok(cancelMail.htmlBody.indexOf('#f7e9e4') !== -1, 'rose banner for cancel');
assert.ok(cancelMail.body.indexOf('אין כרגע תורים קרובים ביומן') !== -1);
assert.ok(cancelMail.body.indexOf('13.12.2026 11:15') !== -1);
// שורות חדשות בשם הספא לא נכנסות לנושא
assert.ok(!/[\r\n]/.test(G.buildScheduleEmail_('new', newBooking, [], { siteName: 'א\r\nב' }, '').subject));

// upcomingBookings_: מהיום, בלי מבוטלים, ממוין
const up = G.upcomingBookings_(
  [
    { code: 'A', date: '2026-12-12', time: '10:00', cancelled: false },
    { code: 'B', date: '2026-12-13', time: '18:00', cancelled: false },
    { code: 'C', date: '2026-12-13', time: '07:00', cancelled: false },
    { code: 'D', date: '2026-12-20', time: '09:00', cancelled: true },
    { code: 'E', date: '', time: '09:00', cancelled: false },
    { code: 'F', date: '2027-03-01', time: '09:00', cancelled: false }
  ],
  '2026-12-13'
);
assert.deepStrictEqual(Array.from(up, (b) => b.code), ['C', 'B', 'F']);

// ---------- זרימה מלאה: notify_ אחרי book_/cancel_ ----------
(function flows() {
  const C = makeContext();
  let sheetBookings = [
    { code: 'OLD555', date: '2027-01-03', time: '08:30', treatment: 'טיפול פנים', duration: 90, name: 'מיכל', phone: '', notes: '', cancelled: false },
    { code: 'GONE22', date: '2027-01-05', time: '12:00', treatment: 'מניקור', duration: 30, name: 'רות', phone: '', notes: '', cancelled: true }
  ];
  let lockHeld = false;
  C.LockService.getScriptLock = () => ({ tryLock() { lockHeld = true; return true; }, releaseLock() { lockHeld = false; } });
  C.openSpreadsheet_ = () => ({});
  C.readSettings_ = () => ({ siteName: 'ספא', tagline: '', slotMinutes: 30, notifyEmails: ['a@x.com', 'b@x.com'] });
  C.bookingsSheet_ = () => ({});
  C.readBookings_ = () => {
    assert.ok(!lockHeld, 'mail is built after the lock is released');
    return sheetBookings.slice();
  };
  C.todayIso_ = () => '2026-12-13';
  C.createBooking_ = () => {
    sheetBookings.push({ code: 'NEW234', date: '2027-01-03', time: '10:00', treatment: 'עיסוי (massage)', duration: 60, name: 'דנה', phone: '0501234567', notes: '', cancelled: false });
    return { ok: true, booking: { code: 'NEW234' }, mail: { code: 'NEW234', date: '2027-01-03', time: '10:00', treatment: 'עיסוי (massage)', duration: 60, name: 'דנה', phone: '0501234567', email: 'dana@example.com', notes: '' } };
  };
  const res = C.book_({});
  assert.ok(res.ok && !('mail' in res), 'book response intact, mail stripped');
  assert.strictEqual(C.sent.length, 1);
  const msg = C.sent[0];
  assert.strictEqual(msg.to, 'a@x.com,b@x.com');
  assert.strictEqual(msg.name, 'ספא');
  assert.strictEqual(msg.replyTo, 'dana@example.com');
  assert.strictEqual(msg.subject, '✨ תור חדש ב-ספא — לוח התורים המעודכן');
  assert.ok(msg.htmlBody.indexOf('סה״כ 2 תורים קרובים מאושרים') !== -1);
  assert.ok(msg.htmlBody.indexOf('רות') === -1, 'cancelled booking not listed');
  assert.ok(msg.body && msg.htmlBody);

  // ביטול: התור המבוטל לא בלוח
  C.cancelLocked_ = (code) => {
    sheetBookings = sheetBookings.map((b) => (b.code === code ? Object.assign({}, b, { cancelled: true }) : b));
    return { ok: true, booking: { code }, mail: { code, date: '2027-01-03', time: '10:00', treatment: 'עיסוי (massage)', duration: 60, name: 'דנה', phone: '0501234567', notes: '' } };
  };
  const res2 = C.cancel_({ code: 'NEW234' });
  assert.ok(res2.ok && !('mail' in res2));
  assert.strictEqual(C.sent.length, 2);
  assert.strictEqual(C.sent[1].subject, '❌ בוטל תור ב-ספא — לוח התורים המעודכן');
  assert.ok(C.sent[1].htmlBody.indexOf('סה״כ תור 1 קרוב מאושר') !== -1);
  assert.ok(C.sent[1].htmlBody.indexOf('❌ תור בוטל') !== -1);

  // כשל בשליחה לא מפיל את ההזמנה
  C.MailApp.sendEmail = () => { throw new Error('quota'); };
  const res3 = C.book_({});
  assert.ok(res3.ok, 'booking still ok when mail fails');
  assert.ok(C.logs.some((l) => l.indexOf('mail failed') !== -1));

  // אין נמענים: אין שליחה
  C.MailApp.sendEmail = (m) => C.sent.push(m);
  C.readSettings_ = () => ({ siteName: 'ספא', slotMinutes: 30, notifyEmails: [] });
  const before = C.sent.length;
  C.book_({});
  assert.strictEqual(C.sent.length, before);
  // ... אבל עם NOTIFY_EMAILS כגיבוי — יש
  C.props.NOTIFY_EMAILS = 'fallback@x.com';
  C.book_({});
  assert.strictEqual(C.sent.length, before + 1);
  assert.strictEqual(C.sent[C.sent.length - 1].to, 'fallback@x.com');
})();

// ---------- תצוגה מקדימה ----------
const previewDir = process.env.EMAIL_PREVIEW_DIR || '/workspace/spa-e2e';
try {
  fs.mkdirSync(previewDir, { recursive: true });
  fs.writeFileSync(path.join(previewDir, 'email-preview.html'), mail.htmlBody);
  fs.writeFileSync(path.join(previewDir, 'email-preview-cancel.html'), cancelMail.htmlBody);
  fs.writeFileSync(path.join(previewDir, 'email-preview.txt'), mail.subject + '\n\n' + mail.body);
  console.log('  preview written to ' + path.join(previewDir, 'email-preview.html'));
} catch (err) {
  console.log('  (preview not written: ' + err.message + ')');
}

console.log('email-builder: all checks passed');
