/**
 * ספא משפחתי — שרת ההזמנות.
 *
 * Web App שקורא וכותב לגיליון «ספא – ניהול».
 * הטקסטים, הטיפולים, השעות, הימים החסומים והגלריה חיים בגיליון.
 * כתובות הדוא"ל להתראות חיות רק ב-Script Properties (NOTIFY_EMAILS).
 * תמונות יכולות לבוא מתיקיית דרייב שב-PHOTOS_FOLDER_ID, בלי להעלות קבצים ל-GitHub.
 *
 * פעולות: catalog, slots, book, cancel.
 * book ו-cancel רצים רק מ-POST, ובתוך LockService כדי שלא יישבו שני תורים על אותה שעה.
 * המחיר ומשך הטיפול נקראים תמיד מלשונית «טיפולים», לא מהדפדפן.
 */
'use strict';

var DEFAULT_SPREADSHEET_ID = '1o1bXChuKowq75DJDHJr7bj3hcUM9ANtQLjPYqpB7Hy8';
var TZ = 'Asia/Jerusalem';
var CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
var MAX_DAYS_AHEAD = 365;
var DAY_LABELS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];

var TREATMENT_FIELDS = {
  id: ['מזהה', 'קוד טיפול', 'id'],
  category: ['קטגוריה', 'סוג'],
  name: ['שם', 'שם הטיפול'],
  description: ['תיאור', 'תאור', 'פירוט'],
  duration: ['משך דק', 'משך בדקות', 'משך דקות', 'אורך', 'משך'],
  price: ['מחיר', 'עלות', 'מחיר בשח'],
  image: ['תמונה', 'קישור לתמונה', 'קובץ תמונה'],
  active: ['פעיל', 'מוצג', 'זמין']
};

var HOURS_FIELDS = {
  day: ['יום בשבוע', 'יום'],
  open: ['משעה', 'פתיחה', 'התחלה'],
  close: ['עד שעה', 'סגירה', 'סיום'],
  active: ['פעיל', 'פתוח']
};

var BLOCKED_FIELDS = {
  date: ['תאריך'],
  reason: ['סיבה', 'הערה', 'פירוט']
};

var GALLERY_FIELDS = {
  title: ['כותרת', 'title'],
  image: ['קישור או שם קובץ', 'קישור', 'תמונה', 'קובץ'],
  caption: ['תיאור קצר', 'תיאור', 'תאור', 'כיתוב'],
  active: ['פעיל', 'מוצג']
};

var BOOKING_FIELDS = {
  code: ['קוד', 'קוד תור', 'code'],
  created: ['נוצר ב', 'נוצר', 'תאריך יצירה'],
  date: ['תאריך', 'תאריך התור'],
  time: ['שעה', 'שעת התור'],
  treatments: ['טיפולים', 'טיפול', 'שם הטיפול'],
  duration: ['משך כולל', 'משך', 'דקות'],
  price: ['מחיר כולל', 'מחיר', 'עלות'],
  name: ['שם', 'שם האורח', 'שם מלא'],
  phone: ['טלפון', 'נייד', 'פלאפון'],
  family: ['משפחה', 'שם משפחה'],
  notes: ['הערות', 'הערה'],
  status: ['סטטוס', 'מצב'],
  email: ['אימייל', 'דואל', 'מייל', 'דואר', 'דואר אלקטרוני', 'email'],
  // בכוונה בלי «תאריך ביטול»: ההתאמה החופשית הייתה משייכת אותו לעמודה «תאריך» ודורסת את תאריך התור בביטול.
  cancelledAt: ['בוטל ב']
};

/**
 * הרצה חד-פעמית מהעורך של Apps Script (Run > setupProperties).
 *
 * הדרך המומלצת, בלי לכתוב כתובות בקובץ:
 * Project Settings > Script properties
 *   SPREADSHEET_ID   = מזהה הגיליון (אם רוצים מזהה אחר מהברירת המחדל)
 *   NOTIFY_EMAILS    = כתובות מופרדות בפסיק. רק הן מקבלות דוא"ל על תור חדש ועל ביטול.
 *   PHOTOS_FOLDER_ID = מזהה תיקיית דרייב של התמונות (לא חובה).
 *     המזהה הוא החלק הארוך בכתובת התיקייה, אחרי /folders/.
 *     כשהמאפיין מוגדר, שם קובץ בגיליון (massage.jpg) נפתר לתמונה מהתיקייה,
 *     קישור שיתוף של דרייב מומר לכתובת תמונה, ואם לשונית «גלריה» ריקה
 *     התמונות מהתיקייה מופיעות באתר לבד.
 *
 * חלופה: מלאו את המשתנים למטה, הריצו פעם אחת, ואז מחקו כתובות דוא"ל
 * מהקובץ לפני כל שמירה ל-GitHub. אל תעלו כתובות אמיתיות למאגר.
 * הפונקציה לא שולחת דואר. היא רק שומרת מאפיינים.
 */
function setupProperties() {
  var notifyEmails = '';
  var photosFolderId = '';
  var props = {
    SPREADSHEET_ID: DEFAULT_SPREADSHEET_ID
  };
  if (notifyEmails) props.NOTIFY_EMAILS = notifyEmails;
  if (photosFolderId) props.PHOTOS_FOLDER_ID = photosFolderId;
  PropertiesService.getScriptProperties().setProperties(props);
  Logger.log(
    'SPREADSHEET_ID נשמר. NOTIFY_EMAILS ' +
      (notifyEmails ? 'נשמר.' : 'לא הוגדר כאן — הוסיפו אותו ב-Script properties.') +
      ' PHOTOS_FOLDER_ID ' +
      (photosFolderId ? 'נשמר.' : 'לא הוגדר כאן — אפשר להוסיף אותו ב-Script properties.')
  );
}

function doGet(e) {
  return respond_(handle_(readPayload_(e, 'get'), 'get'));
}

function doPost(e) {
  var payload;
  try {
    payload = readPayload_(e, 'post');
  } catch (err) {
    return respond_({ ok: false, error: 'לא הצלחנו לקרוא את הבקשה.' });
  }
  return respond_(handle_(payload, 'post'));
}

function readPayload_(e, method) {
  if (method === 'post') {
    var raw = e && e.postData && e.postData.contents ? e.postData.contents : '';
    if (!raw) return {};
    return JSON.parse(raw);
  }
  if (e && e.parameter && e.parameter.payload) {
    return JSON.parse(e.parameter.payload);
  }
  if (e && e.parameter) return e.parameter;
  return {};
}

function respond_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj, null, 2)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function handle_(payload, method) {
  try {
    if (!payload || typeof payload !== 'object' || isArray_(payload)) payload = {};
    method = method || 'get';
    var action = String(payload.action || 'catalog')
      .trim()
      .toLowerCase();
    if (action === 'catalog' || action === '') return catalog_();
    if (action === 'slots') return slots_(payload);
    if (action === 'book' || action === 'cancel') {
      if (method !== 'post') {
        return { ok: false, error: 'את הפעולה הזו שולחים רק בבקשת POST.' };
      }
      return action === 'book' ? book_(payload) : cancel_(payload);
    }
    return { ok: false, error: 'פעולה לא מוכרת.' };
  } catch (err) {
    Logger.log(err && err.stack ? err.stack : err);
    return {
      ok: false,
      error: err && err.expose ? err.message : 'משהו השתבש. נסו שוב בעוד רגע.'
    };
  }
}

function fail_(message) {
  var error = new Error(message);
  error.expose = true;
  throw error;
}

function catalog_() {
  var model = loadCore_();
  var photos = loadPhotos_();
  var today = todayIso_();
  var i;
  for (i = 0; i < model.treatments.length; i++) {
    model.treatments[i].image = resolvePhoto_(model.treatments[i].image, photos.map).substring(0, 800);
  }
  return {
    ok: true,
    settings: {
      siteName: model.settings.siteName,
      tagline: model.settings.tagline,
      welcome: model.settings.welcome,
      story: model.settings.story,
      slotMinutes: model.settings.slotMinutes,
      daysAhead: model.settings.daysAhead,
      phone: model.settings.phone,
      address: model.settings.address,
      heroImage: resolvePhoto_(model.settings.heroImage, photos.map).substring(0, 800),
      whatsapp: model.settings.whatsapp,
      email: model.settings.email,
      about_text: model.settings.about_text,
      today: today,
      maxDate: addDaysIso_(today, model.settings.daysAhead)
    },
    treatments: model.treatments,
    hours: model.hours,
    blocked: readBlocked_(model.ss),
    gallery: readGallery_(model.ss, photos)
  };
}

function slots_(payload) {
  var treatmentId = requestedId_(payload);
  if (treatmentId === null) return { ok: false, error: 'אפשר לקבוע טיפול אחד בכל תור.' };
  var model = loadCore_();
  var treatment = findTreatment_(model.treatments, treatmentId);
  if (!treatment) return { ok: false, error: 'הטיפול לא נמצא או לא פעיל.' };
  model.bookings = readBookings_(bookingsSheet_(model.ss), model.settings.slotMinutes);
  var verdict = daySlots_(model, String(payload.date || '').trim(), treatment);
  if (!verdict.ok) return { ok: false, error: verdict.message };
  return { ok: true, slots: verdict.slots, message: verdict.message || '' };
}

function book_(payload) {
  var result = withLock_(function () {
    return createBooking_(payload);
  });
  if (result && result.ok && result.mail) {
    try {
      notify_('new', result.mail);
    } catch (err) {
      Logger.log('mail failed');
    }
    delete result.mail;
  }
  return result;
}

function cancel_(payload) {
  var code = normalizeCode_(payload && payload.code);
  if (!isCode_(code)) {
    return { ok: false, error: 'הקוד בנוי מ-6 תווים, בלי 0, 1, O, I או L.' };
  }
  var result = withLock_(function () {
    return cancelLocked_(code);
  });
  if (result && result.ok && result.mail) {
    try {
      notify_('cancel', result.mail);
    } catch (err) {
      Logger.log('mail failed');
    }
    delete result.mail;
  }
  return result;
}

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  var got = false;
  try {
    got = lock.tryLock(20000);
  } catch (err) {
    got = false;
  }
  if (!got) return { ok: false, error: 'המערכת עמוסה לרגע. נסו שוב.' };
  try {
    return fn();
  } finally {
    try {
      lock.releaseLock();
    } catch (ignore) {}
  }
}

function createBooking_(payload) {
  var treatmentId = requestedId_(payload);
  if (treatmentId === null) return { ok: false, error: 'אפשר לקבוע טיפול אחד בכל תור.' };

  var name = cleanText_(payload && payload.name, 80);
  if (name.length < 2 || !hasLetterOrDigit_(name)) {
    return { ok: false, error: 'נא למלא שם.' };
  }
  var phone = cleanText_(payload && payload.phone, 30);
  if (phone && !isPhone_(phone)) return { ok: false, error: 'מספר הטלפון לא נראה תקין.' };
  var email = cleanText_(payload && payload.email, 120);
  if (email && !isEmail_(email)) return { ok: false, error: 'כתובת הדוא״ל לא נראית תקינה.' };
  var family = cleanText_(payload && payload.family, 80);
  var notes = cleanText_(payload && payload.notes, 500);
  var date = String((payload && payload.date) || '').trim();
  var time = asTimeString_(payload && payload.time);

  var model = loadCore_();
  var treatment = findTreatment_(model.treatments, treatmentId);
  if (!treatment) return { ok: false, error: 'הטיפול לא נמצא או לא פעיל.' };

  var sheet = bookingsSheet_(model.ss);
  model.bookings = readBookings_(sheet, model.settings.slotMinutes);
  var verdict = daySlots_(model, date, treatment);
  if (!verdict.ok) return { ok: false, error: verdict.message || 'אי אפשר לקבוע בתאריך הזה.' };
  if (!time || verdict.slots.indexOf(time) === -1) {
    return { ok: false, error: verdict.message || 'השעה כבר לא פנויה. בחרו שעה אחרת.' };
  }

  // המחיר והמשך נקבעים מהלשונית «טיפולים» בלבד. שדות מחיר או משך שנשלחו מהדפדפן לא נקראים.
  var duration = treatment.duration;
  var price = treatment.price;
  var code = uniqueCode_(model.bookings);
  var label = treatment.name + (treatment.id ? ' (' + treatment.id + ')' : '');
  var hasEmailColumn = columnExists_(sheet, BOOKING_FIELDS.email);
  var notesToStore = notes;
  if (email && !hasEmailColumn) {
    notesToStore = notes ? notes + '\nדוא״ל: ' + email : 'דוא״ל: ' + email;
  }

  appendMapped_(sheet, BOOKING_FIELDS, {
    code: code,
    created: Utilities.formatDate(nowDate_(), TZ, 'yyyy-MM-dd HH:mm'),
    date: date,
    time: time,
    treatments: safeCell_(label),
    duration: duration,
    price: price,
    name: safeCell_(name),
    phone: phone ? "'" + phone.replace(/^'+/, '') : '',
    family: safeCell_(family),
    notes: safeCell_(notesToStore),
    status: 'מאושר',
    email: email ? safeCell_(email) : ''
  });

  var mail = {
    code: code,
    date: date,
    time: time,
    treatment: label,
    duration: duration,
    price: price,
    name: name,
    phone: phone,
    email: email,
    family: family,
    notes: notes
  };
  return {
    ok: true,
    booking: {
      code: code,
      date: date,
      time: time,
      treatment: treatment.name,
      duration: duration,
      price: price,
      name: name
    },
    mail: mail
  };
}

function cancelLocked_(code) {
  var model = loadCore_();
  var sheet = bookingsSheet_(model.ss);
  var bookings = readBookings_(sheet, model.settings.slotMinutes);
  var match = null;
  var seen = false;
  var i;
  for (i = 0; i < bookings.length; i++) {
    if (bookings[i].code !== code) continue;
    seen = true;
    if (!bookings[i].cancelled && !match) match = bookings[i];
  }
  if (!match && seen) return { ok: false, error: 'התור הזה כבר בוטל.' };
  if (!match) return { ok: false, error: 'לא מצאנו תור עם הקוד הזה.' };

  setMappedCell_(sheet, match.row, BOOKING_FIELDS, 'status', 'בוטל');
  setMappedCell_(
    sheet,
    match.row,
    BOOKING_FIELDS,
    'cancelledAt',
    Utilities.formatDate(nowDate_(), TZ, 'yyyy-MM-dd HH:mm')
  );

  return {
    ok: true,
    booking: {
      code: match.code,
      date: match.date,
      time: match.time,
      treatment: match.treatment,
      status: 'בוטל'
    },
    mail: {
      code: match.code,
      date: match.date,
      time: match.time,
      treatment: match.treatment,
      duration: match.duration,
      price: match.price,
      name: match.name,
      phone: match.phone,
      email: match.email,
      family: match.family,
      notes: match.notes
    }
  };
}

function notify_(type, booking) {
  var raw = scriptProp_('NOTIFY_EMAILS');
  var list = String(raw || '')
    .split(/[,;\n]/)
    .map(function (item) {
      return item.trim();
    })
    .filter(function (item) {
      return isEmail_(item);
    });
  if (!list.length) return;

  var subject = (type === 'cancel' ? 'ביטול תור בספא ' : 'תור חדש בספא ') + (booking.code || '');
  subject = subject.replace(/[\r\n]/g, ' ').substring(0, 180);
  var lines = [
    type === 'cancel' ? 'תור בוטל.' : 'נקבע תור חדש.',
    'קוד: ' + (booking.code || ''),
    'תאריך: ' + (booking.date || ''),
    'שעה: ' + (booking.time || ''),
    'טיפול: ' + (booking.treatment || ''),
    'משך (דקות): ' + (booking.duration || ''),
    'מחיר: ' + (booking.price === 0 || booking.price ? booking.price : ''),
    'שם: ' + (booking.name || ''),
    'משפחה: ' + (booking.family || ''),
    'טלפון: ' + (booking.phone || ''),
    'דוא״ל: ' + (booking.email || ''),
    'הערות: ' + (booking.notes || ''),
    '',
    'הגיליון: https://docs.google.com/spreadsheets/d/' + spreadsheetId_()
  ];
  var message = {
    to: list.join(','),
    subject: subject,
    body: lines.join('\n')
  };
  if (booking.email && isEmail_(booking.email)) message.replyTo = booking.email;
  MailApp.sendEmail(message);
}

function loadCore_() {
  var ss = openSpreadsheet_();
  return {
    ss: ss,
    settings: readSettings_(ss),
    treatments: readTreatments_(ss),
    hours: readHours_(ss),
    blocked: readBlocked_(ss)
  };
}

function openSpreadsheet_() {
  var id = spreadsheetId_();
  try {
    return SpreadsheetApp.openById(id);
  } catch (err) {
    fail_('לא הצלחנו לפתוח את הגיליון. בדקו את SPREADSHEET_ID.');
  }
}

function spreadsheetId_() {
  var stored = scriptProp_('SPREADSHEET_ID');
  return stored || DEFAULT_SPREADSHEET_ID;
}

function scriptProp_(key) {
  try {
    return String(PropertiesService.getScriptProperties().getProperty(key) || '').trim();
  } catch (err) {
    return '';
  }
}

function findSheet_(ss, names) {
  var wanted = names.map(normalizeHeader_);
  var sheets = ss.getSheets();
  var i;
  for (i = 0; i < sheets.length; i++) {
    if (wanted.indexOf(normalizeHeader_(sheets[i].getName())) !== -1) return sheets[i];
  }
  return null;
}

function bookingsSheet_(ss) {
  var sheet = findSheet_(ss, ['תורים', 'הזמנות']);
  if (!sheet) fail_('לא מצאנו את הלשונית «תורים» בגיליון.');
  return sheet;
}

function readSettings_(ss) {
  var settings = {
    siteName: '',
    tagline: '',
    welcome: '',
    story: '',
    slotMinutes: 30,
    daysAhead: MAX_DAYS_AHEAD,
    phone: '',
    address: '',
    heroImage: '',
    whatsapp: '',
    email: '',
    about_text: ''
  };
  var sheet = findSheet_(ss, ['הגדרות', 'הגדרות אתר']);
  if (!sheet) return settings;
  var rows = readObjects_(sheet, {
    key: ['מפתח', 'שדה', 'key'],
    value: ['ערך', 'תוכן', 'value']
  });
  var map = {};
  var i;
  for (i = 0; i < rows.length; i++) {
    var key = normalizeHeader_(rows[i].key);
    if (!key) continue;
    if (map[key] == null || map[key] === '') map[key] = cellText_(rows[i].value);
  }
  function pick(aliases) {
    var a;
    for (a = 0; a < aliases.length; a++) {
      var found = map[normalizeHeader_(aliases[a])];
      if (found) return found;
    }
    return '';
  }
  settings.siteName = pick(['שם הספא', 'שם האתר', 'כותרת', 'שם']);
  settings.tagline = pick(['סלוגן', 'כותרת משנה', 'תת כותרת']);
  settings.welcome = pick(['ברוכים הבאים', 'הודעת ברוכים הבאים', 'הודעת פתיחה', 'משפט פתיחה']);
  settings.story = pick(['הסיפור שלנו', 'סיפור', 'אודות']);
  settings.slotMinutes = clampInt_(
    pick(['אורך משבצת', 'אורך משבצת בדקות', 'משך משבצת', 'משבצת']),
    30,
    5,
    240
  );
  // עד שנה קדימה. ריק או לא תקין = שנה שלמה.
  settings.daysAhead = clampInt_(
    pick(['ימים קדימה', 'ימי הזמנה קדימה', 'טווח הזמנה', 'ימים להזמנה', 'days_ahead', 'days ahead']),
    MAX_DAYS_AHEAD,
    1,
    MAX_DAYS_AHEAD
  );
  settings.phone = pick(['טלפון', 'טלפון ליצירת קשר', 'נייד', 'phone']);
  settings.address = pick(['כתובת', 'מיקום', 'כתובת או מיקום', 'address']);
  // שדות רשות. כשהשורה חסרה בגיליון הם נשארים מחרוזת ריקה.
  settings.whatsapp = pick(['וואטסאפ', 'ווטסאפ', 'ווצאפ', 'מספר וואטסאפ', 'whatsapp']).substring(0, 40);
  settings.email = pick(['אימייל', 'דואל', 'דוא"ל', 'מייל', 'דואר אלקטרוני', 'email']).substring(0, 120);
  if (settings.email && !isEmail_(settings.email)) settings.email = '';
  settings.about_text = pick(['טקסט אודות', 'על הספא', 'אודות', 'about_text', 'about text', 'about']).substring(0, 2000);
  settings.heroImage = pick([
    'תמונת פתיחה',
    'תמונה ראשית',
    'תמונת גיבור',
    'תמונת רקע',
    'hero_image',
    'hero image'
  ]);
  return settings;
}

function readTreatments_(ss) {
  var sheet = findSheet_(ss, ['טיפולים', 'תפריט טיפולים', 'תפריט']);
  if (!sheet) fail_('לא מצאנו את הלשונית «טיפולים» בגיליון.');
  var rows = readObjects_(sheet, TREATMENT_FIELDS);
  var used = {};
  var list = [];
  var i;
  for (i = 0; i < rows.length; i++) {
    var row = rows[i];
    var name = cellText_(row.name).substring(0, 80);
    if (!name || !isListedActive_(row.active)) continue;
    var duration = parseDuration_(row.duration);
    if (!finite_(duration) || duration <= 0 || duration > 480) continue;
    var price = parseNumber_(row.price);
    if (!finite_(price) || price < 0 || price > 100000) price = 0;
    var id = cellText_(row.id).substring(0, 40);
    if (!id) id = 'row-' + row._row;
    if (used[id]) id = 'row-' + row._row;
    used[id] = true;
    list.push({
      id: id,
      category: cellText_(row.category).substring(0, 40),
      name: name,
      description: cellText_(row.description).substring(0, 600),
      duration: duration,
      price: Math.round(price * 100) / 100,
      image: cellText_(row.image).substring(0, 400)
    });
  }
  return list;
}

function readHours_(ss) {
  var byDay = {};
  var sheet = findSheet_(ss, ['שעות פעילות', 'שעות']);
  if (sheet) {
    var rows = readObjects_(sheet, HOURS_FIELDS);
    var i;
    for (i = 0; i < rows.length; i++) {
      var idx = dayIndexFromName_(rows[i].day);
      if (idx < 0) continue;
      var open = asTimeString_(rows[i].open);
      var close = asTimeString_(rows[i].close);
      var openMin = timeToMinutes_(open);
      var closeMin = timeToMinutes_(close);
      var active =
        isListedActive_(rows[i].active) && openMin >= 0 && closeMin > openMin;
      byDay[idx] = {
        dayIndex: idx,
        label: DAY_LABELS[idx],
        open: active ? open : '',
        close: active ? close : '',
        active: active
      };
    }
  }
  var out = [];
  var d;
  for (d = 0; d < 7; d++) {
    out.push(
      byDay[d] || { dayIndex: d, label: DAY_LABELS[d], open: '', close: '', active: false }
    );
  }
  return out;
}

function readBlocked_(ss) {
  var sheet = findSheet_(ss, ['ימים חסומים', 'תאריכים חסומים', 'חסומים']);
  if (!sheet) return [];
  var rows = readObjects_(sheet, BLOCKED_FIELDS);
  var seen = {};
  var out = [];
  var i;
  for (i = 0; i < rows.length; i++) {
    var date = asDateString_(rows[i].date);
    if (!date || seen[date]) continue;
    seen[date] = true;
    out.push({ date: date, reason: cellText_(rows[i].reason).substring(0, 80) });
  }
  out.sort(function (a, b) {
    return a.date < b.date ? -1 : a.date > b.date ? 1 : 0;
  });
  return out;
}

function readGallery_(ss, photos) {
  photos = photos || { map: null, files: [] };
  var sheet = findSheet_(ss, ['גלריה', 'תמונות']);
  var out = [];
  if (sheet) {
    var rows = readObjects_(sheet, GALLERY_FIELDS);
    var i;
    for (i = 0; i < rows.length; i++) {
      if (!isListedActive_(rows[i].active)) continue;
      var imageRaw = cellText_(rows[i].image).substring(0, 800);
      if (!imageRaw) continue;
      var image = resolvePhoto_(imageRaw, photos.map).substring(0, 800);
      if (!image) continue;
      out.push({
        title: cellText_(rows[i].title).substring(0, 80),
        image: image,
        caption: cellText_(rows[i].caption).substring(0, 200)
      });
    }
  }
  if (!out.length && photos.files && photos.files.length) return galleryFromFolder_(photos.files);
  return out;
}

/**
 * תמונות מתיקיית דרייב. PHOTOS_FOLDER_ID ריק = אין תיקייה, והאתר נשאר על images/ ועל כתובות https.
 * המפה: שם קובץ בלי תלות באותיות גדולות, עם סיומת וגם בלי.
 */
function loadPhotos_() {
  var folderId = scriptProp_('PHOTOS_FOLDER_ID');
  if (!folderId) return { map: null, files: [] };
  if (!/^[A-Za-z0-9_-]{10,}$/.test(folderId)) {
    Logger.log('PHOTOS_FOLDER_ID לא תקין');
    return { map: {}, files: [] };
  }
  try {
    var listed = listDriveImages_(folderId);
    listed.sort(function (a, b) {
      var left = a.name.toLowerCase();
      var right = b.name.toLowerCase();
      if (left < right) return -1;
      if (left > right) return 1;
      return 0;
    });
    var map = {};
    var files = [];
    var i;
    for (i = 0; i < listed.length; i++) {
      var url = driveFileUrl_(listed[i].id);
      files.push({ name: listed[i].name, url: url });
      indexPhotoName_(map, listed[i].name, url);
    }
    return { map: map, files: files };
  } catch (err) {
    Logger.log(err && err.message ? err.message : err);
    return { map: {}, files: [] };
  }
}

function listDriveImages_(folderId) {
  var drive = driveService_();
  if (!drive) {
    throw new Error('שירות Drive לא מופעל. ודאו ש-appsscript.json כולל את Drive ואת ההרשאה drive.readonly.');
  }
  var files = [];
  var pageToken = '';
  var guard = 0;
  while (guard < 6 && files.length < 300) {
    guard++;
    var options = {
      q: "'" + folderId + "' in parents and trashed = false and mimeType contains 'image/'",
      pageSize: 100,
      fields: 'nextPageToken, files(id, name, mimeType)',
      supportsAllDrives: true,
      includeItemsFromAllDrives: true
    };
    if (pageToken) options.pageToken = pageToken;
    var response = drive.Files.list(options);
    var batch = [];
    if (response && response.files) batch = response.files;
    else if (response && response.items) batch = response.items;
    var i;
    for (i = 0; i < batch.length && files.length < 300; i++) {
      var mime = String(batch[i].mimeType || '');
      var name = String(batch[i].name || '').trim();
      var id = String(batch[i].id || '').trim();
      if (mime.indexOf('image/') !== 0 || !name || !/^[A-Za-z0-9_-]+$/.test(id)) continue;
      files.push({ id: id, name: name });
    }
    pageToken = response && response.nextPageToken ? String(response.nextPageToken) : '';
    if (!pageToken) break;
  }
  return files;
}

function driveService_() {
  if (typeof Drive === 'undefined' || !Drive || !Drive.Files || !Drive.Files.list) return null;
  return Drive;
}

function driveFileUrl_(fileId) {
  return 'https://lh3.googleusercontent.com/d/' + fileId + '=w1600';
}

function indexPhotoName_(map, name, url) {
  var full = normalizePhotoKey_(name);
  if (!full) return;
  if (!map[full]) map[full] = url;
  var dot = full.lastIndexOf('.');
  if (dot > 0) {
    var bare = full.substring(0, dot);
    if (bare && !map[bare]) map[bare] = url;
  }
}

function normalizePhotoKey_(name) {
  return String(name || '')
    .replace(/[\u200e\u200f\ufeff]/g, '')
    .trim()
    .toLowerCase();
}

function resolvePhoto_(raw, photoMap) {
  var value = String(raw == null ? '' : raw)
    .replace(/[\u200e\u200f\ufeff]/g, '')
    .trim();
  if (!value) return value;
  // קישורי שיתוף של דרייב מומרים גם כשאין תיקיית תמונות מוגדרת (photoMap ריק).
  var driveId = extractDriveFileId_(value);
  if (driveId) return driveFileUrl_(driveId);
  if (!photoMap) return value;
  if (/^https?:\/\//i.test(value)) return value;
  if (/^(?:\.\/|\/)?images\//i.test(value)) return value;
  if (value.indexOf('/') !== -1 || value.indexOf('\\') !== -1) return value;
  var key = normalizePhotoKey_(value);
  if (photoMap[key]) return photoMap[key];
  var dot = key.lastIndexOf('.');
  if (dot > 0 && photoMap[key.substring(0, dot)]) return photoMap[key.substring(0, dot)];
  return value;
}

function extractDriveFileId_(value) {
  var text = String(value || '').trim();
  if (!/drive\.google\.com|docs\.google\.com|googleusercontent\.com/i.test(text)) return '';
  var patterns = [
    /\/file\/d\/([A-Za-z0-9_-]{10,})/i,
    /googleusercontent\.com\/d\/([A-Za-z0-9_-]{10,})/i,
    /[?&]id=([A-Za-z0-9_-]{10,})/i
  ];
  var i;
  for (i = 0; i < patterns.length; i++) {
    var match = text.match(patterns[i]);
    if (match) return match[1];
  }
  return '';
}

function photoStem_(name) {
  var text = String(name || '').trim();
  var dot = text.lastIndexOf('.');
  if (dot > 0) text = text.substring(0, dot);
  return text.substring(0, 80);
}

function galleryFromFolder_(files) {
  var out = [];
  var i;
  for (i = 0; i < files.length; i++) {
    var stem = photoStem_(files[i].name);
    if (!stem || !files[i].url) continue;
    out.push({
      title: stem,
      image: files[i].url,
      caption: stem.substring(0, 200)
    });
  }
  return out;
}

function readBookings_(sheet, slotMinutes) {
  var rows = readObjects_(sheet, BOOKING_FIELDS);
  var out = [];
  var i;
  for (i = 0; i < rows.length; i++) {
    var time = asTimeString_(rows[i].time);
    var start = time ? timeToMinutes_(time) : -1;
    var duration = parseDuration_(rows[i].duration);
    if (!finite_(duration) || duration <= 0) duration = slotMinutes;
    var price = parseNumber_(rows[i].price);
    out.push({
      code: normalizeCode_(cellText_(rows[i].code)),
      date: asDateString_(rows[i].date),
      time: time,
      start: start,
      end: start >= 0 ? start + duration : -1,
      duration: duration,
      price: finite_(price) ? price : '',
      treatment: cellText_(rows[i].treatments),
      name: cellText_(rows[i].name),
      phone: cellText_(rows[i].phone).replace(/^'+/, ''),
      email: cellText_(rows[i].email),
      family: cellText_(rows[i].family),
      notes: cellText_(rows[i].notes),
      status: cellText_(rows[i].status),
      cancelled: isCancelledStatus_(rows[i].status),
      row: rows[i]._row
    });
  }
  return out;
}

function readObjects_(sheet, fields) {
  var range = sheet.getDataRange();
  var values = range.getValues();
  // תאים שגוגל המירה לתאריך או שעה מגיעים כ-Date עם הסטת אזור זמן (למשל 16:00 ← 18:20).
  // לכן לתאים כאלה לוקחים את הטקסט שמוצג בגיליון.
  var shown = range.getDisplayValues();
  if (!values || values.length < 2) return [];
  var headers = values[0];
  var index = {};
  Object.keys(fields).forEach(function (key) {
    index[key] = colIndex_(headers, fields[key]);
  });
  var out = [];
  var r;
  for (r = 1; r < values.length; r++) {
    var row = values[r];
    if (rowIsBlank_(row)) continue;
    var obj = { _row: r + 1 };
    Object.keys(index).forEach(function (key) {
      if (index[key] === -1) {
        obj[key] = '';
        return;
      }
      var cell = row[index[key]];
      obj[key] = isDate_(cell) && shown[r] ? shown[r][index[key]] : cell;
    });
    out.push(obj);
  }
  return out;
}

function rowIsBlank_(row) {
  var c;
  for (c = 0; c < row.length; c++) {
    if (String(row[c] == null ? '' : row[c]).trim() !== '') return false;
  }
  return true;
}

function appendMapped_(sheet, fields, values) {
  var matrix = sheet.getDataRange().getValues();
  if (!matrix.length) fail_('חסרה שורת כותרות בלשונית התורים.');
  var headers = matrix[0];
  var row = [];
  var c;
  for (c = 0; c < headers.length; c++) row.push('');
  var required = {
    code: 'קוד',
    date: 'תאריך',
    time: 'שעה',
    treatments: 'טיפולים',
    name: 'שם',
    status: 'סטטוס'
  };
  var missing = [];
  Object.keys(fields).forEach(function (key) {
    var idx = colIndex_(headers, fields[key]);
    if (idx === -1) {
      if (required[key]) missing.push(required[key]);
      return;
    }
    if (idx < row.length && values[key] != null && values[key] !== '') row[idx] = values[key];
  });
  if (missing.length) {
    fail_('בלשונית «תורים» חסרות העמודות: ' + missing.join(', ') + '.');
  }
  // תאריך ושעה נשמרים כטקסט. אחרת גוגל ממירה אותם למספרי תאריך, והשעה נקראת אחר כך עם הסטה.
  var rowNumber = Math.max(sheet.getLastRow(), 1) + 1;
  ['created', 'date', 'time'].forEach(function (key) {
    var idx = colIndex_(headers, fields[key]);
    if (idx !== -1 && idx < row.length) sheet.getRange(rowNumber, idx + 1).setNumberFormat('@');
  });
  sheet.getRange(rowNumber, 1, 1, row.length).setValues([row]);
}

function setMappedCell_(sheet, rowNumber, fields, key, value) {
  var matrix = sheet.getDataRange().getValues();
  if (!matrix.length) return false;
  // cancelledAt נכתב רק לעמודה ששמה זהה בדיוק, כדי שלעולם לא יידרס תאריך התור.
  var idx = key === 'cancelledAt' ? exactColIndex_(matrix[0], fields[key]) : colIndex_(matrix[0], fields[key]);
  if (idx === -1) return false;
  sheet.getRange(rowNumber, idx + 1).setValue(value);
  return true;
}

function columnExists_(sheet, aliases) {
  var matrix = sheet.getDataRange().getValues();
  if (!matrix.length) return false;
  return colIndex_(matrix[0], aliases) !== -1;
}

function daySlots_(model, dateIso, treatment) {
  if (!isRealDate_(dateIso)) return { ok: false, message: 'התאריך לא תקין.' };
  var today = todayIso_();
  var maxDate = addDaysIso_(today, model.settings.daysAhead);
  if (dateIso < today) return { ok: false, message: 'התאריך כבר עבר.' };
  if (dateIso > maxDate) return { ok: false, message: 'התאריך מחוץ לטווח ההזמנה.' };

  var blocked = null;
  var i;
  for (i = 0; i < model.blocked.length; i++) {
    if (model.blocked[i].date === dateIso) {
      blocked = model.blocked[i];
      break;
    }
  }
  if (blocked) {
    var blockedMessage = 'התאריך סגור';
    if (blocked.reason) blockedMessage += ': ' + blocked.reason;
    return { ok: true, slots: [], message: blockedMessage };
  }

  var dayIndex = weekdayIndex_(dateIso);
  var hours = null;
  for (i = 0; i < model.hours.length; i++) {
    if (model.hours[i].dayIndex === dayIndex) {
      hours = model.hours[i];
      break;
    }
  }
  if (!hours || !hours.active) return { ok: true, slots: [], message: 'הספא סגור ביום הזה.' };

  var openMin = timeToMinutes_(hours.open);
  var closeMin = timeToMinutes_(hours.close);
  var nowMin = dateIso === today ? nowMinutes_() : -1;
  var busy = [];
  for (i = 0; i < model.bookings.length; i++) {
    var booking = model.bookings[i];
    if (booking.cancelled || booking.date !== dateIso || booking.start < 0) continue;
    busy.push({ start: booking.start, end: booking.end });
  }
  var slots = computeFreeSlots_(
    openMin,
    closeMin,
    model.settings.slotMinutes,
    treatment.duration,
    busy,
    nowMin
  );
  var message = '';
  if (!slots.length) {
    message =
      treatment.duration > closeMin - openMin
        ? 'הטיפול ארוך משעות הפעילות ביום הזה.'
        : 'אין שעות פנויות ביום הזה.';
  }
  return { ok: true, slots: slots, message: message };
}

function computeFreeSlots_(openMin, closeMin, slotLen, duration, busy, nowMin) {
  var slots = [];
  if (!(slotLen > 0) || !(duration > 0) || !(closeMin > openMin)) return slots;
  var guard = 0;
  var start;
  for (start = openMin; start + duration <= closeMin && guard < 500; start += slotLen) {
    guard++;
    if (nowMin >= 0 && start < nowMin) continue;
    var end = start + duration;
    var clash = false;
    var i;
    for (i = 0; i < busy.length; i++) {
      if (start < busy[i].end && end > busy[i].start) {
        clash = true;
        break;
      }
    }
    if (!clash) slots.push(minutesToTime_(start));
  }
  return slots;
}

function findTreatment_(list, id) {
  var wanted = String(id || '').trim();
  if (!wanted) return null;
  var i;
  for (i = 0; i < list.length; i++) {
    if (list[i].id === wanted) return list[i];
  }
  return null;
}

function requestedId_(payload) {
  if (!payload) return '';
  if (payload.treatmentId) return String(payload.treatmentId).trim();
  if (isArray_(payload.treatmentIds)) {
    if (payload.treatmentIds.length > 1) return null;
    if (payload.treatmentIds.length === 1) return String(payload.treatmentIds[0] || '').trim();
  }
  return '';
}

function uniqueCode_(bookings) {
  var used = {};
  var i;
  for (i = 0; i < bookings.length; i++) {
    if (bookings[i].code) used[bookings[i].code] = true;
  }
  var attempt;
  for (attempt = 0; attempt < 12; attempt++) {
    var code = randomCode_();
    if (!used[code]) return code;
  }
  fail_('לא הצלחנו לייצר קוד תור. נסו שוב.');
}

function randomCode_() {
  var seed = '';
  try {
    seed = String(Utilities.getUuid() || '').replace(/-/g, '');
    seed += String(Utilities.getUuid() || '').replace(/-/g, '');
  } catch (err) {
    seed = '';
  }
  var out = '';
  var i;
  for (i = 0; i < 6; i++) {
    var n = parseInt(seed.substr(i * 2, 2), 16);
    if (!isFinite(n)) n = Math.floor(Math.random() * CODE_ALPHABET.length);
    out += CODE_ALPHABET.charAt(n % CODE_ALPHABET.length);
  }
  return out;
}

function normalizeCode_(value) {
  return String(value || '')
    .toUpperCase()
    .replace(/[\s-]/g, '');
}

function isCode_(code) {
  if (!code || code.length !== 6) return false;
  var i;
  for (i = 0; i < code.length; i++) {
    if (CODE_ALPHABET.indexOf(code.charAt(i)) === -1) return false;
  }
  return true;
}

function normalizeHeader_(value) {
  return String(value == null ? '' : value)
    .replace(/[\u200e\u200f\u202a-\u202e\ufeff]/g, '')
    .replace(/[׳״'"`]/g, '')
    .replace(/[()\[\]{}?؟₪%:/\\]/g, ' ')
    .replace(/[^\S\n]+/g, ' ')
    .trim()
    .toLowerCase();
}

function exactColIndex_(headers, aliases) {
  var targets = [];
  var i;
  for (i = 0; i < aliases.length; i++) {
    var target = normalizeHeader_(aliases[i]);
    if (target) targets.push(target);
  }
  for (i = 0; i < headers.length; i++) {
    if (targets.indexOf(normalizeHeader_(headers[i])) !== -1) return i;
  }
  return -1;
}

function colIndex_(headers, aliases) {
  var norm = [];
  var i;
  for (i = 0; i < headers.length; i++) norm.push(normalizeHeader_(headers[i]));
  var targets = [];
  for (i = 0; i < aliases.length; i++) {
    var target = normalizeHeader_(aliases[i]);
    if (target) targets.push(target);
  }
  var j;
  for (i = 0; i < targets.length; i++) {
    j = norm.indexOf(targets[i]);
    if (j !== -1) return j;
  }
  var hits = [];
  for (j = 0; j < norm.length; j++) {
    if (!norm[j]) continue;
    for (i = 0; i < targets.length; i++) {
      var alias = targets[i];
      if (alias.length < 4) continue;
      if (norm[j].indexOf(alias) !== -1 || (norm[j].length >= 4 && alias.indexOf(norm[j]) !== -1)) {
        hits.push(j);
        break;
      }
    }
  }
  var unique = [];
  for (i = 0; i < hits.length; i++) {
    if (unique.indexOf(hits[i]) === -1) unique.push(hits[i]);
  }
  return unique.length === 1 ? unique[0] : -1;
}

function dayIndexFromName_(value) {
  var name = normalizeHeader_(value).replace(/^יום\s+/, '');
  var map = {
    'ראשון': 0,
    'א': 0,
    sunday: 0,
    'שני': 1,
    'ב': 1,
    monday: 1,
    'שלישי': 2,
    'ג': 2,
    tuesday: 2,
    'רביעי': 3,
    'ד': 3,
    wednesday: 3,
    'חמישי': 4,
    'ה': 4,
    thursday: 4,
    'שישי': 5,
    'ו': 5,
    friday: 5,
    'שבת': 6,
    'ש': 6,
    saturday: 6
  };
  if (Object.prototype.hasOwnProperty.call(map, name)) return map[name];
  return -1;
}

function flagState_(value) {
  if (value === true || value === 1) return true;
  if (value === false || value === 0) return false;
  var text = normalizeHeader_(value);
  if (!text) return null;
  if (['לא', 'לא פעיל', 'no', 'false', '0', 'סגור', 'inactive', 'כבוי', 'off'].indexOf(text) !== -1) {
    return false;
  }
  if (['כן', 'פעיל', 'yes', 'true', '1', 'פתוח', 'active', 'on'].indexOf(text) !== -1) return true;
  return null;
}

function isListedActive_(value) {
  return flagState_(value) !== false;
}

function isCancelledStatus_(value) {
  var text = normalizeHeader_(value);
  if (!text) return false;
  return (
    ['בוטל', 'מבוטל', 'בוטלה', 'מבוטלת', 'cancelled', 'canceled', 'נמחק'].indexOf(text) !== -1
  );
}

function cellText_(value) {
  if (value == null) return '';
  if (typeof value === 'boolean') return value ? 'כן' : 'לא';
  if (typeof value === 'number') return String(value);
  if (isDate_(value)) return Utilities.formatDate(value, TZ, 'yyyy-MM-dd');
  return String(value)
    .replace(/[\u200e\u200f\ufeff]/g, '')
    .trim();
}

function parseNumber_(value) {
  if (typeof value === 'number') return isFinite(value) ? value : NaN;
  var text = String(value == null ? '' : value).trim();
  if (!text) return NaN;
  text = text.replace(/[^\d,.\-]/g, '');
  if (!text || text === '-' || text === '.' || text === ',') return NaN;
  if (text.indexOf(',') !== -1 && text.indexOf('.') === -1) {
    var parts = text.split(',');
    if (parts.length === 2 && parts[1].length > 0 && parts[1].length <= 2) {
      text = parts[0] + '.' + parts[1];
    } else {
      text = text.replace(/,/g, '');
    }
  } else {
    text = text.replace(/,/g, '');
  }
  var number = Number(text);
  return isFinite(number) ? number : NaN;
}

function parseDuration_(value) {
  if (typeof value === 'number') return value > 0 ? Math.round(value) : NaN;
  var text = normalizeHeader_(value);
  if (!text) return NaN;
  if (text === 'שעה' || text === 'שעה אחת') return 60;
  if (text === 'שעתיים') return 120;
  if (text === 'שעה וחצי') return 90;
  var number = parseNumber_(value);
  if (!finite_(number) || number <= 0) return NaN;
  return Math.round(number);
}

function asTimeString_(value) {
  if (isDate_(value)) return Utilities.formatDate(value, TZ, 'HH:mm');
  var text = String(value == null ? '' : value).trim();
  var match = text.match(/(\d{1,2}):(\d{2})(?::\d{2})?\s*([ap])\.?m\.?/i) || text.match(/(\d{1,2}):(\d{2})/);
  if (!match) return '';
  var hour = Number(match[1]);
  var minute = Number(match[2]);
  if (match[3]) {
    var pm = match[3].toLowerCase() === 'p';
    if (hour === 12) hour = pm ? 12 : 0;
    else if (pm) hour += 12;
  }
  if (hour > 23 || minute > 59) return '';
  return pad2_(hour) + ':' + pad2_(minute);
}

function asDateString_(value) {
  if (isDate_(value)) return Utilities.formatDate(value, TZ, 'yyyy-MM-dd');
  var text = String(value == null ? '' : value).trim();
  var iso = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) {
    var isoDate = iso[1] + '-' + iso[2] + '-' + iso[3];
    return isRealDate_(isoDate) ? isoDate : '';
  }
  var local = text.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})/);
  if (local) {
    var localDate = local[3] + '-' + pad2_(local[2]) + '-' + pad2_(local[1]);
    return isRealDate_(localDate) ? localDate : '';
  }
  return '';
}

function isDate_(value) {
  return Object.prototype.toString.call(value) === '[object Date]' && !isNaN(value.getTime());
}

function isRealDate_(iso) {
  var match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return false;
  var year = Number(match[1]);
  var month = Number(match[2]);
  var day = Number(match[3]);
  var date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function weekdayIndex_(iso) {
  var parts = iso.split('-');
  return new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]))).getUTCDay();
}

function addDaysIso_(iso, days) {
  var parts = iso.split('-');
  var date = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]) + Number(days)));
  return date.getUTCFullYear() + '-' + pad2_(date.getUTCMonth() + 1) + '-' + pad2_(date.getUTCDate());
}

function timeToMinutes_(hhmm) {
  var parts = String(hhmm || '').split(':');
  if (parts.length < 2) return -1;
  var hour = Number(parts[0]);
  var minute = Number(parts[1]);
  if (!isFinite(hour) || !isFinite(minute) || hour < 0 || hour > 23 || minute < 0 || minute > 59) {
    return -1;
  }
  return hour * 60 + minute;
}

function minutesToTime_(mins) {
  return pad2_(Math.floor(mins / 60)) + ':' + pad2_(mins % 60);
}

function pad2_(number) {
  number = Number(number);
  return (number < 10 ? '0' : '') + number;
}

function nowDate_() {
  return new Date();
}

function todayIso_() {
  return Utilities.formatDate(nowDate_(), TZ, 'yyyy-MM-dd');
}

function nowMinutes_() {
  return timeToMinutes_(Utilities.formatDate(nowDate_(), TZ, 'HH:mm'));
}

function clampInt_(value, fallback, min, max) {
  var number = parseInt(String(value == null ? '' : value).replace(/[^\d]/g, ''), 10);
  if (!number) return fallback;
  if (number < min) return min;
  if (number > max) return max;
  return number;
}

function finite_(number) {
  return typeof number === 'number' && isFinite(number);
}

function cleanText_(value, max) {
  var text = String(value == null ? '' : value)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .trim();
  if (text.length > max) text = text.substring(0, max);
  return text;
}

function hasLetterOrDigit_(value) {
  return /[\p{L}\p{N}]/u.test(String(value || ''));
}

function isPhone_(value) {
  if (!/^[0-9+\-()\s]+$/.test(value)) return false;
  var digits = value.replace(/\D/g, '');
  return digits.length >= 7 && digits.length <= 15;
}

function isEmail_(value) {
  if (!value || value.length > 120) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function safeCell_(value) {
  var text = String(value == null ? '' : value);
  if (/^[=+\-@]/.test(text)) return "'" + text;
  return text;
}

function isArray_(value) {
  return Object.prototype.toString.call(value) === '[object Array]';
}
