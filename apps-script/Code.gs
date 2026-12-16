/**
 * ספא משפחתי — שרת ההזמנות.
 *
 * Web App שקורא וכותב לגיליון «ספא – ניהול».
 * הטקסטים, הטיפולים, השעות, הימים החסומים והגלריה חיים בגיליון.
 * כתובות הדוא"ל להתראות: המפתח «מיילים להתראות» בלשונית «הגדרות» (כמה כתובות מופרדות בפסיק,
 * נקודה-פסיק, רווח או שורה חדשה). אם הוא ריק — Script Property בשם NOTIFY_EMAILS.
 * הכתובות לא נשלחות לאתר ב-catalog.
 * בכל תור חדש ובכל ביטול יוצא מייל אחד לכל הנמענים: מה השתנה, ולוח כל התורים הקרובים המאושרים.
 * תמונות יכולות לבוא מתיקיית דרייב שב-PHOTOS_FOLDER_ID, בלי להעלות קבצים ל-GitHub.
 *
 * פעולות: catalog, slots, book, cancel, feedbackInfo, feedback.
 * book, cancel ו-feedback רצים רק מ-POST. book ו-cancel רצים בתוך LockService כדי שלא יישבו שני תורים על אותה שעה.
 * המחיר ומשך הטיפול נקראים תמיד מלשונית «טיפולים», לא מהדפדפן.
 *
 * טיפולים: עמודה A («מזהה») מחזיקה היום את שם המטפלת, ולכן היא לא ייחודית.
 * המזהה של כל טיפול הוא «row-<מספר השורה>», והשם בעמודה A יוצא לאתר כ-therapist.
 * משוב: feedback.html שולח action «feedback». התשובות נשמרות בלשונית «משובים» רק אם היא קיימת
 * (הקוד לא יוצר אותה), ובכל מקרה יוצא מייל לנמעני «מיילים להתראות».
 */
'use strict';

var DEFAULT_SPREADSHEET_ID = '1o1bXChuKowq75DJDHJr7bj3hcUM9ANtQLjPYqpB7Hy8';
var TZ = 'Asia/Jerusalem';
var CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
var MAX_DAYS_AHEAD = 365;
var DAY_LABELS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];

var TREATMENT_FIELDS = {
  // עמודה A. בעבר מזהה טכני (T01), היום שם המטפלת. נקראת כמזהה ישן וגם כשם המטפלת.
  id: ['מזהה', 'קוד טיפול', 'id'],
  // אם תתווסף פעם עמודה ייעודית לשם המטפלת — היא גוברת על עמודה A.
  therapist: ['מטפלת', 'מטפל', 'שם המטפלת', 'שם המטפל'],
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

/** לשונית המשובים (לא נוצרת אוטומטית). הכותרות מותאמות בדיוק, בלי התאמה חופשית, כי «מטפלת» ו«המטפלת» דומות. */
var FEEDBACK_SHEET_NAMES = ['משובים', 'משוב'];
var FEEDBACK_COLUMNS = [
  { key: 'sentAt', header: 'נשלח ב', aliases: ['נשלח ב', 'נשלח', 'תאריך שליחה'] },
  { key: 'code', header: 'קוד תור', aliases: ['קוד תור', 'קוד'] },
  { key: 'name', header: 'שם', aliases: ['שם', 'שם ממלא המשוב'] },
  { key: 'treatment', header: 'טיפול', aliases: ['טיפול', 'שם הטיפול'] },
  { key: 'therapist', header: 'מטפלת', aliases: ['מטפלת', 'שם המטפלת', 'מטפל'] },
  { key: 'treatmentDate', header: 'תאריך הטיפול', aliases: ['תאריך הטיפול', 'תאריך התור', 'תאריך'] },
  { key: 'overall', header: 'דירוג כללי', aliases: ['דירוג כללי', 'חוויה כללית', 'דירוג'] },
  { key: 'atmosphere', header: 'אווירה', aliases: ['אווירה'] },
  { key: 'cleanliness', header: 'ניקיון', aliases: ['ניקיון', 'נקיון'] },
  { key: 'therapistRating', header: 'המטפלת', aliases: ['המטפלת', 'דירוג המטפלת'] },
  { key: 'recommend', header: 'ממליצים', aliases: ['ממליצים', 'ממליצים?', 'המלצה'] },
  { key: 'message', header: 'משוב', aliases: ['משוב', 'משוב כתוב', 'הערות'] }
];
var FEEDBACK_RECOMMEND = { yes: 'כן', maybe: 'אולי', no: 'לא' };
var FEEDBACK_MAX_MESSAGE = 2000;

/** קובץ הלוגו בתיקיית התמונות בדרייב. הוא הלוגו של האתר, לא תמונה לגלריה. */
var LOGO_FILE_IDS = ['1bUSd9gr9_MCSxnNvkp_KY-DSqlyq4VFC'];
var LOGO_STEMS = ['לוגו', 'logo'];

/**
 * הרצה חד-פעמית מהעורך של Apps Script (Run > setupProperties).
 *
 * הדרך המומלצת, בלי לכתוב כתובות בקובץ:
 * Project Settings > Script properties
 *   SPREADSHEET_ID   = מזהה הגיליון (אם רוצים מזהה אחר מהברירת המחדל)
 *   NOTIFY_EMAILS    = כתובות מופרדות בפסיק. גיבוי בלבד: אם בלשונית «הגדרות» מולא «מיילים להתראות»,
 *                      הכתובות משם גוברות. רק הן מקבלות דוא"ל על תור חדש ועל ביטול.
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
    if (action === 'feedbackinfo') return feedbackInfo_(payload);
    if (action === 'feedback') {
      if (method !== 'post') {
        return { ok: false, error: 'את הפעולה הזו שולחים רק בבקשת POST.' };
      }
      return feedback_(payload);
    }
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
  var treatments = [];
  var i;
  for (i = 0; i < model.treatments.length; i++) {
    // רשימת שדות מפורשת: המזהה הישן (legacyId) נשאר פנימי.
    var t = model.treatments[i];
    treatments.push({
      id: t.id,
      category: t.category,
      name: t.name,
      therapist: t.therapist,
      description: t.description,
      duration: t.duration,
      price: t.price,
      image: resolvePhoto_(t.image, photos.map).substring(0, 800)
    });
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
    treatments: treatments,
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
      Logger.log('mail failed: ' + (err && err.message ? err.message : err));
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
      Logger.log('mail failed: ' + (err && err.message ? err.message : err));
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
      therapist: treatment.therapist || '',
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

/* ---------------------------------------------------------------------------
 * משוב
 * ------------------------------------------------------------------------- */

/** התור לפי קוד: קודם תור פעיל, אחרת גם מבוטל. null אם לא נמצא. */
function findBookingByCode_(bookings, code) {
  var fallback = null;
  var i;
  for (i = 0; i < bookings.length; i++) {
    if (bookings[i].code !== code) continue;
    if (!bookings[i].cancelled) return bookings[i];
    if (!fallback) fallback = bookings[i];
  }
  return fallback;
}

/**
 * מתור שמור («עיסוי גוף (row-2)», «עיסוי גוף (אגם)», «עיסוי גוף») → { treatment, therapist }.
 * 1. (row-N) → הטיפול בשורה הזו.
 * 2. אחרת לפי שם הטיפול, אם הוא חד-משמעי (או שהסוגריים מכריעים בין כמה טיפולים באותו שם).
 * 3. טיפול שכבר לא קיים: הסוגריים, אם יש בהם שם בעברית. אחרת המטפלת נשארת ריקה.
 */
function bookingTreatmentInfo_(label, treatments) {
  var text = String(label == null ? '' : label).replace(/\s+/g, ' ').trim();
  var m = /^(.*?)\s*\(([^()]*)\)\s*$/.exec(text);
  var namePart = m ? m[1].trim() : text;
  var paren = m ? m[2].trim() : '';
  var list = treatments || [];
  var i;
  if (/^row-\d+$/.test(paren)) {
    for (i = 0; i < list.length; i++) {
      if (list[i].id === paren) return { treatment: namePart || list[i].name, therapist: list[i].therapist || '' };
    }
  }
  var byName = [];
  for (i = 0; i < list.length; i++) {
    if (namePart && list[i].name === namePart) byName.push(list[i]);
  }
  if (byName.length === 1) return { treatment: namePart, therapist: byName[0].therapist || '' };
  if (byName.length > 1 && paren) {
    for (i = 0; i < byName.length; i++) {
      if (byName[i].legacyId === paren || byName[i].therapist === paren) {
        return { treatment: namePart, therapist: byName[i].therapist || '' };
      }
    }
  }
  var therapist = paren && /[\u0590-\u05FF]/.test(paren) ? paren.substring(0, 60) : '';
  if (!therapist && byName.length > 1) {
    // כמה טיפולים באותו שם: אם לכולם אותה מטפלת — זו היא.
    var same = byName[0].therapist || '';
    for (i = 1; i < byName.length; i++) {
      if ((byName[i].therapist || '') !== same) same = '';
    }
    therapist = same;
  }
  return { treatment: namePart || text, therapist: therapist };
}

/** קוד → התור והטיפול שלו, לשימוש פנימי (כולל טלפון ודוא"ל — לא לשלוח החוצה). */
function lookupFeedbackBooking_(code) {
  var ss = openSpreadsheet_();
  var settings = readSettings_(ss);
  var bookings = readBookings_(bookingsSheet_(ss), settings.slotMinutes);
  var booking = findBookingByCode_(bookings, code);
  if (!booking) return { ss: ss, settings: settings, booking: null, info: null };
  var treatments = [];
  try {
    treatments = readTreatments_(ss);
  } catch (err) {
    treatments = [];
  }
  return { ss: ss, settings: settings, booking: booking, info: bookingTreatmentInfo_(booking.treatment, treatments) };
}

/** למילוי מראש בטופס המשוב. מחזיר רק שם, טיפול, מטפלת, תאריך ושעה — לעולם לא טלפון או דוא"ל. */
function feedbackInfo_(payload) {
  var code = normalizeCode_(payload && payload.code);
  if (!isCode_(code)) return { ok: false, error: 'הקוד בנוי מ-6 תווים, בלי 0, 1, O, I או L.' };
  var found = lookupFeedbackBooking_(code);
  if (!found.booking) return { ok: true, found: false };
  return {
    ok: true,
    found: true,
    name: String(found.booking.name || '').substring(0, 80),
    treatment: String(found.info.treatment || '').substring(0, 80),
    therapist: String(found.info.therapist || '').substring(0, 60),
    date: found.booking.date || '',
    time: found.booking.time || ''
  };
}

/** 1–5 → מספר. ריק → 0 (לא דורג). כל דבר אחר → NaN. */
function parseRating_(value) {
  if (value == null || value === '' || value === 0 || value === '0') return 0;
  var n = Number(value);
  if (!isFinite(n) || Math.round(n) !== n || n < 1 || n > 5) return NaN;
  return n;
}

function feedback_(payload) {
  payload = payload || {};
  // מלכודת לבוטים: שדה נסתר שאדם לא רואה. תשובה «הצליח» בלי לשמור ובלי מייל.
  if (cleanText_(payload.website, 200) || cleanText_(payload.hp, 200)) return { ok: true };

  var code = normalizeCode_(payload.code);
  if (!isCode_(code)) return { ok: false, error: 'הקוד בנוי מ-6 תווים, בלי 0, 1, O, I או L.' };
  var overall = parseRating_(payload.overall);
  if (!(overall >= 1)) return { ok: false, error: 'נא לדרג את החוויה הכללית (1 עד 5 כוכבים).' };
  var atmosphere = parseRating_(payload.atmosphere);
  var cleanliness = parseRating_(payload.cleanliness);
  var therapistRating = parseRating_(payload.therapistRating);
  if (isNaN(atmosphere) || isNaN(cleanliness) || isNaN(therapistRating)) {
    return { ok: false, error: 'אחד הדירוגים לא תקין.' };
  }
  var recommendKey = String(payload.recommend == null ? '' : payload.recommend).trim().toLowerCase();
  if (recommendKey && !FEEDBACK_RECOMMEND.hasOwnProperty(recommendKey)) {
    return { ok: false, error: 'התשובה ל«ממליצים עלינו?» לא תקינה.' };
  }
  var recommend = recommendKey ? FEEDBACK_RECOMMEND[recommendKey] : '';
  var rawMessage = String(payload.message == null ? '' : payload.message);
  if (rawMessage.length > FEEDBACK_MAX_MESSAGE + 200) return { ok: false, error: 'המשוב ארוך מדי.' };
  var message = cleanText_(rawMessage, FEEDBACK_MAX_MESSAGE);
  var name = cleanText_(payload.name, 80).replace(/\s+/g, ' ');

  var found = lookupFeedbackBooking_(code);
  if (!found.booking) return { ok: false, error: 'לא מצאנו תור עם הקוד הזה. בדקו את הקוד ונסו שוב.' };
  if (!name) name = String(found.booking.name || '').substring(0, 80);
  if (name.length < 2 || !hasLetterOrDigit_(name)) return { ok: false, error: 'נא למלא שם.' };

  var fb = {
    code: code,
    name: name,
    treatment: found.info.treatment,
    therapist: found.info.therapist,
    date: found.booking.date,
    time: found.booking.time,
    status: found.booking.status,
    overall: overall,
    atmosphere: atmosphere,
    cleanliness: cleanliness,
    therapistRating: therapistRating,
    recommend: recommend,
    message: message
  };

  try {
    var stored = withLock_(function () {
      return { ok: storeFeedback_(found.ss, fb) };
    });
    if (!stored || !stored.ok) Logger.log('feedback not stored (no «משובים» tab or busy): ' + code);
  } catch (err) {
    Logger.log('feedback store failed: ' + (err && err.message ? err.message : err));
  }

  try {
    notifyFeedback_(found.settings, fb);
  } catch (err) {
    Logger.log('feedback mail failed: ' + (err && err.message ? err.message : err));
  }
  return { ok: true };
}

/**
 * שורה חדשה בלשונית «משובים». אם הלשונית לא קיימת — מחזיר false ולא יוצר אותה.
 * לשונית קיימת וריקה מקבלת שורת כותרות.
 */
function storeFeedback_(ss, fb) {
  var sheet = findSheet_(ss, FEEDBACK_SHEET_NAMES);
  if (!sheet) return false;
  var matrix = sheet.getDataRange().getValues();
  var headers = matrix.length ? matrix[0] : [];
  var i;
  if (!headers.length || rowIsBlank_(headers)) {
    headers = FEEDBACK_COLUMNS.map(function (c) { return c.header; });
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  }
  var values = {
    sentAt: Utilities.formatDate(nowDate_(), TZ, 'yyyy-MM-dd HH:mm'),
    code: fb.code,
    name: safeCell_(fb.name),
    treatment: safeCell_(fb.treatment),
    therapist: safeCell_(fb.therapist),
    treatmentDate: fb.date ? fb.date + (fb.time ? ' ' + fb.time : '') : '',
    overall: fb.overall,
    atmosphere: fb.atmosphere || '',
    cleanliness: fb.cleanliness || '',
    therapistRating: fb.therapistRating || '',
    recommend: fb.recommend,
    message: safeCell_(fb.message)
  };
  var row = [];
  var textCols = [];
  var mapped = 0;
  for (i = 0; i < headers.length; i++) row.push('');
  FEEDBACK_COLUMNS.forEach(function (col) {
    var idx = exactColIndex_(headers, col.aliases);
    if (idx === -1) return;
    mapped++;
    row[idx] = values[col.key];
    if (col.key === 'sentAt' || col.key === 'treatmentDate' || col.key === 'code') textCols.push(idx);
  });
  if (!mapped) {
    // כותרות לא מוכרות: כותבים בסדר הקבוע.
    row = FEEDBACK_COLUMNS.map(function (col) { return values[col.key]; });
    textCols = [0, 1, 5];
  }
  var rowNumber = Math.max(sheet.getLastRow(), 1) + 1;
  for (i = 0; i < textCols.length; i++) sheet.getRange(rowNumber, textCols[i] + 1).setNumberFormat('@');
  sheet.getRange(rowNumber, 1, 1, row.length).setValues([row]);
  return true;
}

function notifyFeedback_(settings, fb) {
  var list = notifyRecipients_(settings);
  if (!list.length) {
    Logger.log('feedback: no notify recipients');
    return;
  }
  var email = buildFeedbackEmail_(fb, settings, nowDate_());
  MailApp.sendEmail({
    to: list.join(','),
    subject: email.subject,
    body: email.body,
    htmlBody: email.htmlBody,
    name: emailSiteName_(settings)
  });
}

/**
 * דוא"ל לבנות המשפחה על תור חדש או ביטול, עם לוח התורים הקרובים המעודכן.
 * נקרא אחרי הכתיבה שבתוך הנעילה, וקורא את הגיליון מחדש כדי שהלוח ישקף את המצב החדש.
 * כל שגיאה כאן נבלעת אצל הקורא (book_ / cancel_) ולא מפילה את התשובה לאתר.
 */
function notify_(type, booking) {
  var ss = openSpreadsheet_();
  var settings = readSettings_(ss);
  var list = notifyRecipients_(settings);
  if (!list.length) return;

  var bookings = readBookings_(bookingsSheet_(ss), settings.slotMinutes);
  var upcoming = upcomingBookings_(bookings, todayIso_());
  var email = buildScheduleEmail_(type, booking, upcoming, settings, nowDate_());

  var message = {
    to: list.join(','),
    subject: email.subject,
    body: email.body,
    htmlBody: email.htmlBody,
    name: emailSiteName_(settings)
  };
  if (booking && booking.email && isEmail_(booking.email)) message.replyTo = booking.email;
  MailApp.sendEmail(message);
}

/** הנמענים: «מיילים להתראות» מלשונית «הגדרות», ואם ריק — NOTIFY_EMAILS מ-Script Properties. */
function notifyRecipients_(settings) {
  var list = settings && isArray_(settings.notifyEmails) ? settings.notifyEmails : [];
  if (list.length) return list;
  return parseEmailList_(scriptProp_('NOTIFY_EMAILS'));
}

/** מחרוזת חופשית → מערך כתובות תקינות, בלי כפילויות (בלי תלות באותיות גדולות). */
function parseEmailList_(raw) {
  var parts = String(raw == null ? '' : raw)
    .replace(/[‎‏‪-‮﻿]/g, '')
    .split(/[\s,;]+/);
  var seen = {};
  var out = [];
  var i;
  for (i = 0; i < parts.length; i++) {
    var item = parts[i]
      .replace(/^mailto:/i, '')
      .replace(/^[<("']+|[>)"'.]+$/g, '')
      .trim();
    if (!isEmail_(item)) continue;
    var key = item.toLowerCase();
    if (seen[key]) continue;
    seen[key] = true;
    out.push(item);
  }
  return out;
}

/** תורים מאושרים מהיום (כולל) והלאה, לפי תאריך ושעה. */
function upcomingBookings_(bookings, todayIso) {
  var out = [];
  var i;
  for (i = 0; i < (bookings || []).length; i++) {
    var b = bookings[i];
    if (!b || b.cancelled || !b.date || b.date < todayIso) continue;
    out.push(b);
  }
  return sortBookings_(out);
}

function sortBookings_(list) {
  return list.slice().sort(function (a, b) {
    var left = String(a.date || '') + ' ' + String(a.time || '99:99');
    var right = String(b.date || '') + ' ' + String(b.time || '99:99');
    if (left < right) return -1;
    if (left > right) return 1;
    return 0;
  });
}

var EMAIL_DEFAULT_SITE_NAME = 'ספא משפחתי';
var EMAIL_DEFAULT_HERO = 'https://shlomilieber.github.io/family-spa/assets/images/email-hero.jpg';
// הלוגו של ספאדום (לוגו.jpeg בתיקיית «תמונות» בדרייב, משותפת לצפייה לכל מי שיש לו קישור).
var EMAIL_LOGO_URL = 'https://lh3.googleusercontent.com/d/1bUSd9gr9_MCSxnNvkp_KY-DSqlyq4VFC=w400';
var EMAIL_LOGO_SIZE = 132;

/** הלוגו בראש המייל, מעל שם הספא. */
function emailLogoHtml_() {
  return (
    '<img src="' + EMAIL_LOGO_URL + '" width="' + EMAIL_LOGO_SIZE + '" height="' + EMAIL_LOGO_SIZE + '" alt="" ' +
      'style="display:block;width:' + EMAIL_LOGO_SIZE + 'px;height:' + EMAIL_LOGO_SIZE + 'px;margin:0 auto 18px auto;' +
      'border-radius:50%;border:3px solid #ffffff;background-color:#ffffff;">'
  );
}
var EMAIL_SITE_URL = 'https://shlomilieber.github.io/family-spa/';
var EMAIL_COLORS = {
  linen: '#f6f1ea',
  sand: '#e9dfd1',
  sage: '#3d5a47',
  champagne: '#c9a96e',
  charcoal: '#2b2723',
  paper: '#fffdf9',
  muted: '#7a7068'
};
var EMAIL_FONT = "Arial, Helvetica, 'Segoe UI', sans-serif";
var EMAIL_TITLE_FONT = "Georgia, 'Times New Roman', Arial, serif";

function emailSiteName_(settings) {
  var name = String((settings && settings.siteName) || '')
    .replace(/[\r\n]+/g, ' ')
    .trim();
  return name || EMAIL_DEFAULT_SITE_NAME;
}

/** כתובת תמונת הכותרת: http(s) בלבד ובלי תווים ששוברים CSS או HTML. אחרת תמונת ברירת המחדל. */
function emailHeroUrl_(settings) {
  var raw = String((settings && settings.heroImage) || '').trim();
  if (raw && typeof resolvePhoto_ === 'function') raw = resolvePhoto_(raw, null);
  if (/^https?:\/\/[^\s"'()<>\\]+$/i.test(raw)) return raw;
  return EMAIL_DEFAULT_HERO;
}

function escapeHtml_(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** טקסט חופשי (הערות) → HTML מוגן, עם שבירת שורות. */
function escapeMultiline_(value) {
  return escapeHtml_(value).replace(/\r\n|\r|\n/g, '<br>');
}

/** קישור tel: — רק ספרות ו-+ בהתחלה. */
function telHref_(phone) {
  var text = String(phone == null ? '' : phone).trim();
  var digits = text.replace(/[^\d]/g, '');
  if (digits.length < 7) return '';
  return 'tel:' + (text.charAt(0) === '+' ? '+' : '') + digits;
}

/** «עיסוי שוודי (massage)» → «עיסוי שוודי». המזהה הטכני לא נחוץ במייל. */
function displayTreatment_(label) {
  var text = String(label == null ? '' : label).trim();
  var stripped = text.replace(/\s*\([A-Za-z0-9_\-]+\)\s*$/, '');
  return stripped || text;
}

function gregorianLabel_(iso) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  if (!m) return String(iso || '');
  return m[3] + '.' + m[2] + '.' + m[1];
}

function weekdayLabel_(iso) {
  if (!isRealDate_(String(iso || ''))) return '';
  return 'יום ' + DAY_LABELS[weekdayIndex_(iso)];
}

/** «יום ראשון, 03.01.2027 · כ״ד טבת תשפ״ז» */
function dayHeading_(iso) {
  var parts = [];
  var weekday = weekdayLabel_(iso);
  var head = (weekday ? weekday + ', ' : '') + gregorianLabel_(iso);
  parts.push(head);
  var hebrew = hebrewDate_(iso);
  if (hebrew) parts.push(hebrew.full);
  return parts.join(' · ');
}

function endTime_(booking) {
  var start = timeToMinutes_(booking && booking.time);
  var duration = Number(booking && booking.duration);
  if (start < 0 || !(duration > 0)) return '';
  var end = start + Math.round(duration);
  if (end >= 24 * 60) return '';
  return minutesToTime_(end);
}

function durationLabel_(duration) {
  var n = Number(duration);
  if (!(n > 0)) return '';
  return Math.round(n) + ' דק׳';
}

function timeRange_(booking) {
  var time = String((booking && booking.time) || '');
  var end = endTime_(booking);
  return end ? time + '–' + end : time;
}

function formatStamp_(now) {
  if (typeof now === 'string') return now;
  if (isDate_(now)) {
    try {
      return Utilities.formatDate(now, TZ, 'dd.MM.yyyy HH:mm');
    } catch (err) {
      return '';
    }
  }
  return '';
}

function upcomingCountLabel_(count) {
  if (count === 1) return 'סה״כ תור 1 קרוב מאושר';
  return 'סה״כ ' + count + ' תורים קרובים מאושרים';
}

/**
 * בונה את המייל. פונקציה טהורה (חוץ מ-Utilities.formatDate כש-now הוא Date) — נבדקת ב-node.
 * type: 'new' | 'cancel'
 * booking: התור שגרם להודעה { code, date, time, treatment, duration, name, phone, family, email, notes }
 * upcoming: תורים מאושרים מהיום והלאה (אחרי השינוי)
 * settings: { siteName, tagline, heroImage }
 * now: Date או מחרוזת מוכנה לתצוגה
 * מחזיר { subject, body, htmlBody }
 */
function buildScheduleEmail_(type, booking, upcoming, settings, now) {
  var isCancel = type === 'cancel';
  var b = booking || {};
  var list = sortBookings_(upcoming || []);
  var siteName = emailSiteName_(settings);
  var tagline = String((settings && settings.tagline) || '').trim() || 'לוח התורים המעודכן';
  var hero = emailHeroUrl_(settings);
  var stamp = formatStamp_(now);
  var C = EMAIL_COLORS;

  var subject = (isCancel
    ? '❌ בוטל תור ב-' + siteName + ' — לוח התורים המעודכן'
    : '✨ תור חדש ב-' + siteName + ' — לוח התורים המעודכן'
  )
    .replace(/[\r\n]+/g, ' ')
    .substring(0, 200);

  var bannerTitle = isCancel ? '❌ תור בוטל' : '✨ נקבע תור חדש!';
  var bannerBg = isCancel ? '#f7e9e4' : '#e8efe9';
  var bannerAccent = isCancel ? '#b0614c' : C.sage;
  var bannerText = isCancel ? '#7a3b2c' : C.sage;

  var hebrew = hebrewDate_(b.date);
  var dateLine = (weekdayLabel_(b.date) ? weekdayLabel_(b.date) + ', ' : '') + gregorianLabel_(b.date);
  var treatment = displayTreatment_(b.treatment);
  var duration = durationLabel_(b.duration);
  var newCode = isCancel ? '' : String(b.code || '');

  // ---------- טקסט פשוט ----------
  var text = [];
  text.push(siteName + ' — ' + tagline);
  text.push('');
  text.push(bannerTitle);
  text.push('שם: ' + (b.name || ''));
  if (b.family) text.push('משפחה: ' + b.family);
  text.push('טיפול: ' + treatment + (duration ? ' (' + duration + ')' : ''));
  text.push('תאריך: ' + dateLine + (hebrew ? ' · ' + hebrew.full : ''));
  text.push('שעה: ' + timeRange_(b));
  if (b.phone) text.push('טלפון: ' + b.phone);
  if (b.email) text.push('דוא״ל: ' + b.email);
  if (b.notes) text.push('הערות: ' + b.notes);
  if (b.code) text.push('קוד תור: ' + b.code);
  text.push('');
  text.push('לוח התורים הקרובים המעודכן');
  text.push(upcomingCountLabel_(list.length));
  text.push('');
  if (!list.length) {
    text.push('אין כרגע תורים קרובים ביומן. 🌿');
  }

  // ---------- HTML ----------
  var h = [];
  h.push('<!DOCTYPE html>');
  h.push('<html dir="rtl" lang="he">');
  h.push('<head>');
  h.push('<meta charset="utf-8">');
  h.push('<meta name="viewport" content="width=device-width, initial-scale=1">');
  h.push('<meta name="color-scheme" content="light">');
  h.push('<meta name="supported-color-schemes" content="light">');
  h.push('<title>' + escapeHtml_(subject) + '</title>');
  h.push('</head>');
  h.push(
    '<body dir="rtl" style="margin:0;padding:0;background-color:' + C.linen + ';' +
      '-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%;">'
  );
  // טקסט תצוגה מקדימה בתיבת הדואר
  h.push(
    '<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:' + C.linen + ';font-size:1px;line-height:1px;">' +
      escapeHtml_(bannerTitle + ' ' + (b.name || '') + ' · ' + treatment + ' · ' + gregorianLabel_(b.date) + ' ' + (b.time || '')) +
      '</div>'
  );
  h.push(
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="' + C.linen + '" ' +
      'style="background-color:' + C.linen + ';border-collapse:collapse;" dir="rtl">'
  );
  h.push('<tr><td align="center" style="padding:24px 10px 32px 10px;">');
  h.push(
    '<table role="presentation" width="640" cellpadding="0" cellspacing="0" border="0" bgcolor="' + C.paper + '" ' +
      'style="width:100%;max-width:640px;background-color:' + C.paper + ';border:1px solid ' + C.sand + ';' +
      'border-radius:18px;border-collapse:separate;overflow:hidden;" dir="rtl">'
  );

  // כותרת עם תמונה ושכבה כהה
  h.push(
    '<tr><td background="' + escapeHtml_(hero) + '" bgcolor="' + C.charcoal + '" valign="middle" ' +
      'style="background-image:url(\'' + escapeHtml_(hero) + '\');background-size:cover;background-position:center;' +
      'background-repeat:no-repeat;background-color:' + C.charcoal + ';border-radius:17px 17px 0 0;">'
  );
  h.push(
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;">' +
      '<tr><td align="center" style="background-color:' + C.charcoal + ';background-color:rgba(36,30,25,0.58);' +
      'padding:58px 28px 50px 28px;text-align:center;border-radius:17px 17px 0 0;">'
  );
  h.push(emailLogoHtml_());
  h.push(
    '<div style="font-family:' + EMAIL_FONT + ';font-size:12px;letter-spacing:4px;color:' + C.champagne + ';' +
      'text-transform:uppercase;margin:0 0 14px 0;">✦ יומן הספא ✦</div>'
  );
  h.push(
    '<h1 style="margin:0;font-family:' + EMAIL_TITLE_FONT + ';font-size:34px;line-height:1.2;font-weight:normal;' +
      'color:#ffffff;text-shadow:0 1px 8px rgba(0,0,0,0.45);">' + escapeHtml_(siteName) + '</h1>'
  );
  h.push(
    '<table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0" style="margin:16px auto 14px auto;">' +
      '<tr><td width="64" height="1" style="width:64px;height:1px;line-height:1px;font-size:1px;background-color:' +
      C.champagne + ';">&nbsp;</td></tr></table>'
  );
  h.push(
    '<p style="margin:0;font-family:' + EMAIL_FONT + ';font-size:16px;line-height:1.5;color:#f6f1ea;' +
      'text-shadow:0 1px 6px rgba(0,0,0,0.45);">' + escapeHtml_(tagline) + '</p>'
  );
  h.push('</td></tr></table>');
  h.push('</td></tr>');

  // באנר השינוי
  h.push('<tr><td style="padding:28px 28px 6px 28px;">');
  h.push(
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="' + bannerBg + '" ' +
      'style="background-color:' + bannerBg + ';border-right:4px solid ' + bannerAccent + ';border-radius:14px;' +
      'border-collapse:separate;">'
  );
  h.push('<tr><td style="padding:20px 22px 18px 22px;text-align:right;" dir="rtl">');
  h.push(
    '<div style="font-family:' + EMAIL_TITLE_FONT + ';font-size:22px;line-height:1.3;color:' + bannerText + ';' +
      'margin:0 0 12px 0;">' + escapeHtml_(bannerTitle) + '</div>'
  );
  h.push('<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;">');
  function detail(label, valueHtml) {
    h.push(
      '<tr><td valign="top" width="86" style="width:86px;padding:4px 0 4px 10px;font-family:' + EMAIL_FONT + ';' +
        'font-size:13px;line-height:1.5;color:' + C.muted + ';white-space:nowrap;">' + escapeHtml_(label) + '</td>' +
        '<td valign="top" style="padding:4px 0;font-family:' + EMAIL_FONT + ';font-size:15px;line-height:1.5;' +
        'color:' + C.charcoal + ';">' + valueHtml + '</td></tr>'
    );
  }
  detail('שם', '<strong>' + escapeHtml_(b.name || '') + '</strong>' + (b.family ? ' · ' + escapeHtml_(b.family) : ''));
  detail('טיפול', escapeHtml_(treatment) + (duration ? ' <span style="color:' + C.muted + ';">(' + escapeHtml_(duration) + ')</span>' : ''));
  detail(
    'תאריך',
    escapeHtml_(dateLine) +
      (hebrew ? ' <span style="color:' + C.muted + ';">· ' + escapeHtml_(hebrew.full) + '</span>' : '')
  );
  detail('שעה', '<strong dir="ltr" style="unicode-bidi:embed;">' + escapeHtml_(timeRange_(b)) + '</strong>');
  if (b.phone) detail('טלפון', phoneHtml_(b.phone, bannerText));
  if (b.email && isEmail_(String(b.email))) {
    detail(
      'דוא״ל',
      '<a href="mailto:' + escapeHtml_(b.email) + '" style="color:' + bannerText + ';text-decoration:none;">' +
        '<span dir="ltr">' + escapeHtml_(b.email) + '</span></a>'
    );
  }
  if (b.notes) detail('הערות', escapeMultiline_(b.notes));
  if (b.code) {
    detail('קוד', '<span dir="ltr" style="font-family:\'Courier New\', monospace;letter-spacing:1px;color:' + C.muted + ';">' +
      escapeHtml_(b.code) + '</span>');
  }
  h.push('</table>');
  h.push('</td></tr></table>');
  h.push('</td></tr>');

  // כותרת הלוח
  h.push('<tr><td style="padding:26px 28px 4px 28px;text-align:right;">');
  h.push(
    '<h2 style="margin:0;font-family:' + EMAIL_TITLE_FONT + ';font-size:22px;line-height:1.3;font-weight:normal;' +
      'color:' + C.charcoal + ';">לוח התורים הקרובים המעודכן</h2>'
  );
  h.push(
    '<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:10px 0 0 0;"><tr>' +
      '<td style="background-color:' + C.linen + ';border:1px solid ' + C.sand + ';border-radius:999px;' +
      'padding:5px 14px;font-family:' + EMAIL_FONT + ';font-size:13px;color:' + C.sage + ';">' +
      escapeHtml_(upcomingCountLabel_(list.length)) + '</td></tr></table>'
  );
  h.push('</td></tr>');

  h.push('<tr><td style="padding:14px 28px 8px 28px;">');
  if (!list.length) {
    h.push(
      '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="' + C.linen + '" ' +
        'style="background-color:' + C.linen + ';border:1px dashed ' + C.champagne + ';border-radius:14px;border-collapse:separate;">' +
        '<tr><td align="center" style="padding:34px 20px;text-align:center;font-family:' + EMAIL_FONT + ';">' +
        '<div style="font-size:28px;line-height:1;margin:0 0 10px 0;">🌿</div>' +
        '<div style="font-family:' + EMAIL_TITLE_FONT + ';font-size:19px;color:' + C.charcoal + ';margin:0 0 6px 0;">' +
        'אין כרגע תורים קרובים ביומן</div>' +
        '<div style="font-size:14px;line-height:1.6;color:' + C.muted + ';">' +
        'היומן פנוי ושקט — רגע טוב לנשום עמוק, להדליק נר ולחכות לאורחת הבאה.</div>' +
        '</td></tr></table>'
    );
  }

  var currentDate = null;
  var i;
  for (i = 0; i < list.length; i++) {
    var row = list[i];
    if (row.date !== currentDate) {
      currentDate = row.date;
      var heading = dayHeading_(row.date);
      text.push('— ' + heading + ' —');
      h.push(
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" ' +
          'style="border-collapse:separate;margin:' + (i === 0 ? '0' : '18px') + ' 0 6px 0;">' +
          '<tr><td bgcolor="' + C.sand + '" style="background-color:' + C.sand + ';border-radius:10px;' +
          'padding:9px 14px;font-family:' + EMAIL_FONT + ';font-size:14px;line-height:1.4;color:' + C.charcoal + ';' +
          'font-weight:bold;text-align:right;">' + headingHtml_(row.date) + '</td></tr></table>'
      );
    }
    var isNew = !!newCode && row.code === newCode;
    var rowTreatment = displayTreatment_(row.treatment);
    var rowDuration = durationLabel_(row.duration);
    var rowEnd = endTime_(row);

    text.push(
      '  ' + timeRange_(row) + ' | ' + rowTreatment + (rowDuration ? ' (' + rowDuration + ')' : '') +
        ' | ' + (row.name || '') + (row.phone ? ' | ' + row.phone : '') + (isNew ? ' [חדש]' : '')
    );
    if (row.notes) text.push('    הערות: ' + String(row.notes).replace(/\s*\n\s*/g, ' / '));

    var rowBg = isNew ? '#f1f6f2' : C.paper;
    h.push(
      '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="' + rowBg + '" ' +
        'style="background-color:' + rowBg + ';border-collapse:collapse;border-bottom:1px solid ' + C.sand + ';">' +
        '<tr>'
    );
    h.push(
      '<td valign="top" width="84" style="width:84px;padding:14px 8px 14px 12px;text-align:right;font-family:' + EMAIL_FONT + ';">' +
        '<div style="font-size:18px;line-height:1.2;font-weight:bold;color:' + C.sage + ';" dir="ltr">' +
        escapeHtml_(row.time || '') + '</div>' +
        (rowEnd
          ? '<div style="font-size:12px;line-height:1.4;color:' + C.muted + ';">עד <span dir="ltr">' +
            escapeHtml_(rowEnd) + '</span></div>'
          : '') +
        '</td>'
    );
    var cell = [];
    cell.push(
      '<div style="font-size:15px;line-height:1.45;color:' + C.charcoal + ';font-weight:bold;">' +
        escapeHtml_(rowTreatment) +
        (rowDuration
          ? ' <span style="font-weight:normal;font-size:12px;color:' + C.muted + ';background-color:' + C.linen + ';' +
            'border:1px solid ' + C.sand + ';border-radius:999px;padding:1px 8px;white-space:nowrap;">' +
            escapeHtml_(rowDuration) + '</span>'
          : '') +
        (isNew
          ? ' <span style="font-weight:bold;font-size:11px;color:' + C.sage + ';background-color:#dfeae2;' +
            'border:1px solid #b9cdbf;border-radius:999px;padding:1px 9px;white-space:nowrap;">חדש</span>'
          : '') +
        '</div>'
    );
    cell.push(
      '<div style="font-size:14px;line-height:1.5;color:' + C.charcoal + ';margin-top:2px;">' +
        escapeHtml_(row.name || '') +
        (row.phone ? ' <span style="color:' + C.sand + ';">|</span> ' + phoneHtml_(row.phone, C.sage) : '') +
        '</div>'
    );
    if (row.notes) {
      cell.push(
        '<div style="font-size:13px;line-height:1.5;color:' + C.muted + ';margin-top:4px;font-style:italic;">' +
          '✎ ' + escapeMultiline_(row.notes) + '</div>'
      );
    }
    h.push(
      '<td valign="top" style="padding:14px 4px 14px 12px;text-align:right;font-family:' + EMAIL_FONT + ';">' +
        cell.join('') + '</td>'
    );
    h.push('</tr></table>');
  }
  h.push('</td></tr>');

  // קישור לטופס המשוב — רק בתור חדש, ורק כשיש קוד תקין
  var feedbackUrl = isCancel ? '' : feedbackUrl_(b.code);
  if (feedbackUrl) {
    text.push('');
    text.push('נשמח לשמוע איך היה הטיפול 💬');
    text.push('למילוי טופס משוב (אפשר להעביר את הקישור לאורחת אחרי הטיפול):');
    text.push(feedbackUrl);
    h.push('<tr><td style="padding:26px 28px 0 28px;">');
    h.push(
      '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="' + C.linen + '" ' +
        'style="background-color:' + C.linen + ';border:1px solid ' + C.sand + ';border-radius:14px;border-collapse:separate;">' +
        '<tr><td align="center" style="padding:26px 22px 24px 22px;text-align:center;" dir="rtl">' +
        '<div style="font-family:' + EMAIL_FONT + ';font-size:12px;letter-spacing:3px;color:' + C.champagne + ';margin:0 0 8px 0;">✦ משוב ✦</div>' +
        '<div style="font-family:' + EMAIL_TITLE_FONT + ';font-size:20px;line-height:1.35;color:' + C.charcoal + ';margin:0 0 6px 0;">' +
        'נשמח לשמוע איך היה הטיפול</div>' +
        '<div style="font-family:' + EMAIL_FONT + ';font-size:14px;line-height:1.6;color:' + C.muted + ';margin:0 0 18px 0;">' +
        'אחרי הטיפול אפשר להעביר את הקישור לאורחת. הקוד של התור כבר ממולא בטופס.</div>' +
        '<table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0" style="margin:0 auto;border-collapse:separate;">' +
        '<tr><td align="center" bgcolor="' + C.sage + '" style="background-color:' + C.sage + ';border-radius:999px;">' +
        '<a href="' + escapeHtml_(feedbackUrl) + '" target="_blank" ' +
        'style="display:inline-block;padding:13px 30px;font-family:' + EMAIL_FONT + ';font-size:15px;font-weight:bold;' +
        'color:#ffffff;text-decoration:none;border-radius:999px;">למילוי טופס משוב ←</a>' +
        '</td></tr></table>' +
        '</td></tr></table>'
    );
    h.push('</td></tr>');
  }

  // חותמת
  h.push('<tr><td style="padding:26px 28px 30px 28px;text-align:center;">');
  h.push(
    '<table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0" style="margin:0 auto 16px auto;">' +
      '<tr><td width="48" height="1" style="width:48px;height:1px;line-height:1px;font-size:1px;background-color:' +
      C.champagne + ';">&nbsp;</td></tr></table>'
  );
  h.push(
    '<div style="font-family:' + EMAIL_TITLE_FONT + ';font-size:17px;color:' + C.charcoal + ';margin:0 0 6px 0;">' +
      escapeHtml_(siteName) + '</div>'
  );
  h.push(
    '<div style="font-family:' + EMAIL_FONT + ';font-size:13px;line-height:1.6;margin:0 0 10px 0;">' +
      '<a href="' + EMAIL_SITE_URL + '" style="color:' + C.sage + ';text-decoration:underline;">לאתר הספא</a></div>'
  );
  h.push(
    '<div style="font-family:' + EMAIL_FONT + ';font-size:12px;line-height:1.6;color:' + C.muted + ';">' +
      'ההודעה נשלחה אוטומטית ממערכת התורים' + (stamp ? ' · ' + escapeHtml_(stamp) : '') + '</div>'
  );
  h.push('</td></tr>');

  h.push('</table>');
  h.push('</td></tr></table>');
  h.push('</body>');
  h.push('</html>');

  text.push('');
  text.push('—');
  text.push(siteName + ' · ' + EMAIL_SITE_URL);
  if (stamp) text.push('ההודעה נשלחה אוטומטית ממערכת התורים · ' + stamp);

  return { subject: subject, body: text.join('\n'), htmlBody: h.join('\n') };
}

/** קישור לטופס המשוב עם קוד התור. קוד לא תקין → מחרוזת ריקה. */
function feedbackUrl_(code) {
  var clean = normalizeCode_(code);
  if (!isCode_(clean)) return '';
  return EMAIL_SITE_URL + 'feedback.html?code=' + encodeURIComponent(clean);
}

function starsText_(n) {
  var v = Math.round(Number(n));
  if (!(v >= 1 && v <= 5)) return '';
  return '★★★★★'.substring(0, v) + '☆☆☆☆☆'.substring(0, 5 - v);
}

function ratingLabel_(n) {
  var v = Math.round(Number(n));
  if (!(v >= 1 && v <= 5)) return 'לא דורג';
  return starsText_(v) + ' (' + v + ' מתוך 5)';
}

/**
 * מייל «משוב חדש» לנמעני ההתראות. פונקציה טהורה — נבדקת ב-node.
 * fb: { code, name, treatment, therapist, date, time, status, overall, atmosphere, cleanliness,
 *       therapistRating, recommend, message }
 */
function buildFeedbackEmail_(fb, settings, now) {
  var f = fb || {};
  var siteName = emailSiteName_(settings);
  var hero = emailHeroUrl_(settings);
  var stamp = formatStamp_(now);
  var C = EMAIL_COLORS;
  var who = String(f.name || '').replace(/[\r\n]+/g, ' ').trim() || 'אורחת';
  var subject = ('💬 משוב חדש ב-' + siteName + ' — ' + who).replace(/[\r\n]+/g, ' ').substring(0, 200);
  var treatment = String(f.treatment || '').trim();
  var therapist = String(f.therapist || '').trim();
  var hebrew = hebrewDate_(f.date);
  var dateLine = f.date
    ? (weekdayLabel_(f.date) ? weekdayLabel_(f.date) + ', ' : '') + gregorianLabel_(f.date)
    : '';
  var overall = Math.round(Number(f.overall));
  var recommend = String(f.recommend || '');
  var cancelled = isCancelledStatus_(f.status);

  var text = [];
  text.push(siteName + ' — משוב חדש');
  text.push('');
  text.push('מאת: ' + who);
  if (treatment) text.push('טיפול: ' + treatment);
  if (therapist) text.push('מטפלת: ' + therapist);
  if (dateLine) text.push('תאריך הטיפול: ' + dateLine + (hebrew ? ' · ' + hebrew.full : '') + (f.time ? ' · ' + f.time : ''));
  if (f.code) text.push('קוד תור: ' + f.code + (cancelled ? ' (התור מסומן כמבוטל)' : ''));
  text.push('');
  text.push('חוויה כללית: ' + ratingLabel_(overall));
  text.push('אווירה: ' + ratingLabel_(f.atmosphere));
  text.push('ניקיון: ' + ratingLabel_(f.cleanliness));
  text.push('המטפלת: ' + ratingLabel_(f.therapistRating));
  text.push('ממליצים עלינו: ' + (recommend || 'לא נענה'));
  text.push('');
  text.push('משוב כתוב:');
  text.push(f.message ? String(f.message) : '—');

  var h = [];
  h.push('<!DOCTYPE html>');
  h.push('<html dir="rtl" lang="he">');
  h.push('<head>');
  h.push('<meta charset="utf-8">');
  h.push('<meta name="viewport" content="width=device-width, initial-scale=1">');
  h.push('<meta name="color-scheme" content="light">');
  h.push('<meta name="supported-color-schemes" content="light">');
  h.push('<title>' + escapeHtml_(subject) + '</title>');
  h.push('</head>');
  h.push('<body dir="rtl" style="margin:0;padding:0;background-color:' + C.linen + ';-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%;">');
  h.push(
    '<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:' + C.linen + ';font-size:1px;line-height:1px;">' +
      escapeHtml_('משוב מ' + who + ' · ' + (starsText_(overall) || '') + (treatment ? ' · ' + treatment : '')) +
      '</div>'
  );
  h.push(
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="' + C.linen + '" ' +
      'style="background-color:' + C.linen + ';border-collapse:collapse;" dir="rtl">'
  );
  h.push('<tr><td align="center" style="padding:24px 10px 32px 10px;">');
  h.push(
    '<table role="presentation" width="640" cellpadding="0" cellspacing="0" border="0" bgcolor="' + C.paper + '" ' +
      'style="width:100%;max-width:640px;background-color:' + C.paper + ';border:1px solid ' + C.sand + ';' +
      'border-radius:18px;border-collapse:separate;overflow:hidden;" dir="rtl">'
  );

  // כותרת
  h.push(
    '<tr><td background="' + escapeHtml_(hero) + '" bgcolor="' + C.charcoal + '" valign="middle" ' +
      'style="background-image:url(\'' + escapeHtml_(hero) + '\');background-size:cover;background-position:center;' +
      'background-repeat:no-repeat;background-color:' + C.charcoal + ';border-radius:17px 17px 0 0;">'
  );
  h.push(
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;">' +
      '<tr><td align="center" style="background-color:' + C.charcoal + ';background-color:rgba(36,30,25,0.58);' +
      'padding:50px 28px 44px 28px;text-align:center;border-radius:17px 17px 0 0;">'
  );
  h.push(emailLogoHtml_());
  h.push(
    '<div style="font-family:' + EMAIL_FONT + ';font-size:12px;letter-spacing:4px;color:' + C.champagne + ';' +
      'margin:0 0 14px 0;">✦ משוב מאורחת ✦</div>'
  );
  h.push(
    '<h1 style="margin:0;font-family:' + EMAIL_TITLE_FONT + ';font-size:32px;line-height:1.2;font-weight:normal;' +
      'color:#ffffff;text-shadow:0 1px 8px rgba(0,0,0,0.45);">' + escapeHtml_(siteName) + '</h1>'
  );
  h.push(
    '<table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0" style="margin:16px auto 14px auto;">' +
      '<tr><td width="64" height="1" style="width:64px;height:1px;line-height:1px;font-size:1px;background-color:' +
      C.champagne + ';">&nbsp;</td></tr></table>'
  );
  h.push(
    '<p style="margin:0;font-family:' + EMAIL_FONT + ';font-size:16px;line-height:1.5;color:#f6f1ea;' +
      'text-shadow:0 1px 6px rgba(0,0,0,0.45);">💬 התקבל משוב חדש</p>'
  );
  h.push('</td></tr></table>');
  h.push('</td></tr>');

  // מי, מה ומתי
  h.push('<tr><td style="padding:28px 28px 6px 28px;">');
  h.push(
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#e8efe9" ' +
      'style="background-color:#e8efe9;border-right:4px solid ' + C.sage + ';border-radius:14px;border-collapse:separate;">'
  );
  h.push('<tr><td style="padding:20px 22px 18px 22px;text-align:right;" dir="rtl">');
  h.push(
    '<div style="font-family:' + EMAIL_TITLE_FONT + ';font-size:22px;line-height:1.3;color:' + C.sage + ';margin:0 0 12px 0;">' +
      'משוב מ' + escapeHtml_(who) + '</div>'
  );
  h.push('<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;">');
  function detail(label, valueHtml) {
    h.push(
      '<tr><td valign="top" width="96" style="width:96px;padding:4px 0 4px 10px;font-family:' + EMAIL_FONT + ';' +
        'font-size:13px;line-height:1.5;color:' + C.muted + ';white-space:nowrap;">' + escapeHtml_(label) + '</td>' +
        '<td valign="top" style="padding:4px 0;font-family:' + EMAIL_FONT + ';font-size:15px;line-height:1.5;' +
        'color:' + C.charcoal + ';">' + valueHtml + '</td></tr>'
    );
  }
  detail('שם', '<strong>' + escapeHtml_(who) + '</strong>');
  detail('טיפול', treatment ? escapeHtml_(treatment) : '<span style="color:' + C.muted + ';">—</span>');
  detail('מטפלת', therapist ? escapeHtml_(therapist) : '<span style="color:' + C.muted + ';">—</span>');
  if (dateLine) {
    detail(
      'תאריך הטיפול',
      escapeHtml_(dateLine) +
        (hebrew ? ' <span style="color:' + C.muted + ';">· ' + escapeHtml_(hebrew.full) + '</span>' : '') +
        (f.time ? ' · <strong dir="ltr" style="unicode-bidi:embed;">' + escapeHtml_(f.time) + '</strong>' : '')
    );
  }
  if (f.code) {
    detail(
      'קוד',
      '<span dir="ltr" style="font-family:\'Courier New\', monospace;letter-spacing:1px;color:' + C.muted + ';">' +
        escapeHtml_(f.code) + '</span>' +
        (cancelled ? ' <span style="color:#b0614c;">(התור מסומן כמבוטל)</span>' : '')
    );
  }
  h.push('</table>');
  h.push('</td></tr></table>');
  h.push('</td></tr>');

  // דירוג כללי
  h.push('<tr><td align="center" style="padding:26px 28px 6px 28px;text-align:center;">');
  h.push(
    '<div style="font-family:' + EMAIL_FONT + ';font-size:13px;letter-spacing:2px;color:' + C.muted + ';margin:0 0 6px 0;">החוויה הכללית</div>' +
      '<div style="font-family:' + EMAIL_FONT + ';font-size:34px;line-height:1.2;letter-spacing:4px;color:' + C.champagne + ';" ' +
      'aria-label="' + escapeHtml_(ratingLabel_(overall)) + '">' + escapeHtml_(starsText_(overall) || '—') + '</div>' +
      '<div style="font-family:' + EMAIL_TITLE_FONT + ';font-size:18px;color:' + C.charcoal + ';margin:6px 0 0 0;">' +
      (overall >= 1 && overall <= 5 ? overall + ' מתוך 5' : 'לא דורג') + '</div>'
  );
  h.push('</td></tr>');

  // כל התשובות
  h.push('<tr><td style="padding:22px 28px 6px 28px;text-align:right;">');
  h.push(
    '<h2 style="margin:0 0 10px 0;font-family:' + EMAIL_TITLE_FONT + ';font-size:20px;line-height:1.3;font-weight:normal;' +
      'color:' + C.charcoal + ';">כל התשובות</h2>'
  );
  h.push('<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;">');
  function answer(label, valueHtml) {
    h.push(
      '<tr><td valign="top" width="130" style="width:130px;padding:11px 0 11px 12px;border-bottom:1px solid ' + C.sand + ';' +
        'font-family:' + EMAIL_FONT + ';font-size:14px;line-height:1.5;color:' + C.muted + ';">' + escapeHtml_(label) + '</td>' +
        '<td valign="top" style="padding:11px 0;border-bottom:1px solid ' + C.sand + ';font-family:' + EMAIL_FONT + ';' +
        'font-size:15px;line-height:1.5;color:' + C.charcoal + ';">' + valueHtml + '</td></tr>'
    );
  }
  function starsHtml(n) {
    var v = Math.round(Number(n));
    if (!(v >= 1 && v <= 5)) return '<span style="color:' + C.muted + ';">לא דורג</span>';
    return '<span style="color:' + C.champagne + ';letter-spacing:2px;">' + starsText_(v) + '</span> ' +
      '<span style="color:' + C.muted + ';font-size:13px;">' + v + ' מתוך 5</span>';
  }
  answer('חוויה כללית', starsHtml(overall));
  answer('אווירה', starsHtml(f.atmosphere));
  answer('ניקיון', starsHtml(f.cleanliness));
  answer('המטפלת' + (therapist ? ' (' + therapist + ')' : ''), starsHtml(f.therapistRating));
  answer('ממליצים עלינו?', recommend ? '<strong>' + escapeHtml_(recommend) + '</strong>' : '<span style="color:' + C.muted + ';">לא נענה</span>');
  h.push('</table>');
  h.push('</td></tr>');

  // משוב כתוב
  h.push('<tr><td style="padding:18px 28px 6px 28px;text-align:right;">');
  h.push(
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="' + C.linen + '" ' +
      'style="background-color:' + C.linen + ';border:1px solid ' + C.sand + ';border-radius:14px;border-collapse:separate;">' +
      '<tr><td style="padding:18px 20px;text-align:right;font-family:' + EMAIL_FONT + ';" dir="rtl">' +
      '<div style="font-size:13px;color:' + C.muted + ';margin:0 0 8px 0;">משוב כתוב</div>' +
      '<div style="font-size:15px;line-height:1.7;color:' + C.charcoal + ';">' +
      (f.message ? escapeMultiline_(f.message) : '<span style="color:' + C.muted + ';">לא נכתב משוב.</span>') +
      '</div></td></tr></table>'
  );
  h.push('</td></tr>');

  // חותמת
  h.push('<tr><td style="padding:26px 28px 30px 28px;text-align:center;">');
  h.push(
    '<table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0" style="margin:0 auto 16px auto;">' +
      '<tr><td width="48" height="1" style="width:48px;height:1px;line-height:1px;font-size:1px;background-color:' +
      C.champagne + ';">&nbsp;</td></tr></table>'
  );
  h.push(
    '<div style="font-family:' + EMAIL_TITLE_FONT + ';font-size:17px;color:' + C.charcoal + ';margin:0 0 6px 0;">' +
      escapeHtml_(siteName) + '</div>'
  );
  h.push(
    '<div style="font-family:' + EMAIL_FONT + ';font-size:13px;line-height:1.6;margin:0 0 10px 0;">' +
      '<a href="' + EMAIL_SITE_URL + '" style="color:' + C.sage + ';text-decoration:underline;">לאתר הספא</a></div>'
  );
  h.push(
    '<div style="font-family:' + EMAIL_FONT + ';font-size:12px;line-height:1.6;color:' + C.muted + ';">' +
      'ההודעה נשלחה אוטומטית מטופס המשוב באתר' + (stamp ? ' · ' + escapeHtml_(stamp) : '') + '</div>'
  );
  h.push('</td></tr>');
  h.push('</table>');
  h.push('</td></tr></table>');
  h.push('</body>');
  h.push('</html>');

  text.push('');
  text.push('—');
  text.push(siteName + ' · ' + EMAIL_SITE_URL);
  if (stamp) text.push('ההודעה נשלחה אוטומטית מטופס המשוב באתר · ' + stamp);

  return { subject: subject, body: text.join('\n'), htmlBody: h.join('\n') };
}

function headingHtml_(iso) {
  var weekday = weekdayLabel_(iso);
  var hebrew = hebrewDate_(iso);
  return (
    escapeHtml_((weekday ? weekday + ', ' : '') + gregorianLabel_(iso)) +
    (hebrew
      ? ' <span style="color:' + EMAIL_COLORS.champagne + ';">·</span> ' +
        '<span style="font-weight:normal;color:#5c5249;">' + escapeHtml_(hebrew.full) + '</span>'
      : '')
  );
}

function phoneHtml_(phone, color) {
  var href = telHref_(phone);
  var shown = '<span dir="ltr">' + escapeHtml_(phone) + '</span>';
  if (!href) return shown;
  return '<a href="' + href + '" style="color:' + color + ';text-decoration:none;">' + shown + '</a>';
}

/*
 * תאריך עברי בחשבון בלבד (בלי Intl, שלא תמיד תומך בלוח העברי ב-Apps Script).
 * לפי האלגוריתם של Calendrical Calculations (דרשוביץ ורינגולד):
 * מולד, דחיות ראש השנה, ואורכי חשוון וכסלו לפי אורך השנה.
 * חודשים: ניסן = 1 ... אדר = 12, אדר ב׳ = 13, תשרי = 7.
 */
var HEBREW_EPOCH_RD = -1373427;
var HEBREW_MONTHS = ['', 'ניסן', 'אייר', 'סיון', 'תמוז', 'אב', 'אלול', 'תשרי', 'חשוון', 'כסלו', 'טבת', 'שבט', 'אדר', 'אדר ב׳'];

function hebrewLeap_(year) {
  return ((7 * year + 1) % 19 + 19) % 19 < 7;
}

function hebrewLastMonth_(year) {
  return hebrewLeap_(year) ? 13 : 12;
}

function hebrewElapsedDays_(year) {
  var monthsElapsed = Math.floor((235 * year - 234) / 19);
  var partsElapsed = 12084 + 13753 * monthsElapsed;
  var day = 29 * monthsElapsed + Math.floor(partsElapsed / 25920);
  return (3 * (day + 1)) % 7 < 3 ? day + 1 : day;
}

function hebrewYearCorrection_(year) {
  var ny0 = hebrewElapsedDays_(year - 1);
  var ny1 = hebrewElapsedDays_(year);
  var ny2 = hebrewElapsedDays_(year + 1);
  if (ny2 - ny1 === 356) return 2;
  if (ny1 - ny0 === 382) return 1;
  return 0;
}

function hebrewNewYear_(year) {
  return HEBREW_EPOCH_RD + hebrewElapsedDays_(year) + hebrewYearCorrection_(year);
}

function hebrewYearDays_(year) {
  return hebrewNewYear_(year + 1) - hebrewNewYear_(year);
}

function hebrewMonthDays_(month, year) {
  if (month === 2 || month === 4 || month === 6 || month === 10 || month === 13) return 29;
  if (month === 12 && !hebrewLeap_(year)) return 29;
  var len = hebrewYearDays_(year) % 10;
  if (month === 8 && len !== 5) return 29; // חשוון ארוך רק בשנה שלמה
  if (month === 9 && len === 3) return 29; // כסלו קצר בשנה חסרה
  return 30;
}

function hebrewToFixed_(year, month, day) {
  var total = hebrewNewYear_(year) + day - 1;
  var m;
  if (month < 7) {
    for (m = 7; m <= hebrewLastMonth_(year); m++) total += hebrewMonthDays_(m, year);
    for (m = 1; m < month; m++) total += hebrewMonthDays_(m, year);
  } else {
    for (m = 7; m < month; m++) total += hebrewMonthDays_(m, year);
  }
  return total;
}

function hebrewGematria_(number) {
  var ones = ['', 'א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ז', 'ח', 'ט'];
  var tens = ['', 'י', 'כ', 'ל', 'מ', 'נ', 'ס', 'ע', 'פ', 'צ'];
  var hundreds = ['', 'ק', 'ר', 'ש', 'ת'];
  var n = Math.floor(Number(number));
  if (!(n > 0)) return '';
  n = n % 1000;
  if (n === 0) return '';
  var out = '';
  while (n >= 400) {
    out += 'ת';
    n -= 400;
  }
  if (n >= 100) {
    out += hundreds[Math.floor(n / 100)];
    n %= 100;
  }
  if (n === 15) {
    out += 'טו';
    n = 0;
  } else if (n === 16) {
    out += 'טז';
    n = 0;
  } else {
    if (n >= 10) {
      out += tens[Math.floor(n / 10)];
      n %= 10;
    }
    if (n > 0) out += ones[n];
  }
  if (out.length === 1) return out + '׳';
  return out.slice(0, -1) + '״' + out.slice(-1);
}

/** 'YYYY-MM-DD' → { day, month, monthName, year, dayText, yearText, text, full } או null. '2027-01-03' → «כ״ד טבת תשפ״ז». */
function hebrewDate_(iso) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  if (!m || !isRealDate_(m[0])) return null;
  // R.D. (ימים מ-1.1.0001 גרגוריאני). 1970-01-01 = 719163.
  var fixed = Math.floor(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86400000) + 719163;
  var approx = Math.floor((fixed - HEBREW_EPOCH_RD) / (35975351 / 98496)) + 1;
  var year = approx - 1;
  while (hebrewNewYear_(year + 1) <= fixed) year++;
  var month = fixed < hebrewToFixed_(year, 1, 1) ? 7 : 1;
  while (fixed > hebrewToFixed_(year, month, hebrewMonthDays_(month, year))) month++;
  var day = fixed - hebrewToFixed_(year, month, 1) + 1;
  var monthName = HEBREW_MONTHS[month];
  if (month === 12 && hebrewLeap_(year)) monthName = 'אדר א׳';
  var dayText = hebrewGematria_(day);
  var yearText = hebrewGematria_(year);
  return {
    day: day,
    month: month,
    monthName: monthName,
    year: year,
    dayText: dayText,
    yearText: yearText,
    text: dayText + ' ' + monthName,
    full: dayText + ' ' + monthName + ' ' + yearText
  };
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
    about_text: '',
    notifyEmails: []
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
  // נמעני ההתראות. פרטי: לא נשלח לאתר (catalog_ בוחר שדות במפורש).
  settings.notifyEmails = parseEmailList_(
    pick(['מיילים להתראות', 'מיילים להתראה', 'notify_emails', 'notification_emails', 'אימיילים להתראות'])
  );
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
    // מזהה יציב וייחודי לפי מספר השורה. לא תלוי בשם המטפלת, שחוזר על עצמו בכמה שורות.
    var id = 'row-' + row._row;
    if (used[id]) continue;
    used[id] = true;
    var legacyId = cellText_(row.id).substring(0, 40);
    list.push({
      id: id,
      legacyId: legacyId,
      therapist: therapistName_(row.therapist, legacyId),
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

/** שם המטפלת: מעמודה ייעודית אם יש, אחרת מעמודה A — אלא אם שם יושב מזהה טכני ישן (T01, row-3, 12). */
function therapistName_(dedicated, columnA) {
  var own = cellText_(dedicated).replace(/\s+/g, ' ').substring(0, 60);
  if (own) return own;
  var fromA = cellText_(columnA).replace(/\s+/g, ' ').substring(0, 60);
  if (!fromA || /^(?:[A-Za-z]{0,4}[-_ ]?\d+|row-\d+)$/i.test(fromA)) return '';
  return fromA;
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
      // הלוגו הוא הלוגו של האתר. גם אם שורה בגלריה מצביעה עליו — הוא לא מוצג כתמונה.
      if (isLogoName_(imageRaw) || isLogoUrl_(image, photos.logoUrls)) continue;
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
  if (!folderId) return { map: null, files: [], logoUrls: [] };
  if (!/^[A-Za-z0-9_-]{10,}$/.test(folderId)) {
    Logger.log('PHOTOS_FOLDER_ID לא תקין');
    return { map: {}, files: [], logoUrls: [] };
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
    var logoUrls = [];
    var i;
    for (i = 0; i < listed.length; i++) {
      var url = driveFileUrl_(listed[i].id);
      files.push({ name: listed[i].name, url: url });
      indexPhotoName_(map, listed[i].name, url);
      if (isLogoName_(listed[i].name)) logoUrls.push(url);
    }
    return { map: map, files: files, logoUrls: logoUrls };
  } catch (err) {
    Logger.log(err && err.message ? err.message : err);
    return { map: {}, files: [], logoUrls: [] };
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

/** «לוגו.jpeg», «Logo.PNG», «logo» → true. */
function isLogoName_(name) {
  var text = normalizePhotoKey_(name);
  var slash = Math.max(text.lastIndexOf('/'), text.lastIndexOf('\\'));
  if (slash !== -1) text = text.substring(slash + 1);
  var stem = photoStem_(text).trim();
  return LOGO_STEMS.indexOf(stem) !== -1;
}

/** כתובת שמצביעה על קובץ הלוגו בדרייב (לפי מזהה הקובץ), או על אחת מכתובות הלוגו מהתיקייה. */
function isLogoUrl_(url, logoUrls) {
  var text = String(url || '');
  if (!text) return false;
  if (logoUrls && logoUrls.indexOf(text) !== -1) return true;
  var id = extractDriveFileId_(text);
  return !!id && LOGO_FILE_IDS.indexOf(id) !== -1;
}

function galleryFromFolder_(files) {
  var out = [];
  var i;
  for (i = 0; i < files.length; i++) {
    var stem = photoStem_(files[i].name);
    if (!stem || !files[i].url) continue;
    if (isLogoName_(files[i].name) || isLogoUrl_(files[i].url, null)) continue;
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

/**
 * מזהה row-N. לתאימות עם דף שנטען לפני העדכון: גם המזהה הישן מעמודה A (T01 או שם המטפלת),
 * אבל רק אם הוא מתאים לטיפול אחד בדיוק. «מיתר» שמופיעה בשתי שורות — לא נבחרת בניחוש.
 */
function findTreatment_(list, id) {
  var wanted = String(id || '').replace(/\s+/g, ' ').trim();
  if (!wanted) return null;
  var i;
  for (i = 0; i < list.length; i++) {
    if (list[i].id === wanted) return list[i];
  }
  if (/^row-\d+$/.test(wanted)) return null;
  var match = null;
  var count = 0;
  for (i = 0; i < list.length; i++) {
    var legacy = String(list[i].legacyId || '').replace(/\s+/g, ' ').trim();
    if (legacy && legacy === wanted) {
      count++;
      match = list[i];
    }
  }
  return count === 1 ? match : null;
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
