/* בדיקת יחידה לתאריך העברי. הרצה: node tests/hebrew-date.test.js */
'use strict';
const assert = require('assert');
const H = require('../assets/js/hebrew-date.js');

const gem = {
  1: 'א׳', 2: 'ב׳', 9: 'ט׳', 10: 'י׳', 11: 'י״א', 14: 'י״ד', 15: 'ט״ו', 16: 'ט״ז',
  17: 'י״ז', 19: 'י״ט', 20: 'כ׳', 21: 'כ״א', 29: 'כ״ט', 30: 'ל׳',
  5786: 'תשפ״ו', 5787: 'תשפ״ז', 5788: 'תשפ״ח', 5800: 'ת״ת', 5715: 'תשט״ו', 5716: 'תשט״ז'
};
for (const [n, want] of Object.entries(gem)) assert.strictEqual(H.gematria(+n), want, `gematria(${n})`);

// תאריכים ידועים בלוח העברי (חגים של שנת תשפ״ז, שנה מעוברת)
const known = {
  '2026-09-12': 'א׳ תשרי תשפ״ז',      // ראש השנה
  '2026-12-05': 'כ״ה כסלו תשפ״ז',     // חנוכה
  '2026-12-13': 'ג׳ טבת תשפ״ז',
  '2027-01-08': 'כ״ט טבת תשפ״ז',      // סוף טבת
  '2027-01-09': 'א׳ שבט תשפ״ז',       // מעבר חודש
  '2027-01-23': 'ט״ו שבט תשפ״ז',      // ט״ו בשבט
  '2027-02-07': 'ל׳ שבט תשפ״ז',
  '2027-02-08': 'א׳ אדר א׳ תשפ״ז',
  '2027-03-23': 'י״ד אדר ב׳ תשפ״ז',   // פורים בשנה מעוברת
  '2027-04-22': 'ט״ו ניסן תשפ״ז',     // פסח
  '2027-10-02': 'א׳ תשרי תשפ״ח'       // ראש השנה תשפ״ח
};
for (const [iso, want] of Object.entries(known)) {
  const got = H.fromIso(iso);
  assert.ok(got, `fromIso(${iso}) returned null`);
  assert.strictEqual(got.full, want, `fromIso(${iso})`);
  assert.match(got.text, /^[א-ת׳״ ]+$/, `letters only for ${iso}`);
}

assert.strictEqual(H.monthSpan('2026-12-01', '2026-12-31'), 'כסלו–טבת תשפ״ז');
assert.strictEqual(H.monthSpan('2026-09-01', '2026-09-30'), 'אלול תשפ״ו – תשרי תשפ״ז');

// כל יום בשנה הקרובה: טקסט באותיות עבריות בלבד, והיום העברי מתקדם ברציפות
let prev = null;
for (let i = 0; i <= 400; i++) {
  const d = new Date(Date.UTC(2026, 11, 13 + i)).toISOString().slice(0, 10);
  const h = H.fromIso(d);
  assert.match(h.text, /^[א-ת׳״ ]+$/, d);
  if (prev) assert.ok(h.day === prev.day + 1 || (h.day === 1 && (prev.day === 29 || prev.day === 30)), `continuity at ${d}`);
  prev = h;
}
console.log('hebrew-date: all checks passed');
