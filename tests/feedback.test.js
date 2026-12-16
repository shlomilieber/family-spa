/* בדיקות לשם המטפלת, למזהי row-N, ללוגו בגלריה ולטופס המשוב ב-apps-script/Code.gs.
 * הרצה: node tests/feedback.test.js
 * טוען את Code.gs בתוך vm עם גיליון מדומה (SpreadsheetApp), Drive, MailApp ו-PropertiesService מדומים.
 * כותב תצוגה מקדימה של מייל המשוב ל-/workspace/spa-e2e/feedback-email-preview.html (או לנתיב ב-EMAIL_PREVIEW_DIR).
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const CODE_PATH = path.join(__dirname, '..', 'apps-script', 'Code.gs');
const SECRET_EMAILS = 'family.one@example.com, family.two@example.com';
const LOGO_ID = '1bUSd9gr9_MCSxnNvkp_KY-DSqlyq4VFC';

function isoPlus(days) {
  const d = new Date(Date.now() + days * 86400000);
  return d.toISOString().slice(0, 10);
}
const FUTURE = isoPlus(20);

/* ---------- גיליון מדומה ---------- */
function makeSheet(name, rows) {
  const data = rows.map((r) => r.slice());
  const formats = {};
  function width() { return data.reduce((m, r) => Math.max(m, r.length), 0); }
  function ensure(r, c) {
    while (data.length < r) data.push([]);
    for (const row of data) while (row.length < Math.max(c, width())) row.push('');
  }
  return {
    data,
    formats,
    getName() { return name; },
    getLastRow() {
      for (let i = data.length - 1; i >= 0; i--) if (data[i].some((v) => String(v).trim() !== '')) return i + 1;
      return 0;
    },
    getDataRange() {
      const w = width();
      const vals = data.map((r) => { const x = r.slice(); while (x.length < w) x.push(''); return x; });
      return { getValues: () => vals, getDisplayValues: () => vals.map((r) => r.map((v) => String(v))) };
    },
    getRange(r, c, nr, nc) {
      nr = nr || 1; nc = nc || 1;
      return {
        setValues(v) { ensure(r + nr - 1, c + nc - 1); for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) data[r - 1 + i][c - 1 + j] = v[i][j]; },
        setValue(v) { ensure(r, c); data[r - 1][c - 1] = v; },
        setNumberFormat(f) { formats[r + ':' + c] = f; }
      };
    }
  };
}

function makeSpreadsheet(opts) {
  opts = opts || {};
  const sheets = [
    makeSheet('הגדרות', [
      ['מפתח', 'ערך'],
      ['שם הספא', 'ספאדום'],
      ['סלוגן', 'ספא וטיפוח'],
      ['אורך משבצת', '30'],
      ['מיילים להתראות', SECRET_EMAILS]
    ]),
    makeSheet('טיפולים', [
      ['מזהה', 'קטגוריה', 'שם', 'תיאור', "משך (דק')", 'מחיר ₪', 'תמונה', 'פעיל?'],
      ['אגם', 'עיסוי', 'עיסוי גוף', 'עיסוי מרגיע', 60, 100, '', 'כן'],
      ['רותם', 'פנים', 'פנים', 'טיפול פנים', 45, 80, '', 'כן'],
      ['מיתר ', 'מים', 'מים חמימים', 'אמבט רגליים', 30, 50, '', 'כן'],
      ['מיתר ', 'פינת יוגה', 'יוגה', 'יוגה רכה', 45, 40, '', 'כן'],
      ['עמית', 'מוזיקה', 'מוזיקה', 'מוזיקה', 'מוגבל עד 30', 20, '', 'כן'],
      ['עמית', 'מארחת', 'מארחת', 'אירוח', 'אין דקות', 'לפי מה שהזמנתם', '', 'כן'],
      ['אגם', 'עיסוי', 'עיסוי גוף', '', '', '', '', 'כן']
    ]),
    makeSheet('שעות פעילות', [['יום בשבוע', 'משעה', 'עד שעה', 'פעיל?']].concat(
      ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'].map((d) => [d, '08:00', '22:00', 'כן'])
    )),
    makeSheet('תורים', [
      ['קוד', 'נוצר ב', 'תאריך', 'שעה', 'טיפולים', 'משך כולל', 'מחיר כולל', 'שם', 'טלפון', 'משפחה', 'הערות', 'סטטוס', 'אימייל', 'בוטל ב'],
      ['PDAAA3', '2026-12-01 10:00', '2026-12-10', '10:00', 'עיסוי גוף (אגם)', 60, 100, 'נועה', "'050-1112222", '', '', 'מאושר', 'noa@example.com', ''],
      ['RWBBB2', '2026-12-01 10:00', '2026-12-11', '11:00', 'יוגה (row-5)', 45, 40, 'דנה <b>', "'050-3334444", '', '', 'מאושר', 'dana@example.com', ''],
      ['GNECC4', '2026-12-01 10:00', '2026-12-12', '12:00', 'טיפול שנמחק (שירה)', 30, 0, 'מיכל', '', '', '', 'מאושר', '', ''],
      ['TECHDD', '2026-12-01 10:00', '2026-12-12', '13:00', 'טיפול ישן (T07)', 30, 0, 'רוני', '', '', '', 'מאושר', '', '']
    ]),
    makeSheet('גלריה', [['כותרת', 'קישור או שם קובץ', 'תיאור קצר', 'פעיל?']])
  ];
  if (opts.galleryRows) opts.galleryRows.forEach((r) => sheets[4].data.push(r));
  if (opts.feedbackTab) sheets.push(makeSheet('משובים', opts.feedbackTab === 'empty' ? [] : [[
    'נשלח ב', 'קוד תור', 'שם', 'טיפול', 'מטפלת', 'תאריך הטיפול', 'דירוג כללי', 'אווירה', 'ניקיון', 'המטפלת', 'ממליצים', 'משוב'
  ]]));
  const byName = {};
  sheets.forEach((s) => { byName[s.getName()] = s; });
  return { sheets, byName, getSheets() { return sheets; } };
}

function makeContext(opts) {
  opts = opts || {};
  const ss = makeSpreadsheet(opts);
  const sent = [];
  const logs = [];
  const props = { PHOTOS_FOLDER_ID: 'FOLDER_1234567890' };
  let uuid = 0;
  const ctx = {
    console,
    ss,
    sent,
    logs,
    props,
    Utilities: {
      formatDate(date, tz, pattern) {
        const parts = {};
        new Intl.DateTimeFormat('en-GB', {
          timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
          hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
        }).formatToParts(date).forEach((p) => { parts[p.type] = p.value; });
        return pattern.replace('yyyy', parts.year).replace('MM', parts.month).replace('dd', parts.day)
          .replace('HH', parts.hour).replace('mm', parts.minute);
      },
      getUuid() { uuid++; return require('crypto').createHash('md5').update('u' + uuid).digest('hex'); }
    },
    MailApp: { sendEmail(msg) { if (opts.mailThrows) throw new Error('quota'); sent.push(msg); } },
    Logger: { log(m) { logs.push(String(m)); } },
    LockService: { getScriptLock() { return { tryLock() { return true; }, releaseLock() {} }; } },
    PropertiesService: { getScriptProperties() { return { getProperty(k) { return props[k] || null; } }; } },
    ContentService: { createTextOutput(t) { return { setMimeType() { return t; } }; }, MimeType: { JSON: 'json' } },
    SpreadsheetApp: { openById() { return ss; } },
    Drive: {
      Files: {
        list() {
          return { files: (opts.driveFiles || [{ id: LOGO_ID, name: 'לוגו.jpeg', mimeType: 'image/jpeg' }]) };
        }
      }
    }
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(CODE_PATH, 'utf8'), ctx, { filename: 'Code.gs' });
  return ctx;
}

function noSecrets(obj, label) {
  const json = JSON.stringify(obj);
  SECRET_EMAILS.split(/,\s*/).forEach((e) => assert.ok(json.indexOf(e) === -1, label + ': leaked ' + e));
  assert.ok(!/notifyEmails/.test(json), label + ': notifyEmails key leaked');
}
const post = (G, payload) => JSON.parse(G.doPost({ postData: { contents: JSON.stringify(payload) } }));
const get = (G, params) => JSON.parse(G.doGet({ parameter: params }));

/* ---------- catalog: מטפלת, מזהי row-N, בלי לוגו בגלריה, בלי כתובות ---------- */
(function catalog() {
  const G = makeContext();
  const out = get(G, { action: 'catalog' });
  assert.ok(out.ok, 'catalog ok');
  const ids = out.treatments.map((t) => t.id);
  assert.deepStrictEqual(ids, ['row-2', 'row-3', 'row-4', 'row-5', 'row-6']);
  assert.deepStrictEqual(out.treatments.map((t) => t.therapist), ['אגם', 'רותם', 'מיתר', 'מיתר', 'עמית']);
  assert.strictEqual(out.treatments[4].duration, 30, '«מוגבל עד 30» → 30');
  assert.ok(out.treatments.every((t) => !('legacyId' in t)), 'legacyId stays internal');
  assert.ok(out.treatments.every((t) => t.image === ''), 'no treatment image (column G empty)');
  assert.deepStrictEqual(out.gallery, [], 'logo is not a gallery photo');
  noSecrets(out, 'catalog');
  console.log('  catalog: row ids, therapists, no logo, no recipient emails');

  // תיקייה עם לוגו ועוד תמונה: רק התמונה מופיעה
  const G2 = makeContext({ driveFiles: [
    { id: LOGO_ID, name: 'לוגו.jpeg', mimeType: 'image/jpeg' },
    { id: 'OTHERFILE_123456', name: 'Logo.PNG', mimeType: 'image/png' },
    { id: 'PHOTOFILE_123456', name: 'חדר הטיפולים.jpg', mimeType: 'image/jpeg' }
  ] });
  const out2 = get(G2, { action: 'catalog' });
  assert.deepStrictEqual(out2.gallery.map((g) => g.title), ['חדר הטיפולים']);

  // שורות בגלריה שמצביעות על הלוגו (שם קובץ או קישור דרייב) — מסוננות
  const G3 = makeContext({ galleryRows: [
    ['לוגו', 'לוגו.jpeg', '', 'כן'],
    ['קישור', 'https://drive.google.com/file/d/' + LOGO_ID + '/view', '', 'כן'],
    ['ספא', 'https://example.com/spa.jpg', 'פינה שקטה', 'כן']
  ] });
  const out3 = get(G3, { action: 'catalog' });
  assert.deepStrictEqual(out3.gallery.map((g) => g.image), ['https://example.com/spa.jpg']);
  // גם בלי PHOTOS_FOLDER_ID: קישור דרייב ללוגו מסונן לפי מזהה הקובץ
  const G4 = makeContext({ galleryRows: [['קישור', 'https://drive.google.com/open?id=' + LOGO_ID, '', 'כן']] });
  delete G4.props.PHOTOS_FOLDER_ID;
  assert.deepStrictEqual(get(G4, { action: 'catalog' }).gallery, []);

  assert.strictEqual(G.isLogoName_('לוגו.jpeg'), true);
  assert.strictEqual(G.isLogoName_('LOGO.png'), true);
  assert.strictEqual(G.isLogoName_(' לוגו '), true);
  assert.strictEqual(G.isLogoName_('logo-dark.png'), false);
  assert.strictEqual(G.isLogoName_('massage.jpg'), false);
  console.log('  gallery: logo excluded from folder fallback and from gallery rows');
})();

/* ---------- findTreatment_: row-N ומזהים ישנים ---------- */
(function findTreatment() {
  const G = makeContext();
  const list = G.readTreatments_(G.ss);
  assert.strictEqual(G.findTreatment_(list, 'row-4').name, 'מים חמימים');
  assert.strictEqual(G.findTreatment_(list, 'אגם').id, 'row-2', 'legacy unique therapist id');
  assert.strictEqual(G.findTreatment_(list, 'רותם').id, 'row-3');
  assert.strictEqual(G.findTreatment_(list, 'עמית').id, 'row-6', 'row 7 is skipped, so «עמית» is unique among bookable rows');
  assert.strictEqual(G.findTreatment_(list, 'מיתר'), null, 'ambiguous legacy id rejected');
  assert.strictEqual(G.findTreatment_(list, 'row-7'), null, 'inactive/invalid row');
  assert.strictEqual(G.findTreatment_(list, 'row-99'), null);
  assert.strictEqual(G.findTreatment_(list, ''), null);
  const legacy = G.readTreatments_({ getSheets: () => [makeSheet('טיפולים', [
    ['מזהה', 'שם', 'משך', 'מחיר'], ['T01', 'מניקור', 30, 50], ['T02', 'פדיקור', 45, 60]
  ])] });
  assert.strictEqual(G.findTreatment_(legacy, 'T02').name, 'פדיקור', 'old T01-style id');
  assert.strictEqual(legacy[0].therapist, '', 'technical id is not shown as therapist');
  console.log('  findTreatment_: row ids, unique legacy ids, ambiguous rejected');
})();

/* ---------- slots / book ---------- */
(function slotsAndBook() {
  const G = makeContext();
  let r = post(G, { action: 'slots', date: FUTURE, treatmentId: 'row-5' });
  assert.ok(r.ok && r.slots.length > 0, 'slots by row id');
  r = post(G, { action: 'slots', date: FUTURE, treatmentId: 'אגם' });
  assert.ok(r.ok && r.slots.length > 0, 'slots by legacy id');
  r = post(G, { action: 'slots', date: FUTURE, treatmentId: 'מיתר' });
  assert.strictEqual(r.ok, false, 'ambiguous legacy id');

  r = post(G, { action: 'book', treatmentId: 'row-4', date: FUTURE, time: '10:00', name: 'שירה', phone: '050-1234567', email: 'shira@example.com' });
  assert.ok(r.ok, 'book by row id: ' + r.error);
  assert.strictEqual(r.booking.treatment, 'מים חמימים');
  assert.strictEqual(r.booking.therapist, 'מיתר');
  noSecrets(r, 'book response');
  const bookings = G.ss.byName['תורים'].data;
  const row = bookings[bookings.length - 1];
  assert.strictEqual(row[4], 'מים חמימים (row-4)', 'stored label keeps the row id');
  assert.strictEqual(G.displayTreatment_(row[4]), 'מים חמימים');
  assert.strictEqual(G.sent.length, 1, 'one new-booking mail');
  const mail = G.sent[0];
  const url = 'https://shlomilieber.github.io/family-spa/feedback.html?code=' + r.booking.code;
  assert.ok(mail.htmlBody.indexOf('href="' + url + '"') !== -1, 'feedback button in HTML');
  assert.ok(mail.htmlBody.indexOf('נשמח לשמוע איך היה הטיפול') !== -1);
  assert.ok(mail.htmlBody.indexOf('למילוי טופס משוב') !== -1);
  assert.ok(mail.body.indexOf(url) !== -1, 'feedback link in plain text');
  assert.ok(mail.htmlBody.indexOf('(row-4)') === -1, 'row id hidden in email');

  r = post(G, { action: 'book', treatmentId: 'אגם', date: FUTURE, time: '12:00', name: 'ליה', phone: '050-7654321' });
  assert.ok(r.ok, 'book by legacy id: ' + r.error);
  assert.strictEqual(bookings[bookings.length - 1][4], 'עיסוי גוף (row-2)');
  r = post(G, { action: 'book', treatmentId: 'מיתר', date: FUTURE, time: '15:00', name: 'ליה', phone: '050-7654321' });
  assert.strictEqual(r.ok, false);

  // ביטול: בלי קישור משוב
  const before = G.sent.length;
  r = post(G, { action: 'cancel', code: bookings[bookings.length - 1][0] });
  assert.ok(r.ok);
  assert.strictEqual(G.sent.length, before + 1);
  assert.ok(G.sent[G.sent.length - 1].htmlBody.indexOf('feedback.html') === -1, 'no feedback link on cancel');
  assert.ok(G.sent[G.sent.length - 1].body.indexOf('feedback.html') === -1);
  console.log('  slots/book: row ids and legacy ids; feedback link only in new-booking mail');
})();

/* ---------- bookingTreatmentInfo_ ---------- */
(function therapistFromBooking() {
  const G = makeContext();
  const list = G.readTreatments_(G.ss);
  const info = (label) => { const x = G.bookingTreatmentInfo_(label, list); return [x.treatment, x.therapist]; };
  assert.deepStrictEqual(info('יוגה (row-5)'), ['יוגה', 'מיתר']);
  assert.deepStrictEqual(info('עיסוי גוף (אגם)'), ['עיסוי גוף', 'אגם']);
  assert.deepStrictEqual(info('פנים'), ['פנים', 'רותם']);
  assert.deepStrictEqual(info('טיפול שנמחק (שירה)'), ['טיפול שנמחק', 'שירה']);
  assert.deepStrictEqual(info('טיפול ישן (T07)'), ['טיפול ישן', '']);
  assert.deepStrictEqual(info('מים חמימים (row-99)'), ['מים חמימים', 'מיתר'], 'stale row id → by name');
  console.log('  bookingTreatmentInfo_: row id, name, legacy label, deleted treatment');
})();

/* ---------- feedbackInfo ---------- */
(function feedbackInfo() {
  const G = makeContext();
  let r = get(G, { action: 'feedbackInfo', code: 'rwbbb2' });
  assert.deepStrictEqual(Object.keys(r).sort(), ['date', 'found', 'name', 'ok', 'therapist', 'time', 'treatment']);
  assert.strictEqual(r.found, true);
  assert.strictEqual(r.treatment, 'יוגה');
  assert.strictEqual(r.therapist, 'מיתר');
  assert.strictEqual(r.date, '2026-12-11');
  assert.strictEqual(r.time, '11:00');
  const json = JSON.stringify(r);
  assert.ok(!/@/.test(json), 'no email in feedbackInfo');
  assert.ok(!/050|3334444/.test(json), 'no phone in feedbackInfo');
  noSecrets(r, 'feedbackInfo');
  r = post(G, { action: 'feedbackInfo', code: 'PDAAA3' });
  assert.strictEqual(r.therapist, 'אגם');
  assert.ok(!/@|050/.test(JSON.stringify(r)));
  r = get(G, { action: 'feedbackInfo', code: 'ZZZZZZ' });
  assert.deepStrictEqual(r, { ok: true, found: false });
  r = get(G, { action: 'feedbackInfo', code: 'bad' });
  assert.strictEqual(r.ok, false);
  assert.strictEqual(G.sent.length, 0, 'feedbackInfo never emails');
  console.log('  feedbackInfo: prefill only, no emails or phones');
})();

/* ---------- feedback ---------- */
const goodFeedback = {
  action: 'feedback',
  code: 'RWBBB2',
  name: 'דנה <b>',
  overall: 5,
  atmosphere: 4,
  cleanliness: 5,
  therapistRating: 5,
  recommend: 'yes',
  message: 'היה מושלם <script>alert(1)</script>\nתודה!',
  website: ''
};

(function feedbackStored() {
  const G = makeContext({ feedbackTab: true });
  const r = post(G, goodFeedback);
  assert.deepStrictEqual(r, { ok: true });
  const tab = G.ss.byName['משובים'].data;
  assert.strictEqual(tab.length, 2, 'one row stored');
  const row = tab[1];
  assert.strictEqual(row[1], 'RWBBB2');
  assert.strictEqual(row[2], 'דנה <b>');
  assert.strictEqual(row[3], 'יוגה');
  assert.strictEqual(row[4], 'מיתר');
  assert.strictEqual(row[5], '2026-12-11 11:00');
  assert.deepStrictEqual(row.slice(6, 11), [5, 4, 5, 5, 'כן']);
  assert.ok(row[11].indexOf('היה מושלם') === 0);
  assert.strictEqual(G.sent.length, 1, 'one feedback mail');
  const m = G.sent[0];
  assert.strictEqual(m.to, 'family.one@example.com,family.two@example.com');
  assert.strictEqual(m.subject, '💬 משוב חדש ב-ספאדום — דנה <b>');
  assert.ok(!('replyTo' in m), 'no replyTo');
  assert.ok(m.htmlBody.indexOf('<html dir="rtl" lang="he">') !== -1);
  assert.ok(m.htmlBody.indexOf('<script>') === -1 && m.htmlBody.indexOf('&lt;script&gt;') !== -1, 'message escaped');
  assert.ok(m.htmlBody.indexOf('דנה &lt;b&gt;') !== -1 && m.htmlBody.indexOf('דנה <b>') === -1, 'name escaped');
  assert.ok(m.htmlBody.indexOf('★★★★★') !== -1, 'stars');
  ['יוגה', 'מיתר', 'אווירה', 'ניקיון', 'המטפלת (מיתר)', 'ממליצים עלינו?', '11.12.2026', 'RWBBB2'].forEach((s) => {
    assert.ok(m.htmlBody.indexOf(s) !== -1, 'html has ' + s);
  });
  ['חוויה כללית: ★★★★★ (5 מתוך 5)', 'אווירה: ★★★★☆ (4 מתוך 5)', 'ממליצים עלינו: כן', 'מטפלת: מיתר'].forEach((s) => {
    assert.ok(m.body.indexOf(s) !== -1, 'text has ' + s);
  });
  assert.ok(m.htmlBody.indexOf('050-3334444') === -1 && m.htmlBody.indexOf('dana@example.com') === -1, 'no contact details');
  // אותו מייל נכתב לתצוגה מקדימה
  const previewDir = process.env.EMAIL_PREVIEW_DIR || '/workspace/spa-e2e';
  try {
    fs.mkdirSync(previewDir, { recursive: true });
    fs.writeFileSync(path.join(previewDir, 'feedback-email-preview.html'), m.htmlBody);
    fs.writeFileSync(path.join(previewDir, 'feedback-email-preview.txt'), m.subject + '\n\n' + m.body);
  } catch (err) { /* preview is optional */ }
  console.log('  feedback: stored in «משובים» and one escaped RTL mail to the recipients');
})();

(function feedbackWithoutTab() {
  const G = makeContext();
  const r = post(G, Object.assign({}, goodFeedback, { atmosphere: '', cleanliness: 0, therapistRating: null, recommend: '', message: '' }));
  assert.deepStrictEqual(r, { ok: true });
  assert.ok(!G.ss.byName['משובים'], 'tab not created');
  assert.strictEqual(G.ss.sheets.length, 5);
  assert.strictEqual(G.sent.length, 1, 'still emails');
  assert.ok(G.sent[0].body.indexOf('אווירה: לא דורג') !== -1);
  assert.ok(G.sent[0].body.indexOf('ממליצים עלינו: לא נענה') !== -1);
  assert.ok(G.logs.some((l) => /not stored/.test(l)), 'logged');
  console.log('  feedback without «משובים» tab: not stored, still emailed');
})();

(function feedbackEmptyTabGetsHeaders() {
  const G = makeContext({ feedbackTab: 'empty' });
  assert.deepStrictEqual(post(G, goodFeedback), { ok: true });
  const tab = G.ss.byName['משובים'].data;
  assert.strictEqual(tab[0][0], 'נשלח ב');
  assert.strictEqual(tab[0][11], 'משוב');
  assert.strictEqual(tab[1][1], 'RWBBB2');
})();

(function feedbackValidation() {
  const G = makeContext({ feedbackTab: true });
  const bad = (patch, label) => {
    const r = post(G, Object.assign({}, goodFeedback, patch));
    assert.strictEqual(r.ok, false, label);
    noSecrets(r, label);
    return r;
  };
  bad({ overall: 0 }, 'overall required');
  bad({ overall: 6 }, 'overall range');
  bad({ overall: 2.5 }, 'overall integer');
  bad({ atmosphere: 9 }, 'sub rating range');
  bad({ recommend: 'sure' }, 'recommend enum');
  bad({ code: 'ABC' }, 'code format');
  assert.ok(/לא מצאנו/.test(bad({ code: 'ZZZZZZ' }, 'unknown code').error));
  bad({ message: 'x'.repeat(2500) }, 'too long');
  bad({ name: 'x' }, 'name too short');
  assert.strictEqual(G.sent.length, 0, 'invalid submissions never email');
  assert.strictEqual(G.ss.byName['משובים'].data.length, 1, 'invalid submissions never stored');
  // GET לא שומר
  const g = get(G, { action: 'feedback', code: 'RWBBB2', overall: '5' });
  assert.strictEqual(g.ok, false);
  // honeypot: «הצליח» בלי שמירה ובלי מייל
  const rowsBefore = G.ss.byName['משובים'].data.length;
  assert.deepStrictEqual(post(G, Object.assign({}, goodFeedback, { website: 'http://spam' })), { ok: true });
  assert.strictEqual(G.ss.byName['משובים'].data.length, rowsBefore);
  assert.strictEqual(G.sent.length, 0);
  // שם ריק → השם מהתור
  const G2 = makeContext({ feedbackTab: true });
  assert.deepStrictEqual(post(G2, Object.assign({}, goodFeedback, { name: '   ' })), { ok: true });
  assert.strictEqual(G2.ss.byName['משובים'].data[1][2], 'דנה <b>');
  // נוסחה בגיליון מנוטרלת
  const G3 = makeContext({ feedbackTab: true });
  post(G3, Object.assign({}, goodFeedback, { message: '=HYPERLINK("x")' }));
  assert.strictEqual(G3.ss.byName['משובים'].data[1][11], "'=HYPERLINK(\"x\")");
  console.log('  feedback validation, honeypot, POST-only, formula guard');
})();

(function feedbackMailFailure() {
  const G = makeContext({ feedbackTab: true, mailThrows: true });
  assert.deepStrictEqual(post(G, goodFeedback), { ok: true }, 'mail failure does not break response');
  assert.strictEqual(G.ss.byName['משובים'].data.length, 2, 'still stored');
  assert.ok(G.logs.some((l) => /feedback mail failed/.test(l)));
})();

/* ---------- אתר: הכתובות לא נמצאות בקבצים הציבוריים ---------- */
(function publicFilesHaveNoRecipients() {
  const root = path.join(__dirname, '..');
  const files = ['index.html', 'feedback.html', 'app.js', 'config.js', 'style.css', 'assets/js/feedback.js', 'assets/js/hebrew-date.js'];
  files.forEach((f) => {
    const text = fs.readFileSync(path.join(root, f), 'utf8');
    assert.ok(!/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.test(text), f + ' contains an email address');
  });
  console.log('  public site files contain no email addresses');
})();

console.log('feedback: all checks passed');
