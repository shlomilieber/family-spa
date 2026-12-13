/**
 * תאריך עברי באותיות — בלי ספריות.
 * Intl נותן את היום, החודש והשנה בלוח העברי (בספרות), ואנחנו ממירים לגימטריה:
 *   3 טבת 5787  →  ג׳ טבת תשפ״ז
 * עובד בדפדפן (window.HebrewDate) וב-Node (require) לבדיקות.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.HebrewDate = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var ONES = ['', 'א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ז', 'ח', 'ט'];
  var TENS = ['', 'י', 'כ', 'ל', 'מ', 'נ', 'ס', 'ע', 'פ', 'צ'];
  var HUNDREDS = ['', 'ק', 'ר', 'ש', 'ת'];
  var GERESH = '׳';      // ׳
  var GERSHAYIM = '״';   // ״

  /** מספר → אותיות עבריות עם גרש/גרשיים. 15 = ט״ו, 16 = ט״ז. אלפים נשמטים (5787 → תשפ״ז). */
  function gematria(number) {
    var n = Math.floor(Number(number));
    if (!(n > 0)) return '';
    n = n % 1000;
    if (n === 0) return '';
    var out = '';
    while (n >= 400) { out += 'ת'; n -= 400; }
    if (n >= 100) { out += HUNDREDS[Math.floor(n / 100)]; n %= 100; }
    if (n === 15) { out += 'טו'; n = 0; }
    else if (n === 16) { out += 'טז'; n = 0; }
    else {
      if (n >= 10) { out += TENS[Math.floor(n / 10)]; n %= 10; }
      if (n > 0) out += ONES[n];
    }
    if (out.length === 1) return out + GERESH;
    return out.slice(0, -1) + GERSHAYIM + out.slice(-1);
  }

  var formatter = null;
  function getFormatter() {
    if (formatter) return formatter;
    try {
      formatter = new Intl.DateTimeFormat('he-IL-u-ca-hebrew-nu-latn', {
        day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC'
      });
    } catch (err) {
      formatter = false;
    }
    return formatter;
  }

  function cleanMonth(name) {
    var text = String(name || '').replace(/[‎‏]/g, '').trim();
    // אף שם חודש עברי לא מתחיל ב-ב, אז ב- בתחילה היא תמיד מילת יחס («בטבת»).
    if (text.charAt(0) === 'ב') text = text.slice(1);
    return text.replace(/'/g, GERESH).replace(/"/g, GERSHAYIM);
  }

  var cache = {};

  /** iso = 'YYYY-MM-DD' → { day, month, year, dayText, yearText, text, full } או null */
  function fromIso(iso) {
    if (cache[iso]) return cache[iso];
    var fmt = getFormatter();
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
    if (!fmt || !m) return null;
    var date = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    var parts = fmt.formatToParts(date);
    var day = 0;
    var month = '';
    var year = 0;
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      if (p.type === 'day') day = parseInt(String(p.value).replace(/\D/g, ''), 10);
      else if (p.type === 'month') month = cleanMonth(p.value);
      else if (p.type === 'year') year = parseInt(String(p.value).replace(/\D/g, ''), 10);
    }
    if (!day || !month || !year) return null;
    var dayText = gematria(day);
    var yearText = gematria(year);
    var result = {
      day: day,
      month: month,
      year: year,
      dayText: dayText,
      yearText: yearText,
      text: dayText + ' ' + month,
      full: dayText + ' ' + month + ' ' + yearText
    };
    cache[iso] = result;
    return result;
  }

  /** טווח חודשים עבריים בין שני תאריכים, למשל «כסלו–טבת תשפ״ז» או «אלול תשפ״ו – תשרי תשפ״ז». */
  function monthSpan(isoStart, isoEnd) {
    var a = fromIso(isoStart);
    var b = fromIso(isoEnd);
    if (!a || !b) return '';
    if (a.month === b.month && a.year === b.year) return a.month + ' ' + a.yearText;
    if (a.year === b.year) return a.month + '–' + b.month + ' ' + b.yearText;
    return a.month + ' ' + a.yearText + ' – ' + b.month + ' ' + b.yearText;
  }

  return { gematria: gematria, fromIso: fromIso, monthSpan: monthSpan };
});
