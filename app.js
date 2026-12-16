/**
 * הספא של הבנות — האתר.
 *
 * כל התוכן החי מגיע מ-Google Apps Script (config.js → apiUrl):
 *   POST text/plain {action:'catalog'}                     → settings, treatments, hours, blocked, gallery
 *   POST text/plain {action:'slots', date, treatmentId}    → { slots:[ 'HH:mm' ], message }
 *   POST text/plain {action:'book', treatmentId, date, time, name, phone, email, notes}
 *   POST text/plain {action:'cancel', code}
 * אם השרת לא זמין, האתר נשאר יפה עם תמונות וטקסטים מקומיים, וקביעת התור מחכה לחיבור.
 */
(function () {
  'use strict';

  var DEFAULT_NAME = 'הספא של הבנות';
  var DEFAULT_TAGLINE = 'רגע של פינוק משפחתי';
  var RANGE_DAYS = 365;
  var SLOT_TTL = 120000;
  var IMG = 'assets/images/';
  var DOW_SHORT = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];
  var DOW_LONG = ['יום ראשון', 'יום שני', 'יום שלישי', 'יום רביעי', 'יום חמישי', 'יום שישי', 'שבת'];
  var CODE_RE = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/;
  // הלוגו שבתיקיית התמונות בדרייב הוא הלוגו של האתר, לא תמונה לגלריה — גם אם השרת עוד לא עודכן.
  var LOGO_DRIVE_IDS = ['1bUSd9gr9_MCSxnNvkp_KY-DSqlyq4VFC'];
  var LOGO_STEMS = ['לוגו', 'logo'];

  /* ---------- Local photography ---------- */
  var PHOTO_GROUPS = {
    hands: ['manicure-soft-pink', 'manicure-hand-flower'],
    feet: ['pedicure-feet-flowers'],
    face: ['facial-clay-mask', 'facial-cream-mask', 'facial-massage-candlelight'],
    stones: ['hot-stones-orchids', 'hot-stones-massage'],
    massage: ['massage-warm-oil', 'back-massage-linen'],
    oil: ['aromatherapy-oil-drop', 'essential-oils-dropper'],
    general: ['rolled-towels-candles-honey', 'reed-diffuser-towel', 'rolled-white-towels', 'eucalyptus-branch', 'herbal-tea-leaves']
  };
  var PHOTO_RULES = [
    [/מניקור|ציפורנ|ידיים|כף יד|לק|ג׳ל|ג'ל|nail|manicure|hand/i, 'hands'],
    [/פדיקור|רגל|כפות|pedicure|feet|foot/i, 'feet'],
    [/פנים|מסכ|פילינג|עור|קרם|facial|face|mask/i, 'face'],
    [/אבנ|אבן|stone/i, 'stones'],
    [/עיסוי|מסאז|מסז|massage/i, 'massage'],
    [/שמן|שמנים|ארומ|ריח|oil|aroma/i, 'oil']
  ];
  var PHOTO_ALT = {
    'manicure-soft-pink': 'יד עם מניקור עדין בגוון ורוד על בד לבן רך',
    'manicure-hand-flower': 'יד מטופחת מחזיקה פרח קטן',
    'pedicure-feet-flowers': 'כפות רגליים באמבט מים חמימים עם פרחים',
    'facial-clay-mask': 'מסכת חימר נמרחת בעדינות על הפנים',
    'facial-cream-mask': 'מסכת פנים קרמית ומגבת תכלת על הראש',
    'facial-massage-candlelight': 'עיסוי פנים עדין לאור נרות',
    'hot-stones-orchids': 'אבנים חמות על הגב וסחלבים לבנים',
    'hot-stones-massage': 'עיסוי באבנים חמות בחדר טיפולים חמים',
    'massage-warm-oil': 'עיסוי גב בשמן חמים',
    'back-massage-linen': 'עיסוי גב מרגיע על מצעים לבנים',
    'aromatherapy-oil-drop': 'טיפה של שמן ארומטי נוטפת על כף היד',
    'essential-oils-dropper': 'בקבוקוני שמנים אתריים ונר דולק על שולחן עץ',
    'rolled-towels-candles-honey': 'מגבות מגולגלות, נר דולק וצנצנת דבש',
    'reed-diffuser-towel': 'מפיץ ריח עם מקלות, מגבת מגולגלת ושני נרות',
    'rolled-white-towels': 'ערימת מגבות לבנות מגולגלות על משטח עץ',
    'eucalyptus-branch': 'ענף אקליפטוס ירוק על רקע בהיר',
    'herbal-tea-leaves': 'קערית תה צמחים בין עלים ירוקים'
  };
  var GALLERY_DEFAULTS = [
    ['hot-stones-orchids', 'אבנים חמות וסחלבים', 480],
    ['manicure-soft-pink', 'מניקור עדין', 1149],
    ['rolled-white-towels', 'מגבות מגולגלות, מחכות לכם', 481],
    ['reed-diffuser-towel', 'ריח טוב ונרות', 1080],
    ['facial-clay-mask', 'מסכת חימר לפנים', 480],
    ['aromatherapy-oil-drop', 'טיפה של שמן ארומטי', 480],
    ['eucalyptus-branch', 'ענף אקליפטוס רענן', 1078],
    ['pedicure-feet-flowers', 'פדיקור במים חמימים', 480],
    ['herbal-tea-leaves', 'תה צמחים בסוף הטיפול', 960],
    ['massage-warm-oil', 'עיסוי בשמן חמים', 480],
    ['manicure-hand-flower', 'ידיים רכות ופרח קטן', 1080],
    ['facial-massage-candlelight', 'עיסוי פנים לאור נרות', 466],
    ['essential-oils-dropper', 'שמנים אתריים טבעיים', 480],
    ['hot-stones-massage', 'עיסוי באבנים חמות', 960],
    ['facial-cream-mask', 'רגע של טיפוח', 480],
    ['back-massage-linen', 'עיסוי גב מרגיע', 1080]
  ];

  var DEFAULT_ABOUT = [
    '{name} נולד בסלון של הבית, מתוך אהבה גדולה לפינוק ולרגעים קטנים של שקט. מה שהתחיל כערב מניקור לאמא ולסבתא הפך לפינה קבועה — עם נרות, מגבות חמות, שמנים בריח טוב ומוזיקה רכה.',
    'אנחנו מטפלות בכל אורחת ואורח כאילו היו בני משפחה: בסבלנות, בחיוך ובתשומת לב לכל פרט קטן. אין כאן מהירות ואין לחץ — רק זמן שכולו בשבילכם.',
    'בואו להירגע, להתפנק, ולצאת קצת יותר רכים ממה שנכנסתם.'
  ];

  var ICONS = {
    clock: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>',
    arrow: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M19 12H5M10 7l-5 5 5 5"/></svg>',
    phone: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6.5 3.5h3l1.5 4-2 1.3a11 11 0 0 0 6.2 6.2l1.3-2 4 1.5v3a2 2 0 0 1-2 2A16.5 16.5 0 0 1 4.5 5.5a2 2 0 0 1 2-2z"/></svg>',
    whatsapp: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 20l1.2-4A8.5 8.5 0 1 1 8.3 19z"/><path d="M9 8.5c0 3.5 3 6.5 6.5 6.5l1-1.6-2-1-1 .8a4.6 4.6 0 0 1-2.7-2.7l.8-1-1-2z"/></svg>',
    mail: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="3.5" y="5.5" width="17" height="13" rx="1.5"/><path d="M4 7l8 6 8-6"/></svg>',
    pin: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/></svg>',
    calendar: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="3.5" y="5" width="17" height="15" rx="1.5"/><path d="M3.5 9.5h17M8 3v4M16 3v4"/></svg>',
    check: '<svg class="confirm-icon" viewBox="0 0 64 64" aria-hidden="true" focusable="false"><circle cx="32" cy="32" r="29"/><path d="M20 33l8 8 16-18"/></svg>'
  };

  var reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  var state = {
    config: window.SPA_CONFIG || {},
    catalog: null,
    status: 'loading', // loading | ready | error | offline
    error: '',
    category: '',
    treatmentId: '',
    date: '',
    time: '',
    viewMonth: '',
    focusDate: '',
    slotCache: {},
    slotReq: 0,
    slots: null,
    slotsMessage: '',
    slotsLoading: false,
    dayNote: '',
    booked: null
  };

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  document.addEventListener('DOMContentLoaded', init);

  /* =====================================================================
     Init
     ===================================================================== */
  function init() {
    var year = $('#footer-year');
    if (year) year.textContent = String(new Date().getFullYear());

    setupReveal();
    setupHeader();
    setupDrawer();
    setupNavHighlight();
    setupLightbox();
    setupBooking();
    setupCancel();

    state.viewMonth = todayIso().slice(0, 7);
    renderAll();

    if (apiUrl()) loadCatalog();
    else {
      state.status = 'offline';
      state.error = 'קביעת תורים אונליין תיפתח בקרוב.';
      renderAll();
    }
  }

  function apiUrl() {
    var raw = state.config && state.config.apiUrl ? String(state.config.apiUrl).trim() : '';
    return /^https:\/\//i.test(raw) ? raw : '';
  }

  function loadCatalog() {
    state.status = 'loading';
    renderStatus();
    api('catalog')
      .then(function (data) {
        state.catalog = normalizeCatalog(data);
        state.status = 'ready';
        state.error = '';
        var today = todayIso();
        if (state.viewMonth < today.slice(0, 7)) state.viewMonth = today.slice(0, 7);
        renderAll();
      })
      .catch(function (err) {
        state.catalog = null;
        state.status = 'error';
        state.error = (err && err.message) || 'לא הצלחנו להתחבר כרגע.';
        renderAll();
      });
  }

  function normalizeCatalog(data) {
    var c = data || {};
    return {
      settings: c.settings && typeof c.settings === 'object' ? c.settings : {},
      treatments: Array.isArray(c.treatments) ? c.treatments.filter(function (t) { return t && t.id && t.name; }) : [],
      hours: Array.isArray(c.hours) ? c.hours : [],
      blocked: Array.isArray(c.blocked) ? c.blocked : [],
      gallery: Array.isArray(c.gallery) ? c.gallery : []
    };
  }

  function api(action, payload) {
    var url = apiUrl();
    if (!url) return Promise.reject(new Error('האתר עדיין לא מחובר למערכת התורים.'));
    var controller = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = controller ? setTimeout(function () { controller.abort(); }, 25000) : null;
    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(Object.assign({ action: action }, payload || {})),
      credentials: 'omit',
      cache: 'no-store',
      signal: controller ? controller.signal : undefined
    })
      .then(function (response) { return response.text(); })
      .then(function (text) {
        var cleaned = String(text || '').replace(/^﻿/, '').replace(/^\)\]\}',?\s*/, '');
        if (!cleaned || cleaned.trim().charAt(0) === '<') {
          throw new Error('השרת לא החזיר נתונים כרגע. נסו שוב בעוד רגע.');
        }
        var data;
        try { data = JSON.parse(cleaned); } catch (err) { throw new Error('תשובה לא צפויה מהשרת.'); }
        if (!data.ok) {
          var e = new Error(data.error || 'הבקשה לא הצליחה.');
          e.server = true;
          throw e;
        }
        return data;
      })
      .catch(function (err) {
        if (err && err.name === 'AbortError') throw new Error('החיבור לקח יותר מדי זמן. נסו שוב.');
        if (err && !err.server && err.message && /failed to fetch|network|load failed|networkerror/i.test(err.message)) {
          throw new Error('אין חיבור לשרת כרגע. בדקו את החיבור לאינטרנט ונסו שוב.');
        }
        throw err;
      })
      .finally(function () { if (timer) clearTimeout(timer); });
  }

  /* =====================================================================
     Data helpers
     ===================================================================== */
  function settings() { return (state.catalog && state.catalog.settings) || {}; }
  function treatments() { return (state.catalog && state.catalog.treatments) || []; }
  function siteName() { return settings().siteName || DEFAULT_NAME; }

  function findTreatment(id) {
    var list = treatments();
    for (var i = 0; i < list.length; i++) if (String(list[i].id) === String(id)) return list[i];
    return null;
  }

  function dayHours(index) {
    var hours = (state.catalog && state.catalog.hours) || [];
    for (var i = 0; i < hours.length; i++) if (Number(hours[i].dayIndex) === index) return hours[i];
    return null;
  }

  function blockedReason(iso) {
    var list = (state.catalog && state.catalog.blocked) || [];
    for (var i = 0; i < list.length; i++) if (list[i] && list[i].date === iso) return list[i].reason || 'סגור';
    return null;
  }

  function isIso(v) { return /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')); }

  function todayIso() {
    var s = settings();
    if (isIso(s.today)) return s.today;
    try {
      return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    } catch (err) {
      var d = new Date();
      return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
    }
  }
  function rangeEnd() { return addDays(todayIso(), RANGE_DAYS); }
  function bookMax() {
    var s = settings();
    var end = rangeEnd();
    if (isIso(s.maxDate)) return s.maxDate < end ? s.maxDate : end;
    return end;
  }

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function parseIso(iso) { var p = iso.split('-').map(Number); return new Date(Date.UTC(p[0], p[1] - 1, p[2])); }
  function toIso(d) { return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); }
  function addDays(iso, n) { var d = parseIso(iso); d.setUTCDate(d.getUTCDate() + n); return toIso(d); }
  function weekday(iso) { return parseIso(iso).getUTCDay(); }
  function addMonths(ym, n) {
    var p = ym.split('-').map(Number);
    var d = new Date(Date.UTC(p[0], p[1] - 1 + n, 1));
    return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1);
  }
  function daysInMonth(ym) { var p = ym.split('-').map(Number); return new Date(Date.UTC(p[0], p[1], 0)).getUTCDate(); }

  var fmtCache = {};
  function fmt(key, opts) {
    if (!fmtCache[key]) {
      try { fmtCache[key] = new Intl.DateTimeFormat('he-IL', Object.assign({ timeZone: 'UTC' }, opts)); }
      catch (err) { fmtCache[key] = null; }
    }
    return fmtCache[key];
  }
  function formatLong(iso) {
    var f = fmt('long', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    return f ? f.format(parseIso(iso)) : iso;
  }
  function formatMonth(ym) {
    var f = fmt('month', { month: 'long', year: 'numeric' });
    return f ? f.format(parseIso(ym + '-01')) : ym;
  }
  function hebrew(iso) { return window.HebrewDate ? window.HebrewDate.fromIso(iso) : null; }

  function formatPrice(price) {
    var n = Number(price);
    if (price === '' || price == null || !isFinite(n)) return '';
    var shown = Math.round(n * 100) % 100 === 0 ? String(Math.round(n)) : n.toFixed(2);
    return shown + ' ₪';
  }
  function formatDuration(minutes) {
    var n = Math.round(Number(minutes));
    return n > 0 ? n + ' דקות' : '';
  }

  function resolveImage(raw) {
    var value = String(raw || '').trim();
    if (!value) return '';
    if (/^https?:\/\//i.test(value)) {
      try {
        var url = new URL(value);
        if (url.protocol === 'https:' || url.protocol === 'http:') return url.href;
      } catch (err) { return ''; }
      return '';
    }
    if (/^[a-z][a-z0-9+.-]*:/i.test(value)) return '';
    var path = value.replace(/\\/g, '/');
    if (path.indexOf('..') !== -1) return '';
    path = path.replace(/^\.\//, '').replace(/^\/+/, '');
    if (/^assets\/images\/[\w֐-׿. ()-]+$/u.test(path)) return path;
    if (/^images\//i.test(path)) path = path.replace(/^images\//i, '');
    if (!path || path.indexOf('/') !== -1) return '';
    if (!/^[\w֐-׿. ()-]+$/u.test(path)) return '';
    return 'images/' + path;
  }

  function photoFor(item, counters) {
    var hay = [String(item.name || ''), String(item.category || '')];
    var group = 'general';
    outer: for (var h = 0; h < hay.length; h++) {
      for (var r = 0; r < PHOTO_RULES.length; r++) {
        if (PHOTO_RULES[r][0].test(hay[h])) { group = PHOTO_RULES[r][1]; break outer; }
      }
    }
    var list = PHOTO_GROUPS[group];
    var n = counters[group] || 0;
    counters[group] = n + 1;
    return list[n % list.length];
  }

  function aboutParagraphs() {
    var s = settings();
    var candidates = [s.about_text, s.aboutText, s.story];
    for (var i = 0; i < candidates.length; i++) {
      var text = String(candidates[i] || '').trim();
      if (!text || /^\(\s*כתבו/.test(text)) continue;
      return text.split(/\n\s*\n|\r?\n/).map(function (p) { return p.trim(); }).filter(Boolean);
    }
    return DEFAULT_ABOUT.map(function (p) { return p.replace('{name}', siteName()); });
  }

  /* =====================================================================
     Rendering
     ===================================================================== */
  function renderAll() {
    renderChrome();
    renderTreatments();
    renderGallery();
    renderAbout();
    renderContact();
    renderStatus();
    renderTreatmentSelect();
    renderCalendar();
    renderSlots();
    renderSummary();
  }

  function renderChrome() {
    var s = settings();
    var name = siteName();
    document.title = name + ' · ספא ביתי משפחתי';
    $$('[data-site-name]').forEach(function (n) { n.textContent = name; });
    var tagline = s.tagline || DEFAULT_TAGLINE;
    setText('#hero-tagline', tagline);
    setText('#footer-tagline', tagline);
    var welcome = $('#hero-welcome');
    if (welcome) {
      var w = String(s.welcome || '').trim();
      welcome.textContent = w;
      welcome.hidden = !w || w === tagline;
    }
    var hero = $('#hero-photo');
    var custom = resolveImage(s.heroImage);
    if (hero && custom && hero.getAttribute('data-custom') !== custom) {
      hero.setAttribute('data-custom', custom);
      var probe = new Image();
      probe.onload = function () {
        hero.removeAttribute('srcset');
        hero.src = custom;
        hero.alt = 'תמונת פתיחה של ' + name;
      };
      probe.src = custom;
    }
  }

  function renderTreatments() {
    var list = $('#treatments-list');
    var filters = $('#category-filters');
    if (!list || !filters) return;
    if (state.status === 'loading') return; // skeleton stays
    list.setAttribute('aria-busy', 'false');
    clear(list);
    clear(filters);

    var items = treatments();
    if (state.status !== 'ready' || !items.length) {
      filters.hidden = true;
      var msg = state.status === 'ready'
        ? 'תפריט הטיפולים מתעדכן ממש עכשיו. בקרוב יופיעו כאן הטיפולים והמחירים.'
        : 'לא הצלחנו לטעון את תפריט הטיפולים כרגע.';
      var notice = el('div', { class: 'notice' }, el('p', { text: msg }));
      if (state.status !== 'ready' && apiUrl()) {
        notice.appendChild(el('button', { type: 'button', class: 'btn btn-outline', 'data-retry': '1', text: 'לנסות שוב' }));
      }
      list.appendChild(notice);
      return;
    }

    var categories = [];
    items.forEach(function (t) {
      var c = String(t.category || '').trim();
      if (c && categories.indexOf(c) === -1) categories.push(c);
    });
    if (categories.indexOf(state.category) === -1) state.category = '';
    filters.hidden = categories.length < 2;
    if (categories.length > 1) {
      [''].concat(categories).forEach(function (c) {
        filters.appendChild(el('button', {
          type: 'button',
          class: 'filter',
          'data-category': c,
          'aria-pressed': state.category === c ? 'true' : 'false',
          text: c || 'הכל'
        }));
      });
    }

    var counters = {};
    var withPhotos = items.map(function (t) { return { t: t, local: photoFor(t, counters) }; });
    withPhotos
      .filter(function (x) { return !state.category || String(x.t.category || '').trim() === state.category; })
      .forEach(function (x) { list.appendChild(treatmentCard(x.t, x.local)); });
    observeReveal(list);
  }

  function localImg(name, attrs) {
    return el('img', Object.assign({
      src: IMG + name + '-sm.webp',
      srcset: IMG + name + '-sm.webp 720w, ' + IMG + name + '.webp 1400w',
      alt: PHOTO_ALT[name] || '',
      loading: 'lazy',
      decoding: 'async'
    }, attrs || {}));
  }

  function treatmentCard(t, localName) {
    var remote = resolveImage(t.image);
    var img = remote
      ? el('img', { src: remote, alt: t.name, loading: 'lazy', decoding: 'async' })
      : localImg(localName, { sizes: '(max-width: 640px) 100vw, 380px', alt: t.name });
    if (remote) {
      img.addEventListener('error', function onErr() {
        img.removeEventListener('error', onErr);
        img.srcset = IMG + localName + '-sm.webp 720w, ' + IMG + localName + '.webp 1400w';
        img.sizes = '(max-width: 640px) 100vw, 380px';
        img.src = IMG + localName + '-sm.webp';
      });
    }
    var media = el('div', { class: 'treatment-media' }, img);
    if (t.category) media.appendChild(el('span', { class: 'treatment-cat', text: t.category }));

    var duration = el('span', { class: 'duration' });
    duration.innerHTML = ICONS.clock;
    duration.appendChild(document.createTextNode(formatDuration(t.duration)));

    var meta = el('div', { class: 'treatment-meta' }, duration);
    var price = formatPrice(t.price);
    if (price) meta.appendChild(el('span', { class: 'price', text: price }));

    var cta = el('button', { type: 'button', class: 'text-link', 'data-book': t.id }, 'לקביעת טיפול זה');
    cta.insertAdjacentHTML('beforeend', ICONS.arrow);
    cta.setAttribute('aria-label', 'לקביעת טיפול זה: ' + t.name);

    var therapist = String(t.therapist || '').trim();
    return el('article', { class: 'treatment-card reveal', 'data-id': t.id },
      media,
      el('h3', { text: t.name }),
      therapist ? el('p', { class: 'treatment-therapist', text: 'מטפלת: ' + therapist }) : null,
      t.description ? el('p', { class: 'treatment-desc', text: t.description }) : null,
      meta,
      cta
    );
  }

  function renderGallery() {
    var grid = $('#gallery-list');
    if (!grid) return;
    if (state.status === 'loading' && grid.childNodes.length) return;
    clear(grid);
    var remote = ((state.catalog && state.catalog.gallery) || [])
      .map(function (g) { return { src: resolveImage(g && g.image), title: String((g && g.title) || ''), caption: String((g && g.caption) || '') }; })
      .filter(function (g) { return g.src && !isLogoItem(g); });

    remote.forEach(function (g) {
      var label = g.caption && g.caption !== g.title ? (g.title ? g.title + ' — ' + g.caption : g.caption) : (g.title || 'תמונה מהספא');
      var img = el('img', { src: g.src, alt: label, loading: 'lazy', decoding: 'async' });
      grid.appendChild(galleryTile(img, label, g.src, true));
    });
    GALLERY_DEFAULTS.forEach(function (d) {
      var img = localImg(d[0], { sizes: '(max-width: 640px) 50vw, 400px', width: 720, height: d[2] });
      grid.appendChild(galleryTile(img, d[1], IMG + d[0] + '.webp', false));
    });
  }

  function logoStem(value) {
    var text = String(value || '').replace(/[\u200e\u200f\ufeff]/g, '').trim().toLowerCase();
    try { text = decodeURIComponent(text); } catch (err) { /* keep as is */ }
    text = text.split(/[?#]/)[0];
    text = text.slice(Math.max(text.lastIndexOf('/'), text.lastIndexOf('\\')) + 1);
    var dot = text.lastIndexOf('.');
    return (dot > 0 ? text.slice(0, dot) : text).trim();
  }

  function isLogoItem(g) {
    var src = String(g.src || '');
    for (var i = 0; i < LOGO_DRIVE_IDS.length; i++) if (src.indexOf(LOGO_DRIVE_IDS[i]) !== -1) return true;
    return [g.title, g.caption, src].some(function (v) { return LOGO_STEMS.indexOf(logoStem(v)) !== -1; });
  }

  function galleryTile(img, caption, full, remote) {
    var button = el('button', { type: 'button', class: 'gallery-open', 'aria-label': 'הגדלת תמונה: ' + caption }, img);
    var fig = el('figure', { class: 'gallery-item' + (remote ? ' is-remote' : ''), 'data-full': full, 'data-caption': caption, 'data-alt': img.alt },
      button, el('figcaption', { text: caption }));
    img.addEventListener('error', function () {
      // תמונה מרוחקת שלא נטענה: מסתירים את האריח לגמרי.
      fig.remove();
    });
    return fig;
  }

  function renderAbout() {
    var box = $('#about-text');
    if (!box) return;
    clear(box);
    aboutParagraphs().forEach(function (p) { box.appendChild(el('p', { text: p })); });
  }

  function normalizeWhatsapp(raw) {
    var digits = String(raw || '').replace(/[^\d+]/g, '');
    if (!digits) return '';
    if (digits.charAt(0) === '+') digits = digits.slice(1);
    if (/^00/.test(digits)) digits = digits.slice(2);
    if (/^0\d{8,9}$/.test(digits)) digits = '972' + digits.slice(1);
    if (!/^\d{10,15}$/.test(digits)) return '';
    return digits;
  }

  function renderContact() {
    var list = $('#contact-list');
    var body = $('#hours-body');
    if (!list || !body) return;
    var s = settings();
    clear(list);

    var phone = String(s.phone || '').trim();
    var phoneDigits = phone.replace(/[^\d+]/g, '');
    var wa = normalizeWhatsapp(s.whatsapp) || '';
    if (!wa && phone) {
      var fromPhone = normalizeWhatsapp(phone);
      if (/^9725\d{8}$/.test(fromPhone)) wa = fromPhone; // רק נייד ישראלי
    }
    var email = String(s.email || '').trim();
    var address = String(s.address || '').trim();

    if (phoneDigits.replace(/\D/g, '').length >= 7) {
      list.appendChild(contactItem('phone', 'טלפון', phone, 'tel:' + phoneDigits, true));
    }
    if (wa) {
      var waItem = contactItem('whatsapp', 'וואטסאפ', 'שלחו לנו הודעה', 'https://wa.me/' + wa + '?text=' + encodeURIComponent('היי! אשמח לשמוע פרטים על ' + siteName()), false, true);
      waItem.classList.add('is-whatsapp');
      list.appendChild(waItem);
    }
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      list.appendChild(contactItem('mail', 'דוא״ל', email, 'mailto:' + email, true));
    }
    if (address) {
      list.appendChild(contactItem('pin', 'כתובת', address, 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(address), false, true));
    }
    if (!list.childNodes.length) {
      list.appendChild(contactItem('calendar', 'הדרך הכי פשוטה', 'קובעים תור כאן באתר, ומשאירים לנו הערה', '#booking'));
    }

    if (state.status === 'loading') return;
    clear(body);
    var hours = (state.catalog && state.catalog.hours) || [];
    if (!hours.length) {
      body.appendChild(el('tr', {}, el('td', { colspan: '2', text: 'שעות הפעילות יעודכנו כאן בקרוב.' })));
      return;
    }
    var todayIdx = weekday(todayIso());
    for (var d = 0; d < 7; d++) {
      var h = dayHours(d);
      var open = h && h.active && h.open && h.close;
      var tr = el('tr', { class: (open ? '' : 'is-closed') + (d === todayIdx ? ' is-today' : '') },
        el('th', { scope: 'row', text: DOW_LONG[d] }),
        el('td', { text: open ? h.open + '–' + h.close : 'סגור' })
      );
      if (d === todayIdx) tr.setAttribute('aria-current', 'date');
      body.appendChild(tr);
    }
  }

  function contactItem(icon, label, value, href, ltr, external) {
    var inner = [
      svgNode(ICONS[icon]),
      el('span', {}, el('span', { class: 'contact-label', text: label }), el('span', { class: 'contact-value' + (ltr ? ' ltr' : ''), text: value }))
    ];
    var a = el('a', { href: href });
    if (external) { a.target = '_blank'; a.rel = 'noopener noreferrer'; }
    inner.forEach(function (n) { a.appendChild(n); });
    return el('li', {}, a);
  }

  function svgNode(markup) {
    var t = document.createElement('template');
    t.innerHTML = markup.trim();
    return t.content.firstChild;
  }

  function renderStatus() {
    var box = $('#booking-status');
    if (!box) return;
    clear(box);
    if (state.status === 'loading') {
      box.hidden = false;
      box.className = 'booking-status';
      box.appendChild(el('span', { text: 'טוענים את היומן והטיפולים…' }));
      return;
    }
    if (state.status === 'error' || state.status === 'offline') {
      box.hidden = false;
      box.className = 'booking-status is-error';
      box.appendChild(el('span', { text: 'לא הצלחנו להתחבר למערכת התורים כרגע. ' + (state.error || '') }));
      if (apiUrl()) box.appendChild(el('button', { type: 'button', class: 'btn btn-outline', 'data-retry': '1', text: 'לנסות שוב' }));
      return;
    }
    box.hidden = true;
  }

  /* ---------- Booking: treatment select ---------- */
  function renderTreatmentSelect() {
    var select = $('#treatment-select');
    if (!select) return;
    clear(select);
    var items = treatments();
    if (state.status !== 'ready' || !items.length) {
      select.disabled = true;
      select.appendChild(el('option', { value: '', text: state.status === 'loading' ? 'טוענים טיפולים…' : 'הטיפולים יופיעו כאן בקרוב' }));
      return;
    }
    select.disabled = false;
    select.appendChild(el('option', { value: '', text: 'בחרו טיפול…' }));
    items.forEach(function (t) {
      var therapist = String(t.therapist || '').trim();
      var bits = [t.name + (therapist ? ' עם ' + therapist : ''), formatDuration(t.duration), formatPrice(t.price)].filter(Boolean);
      select.appendChild(el('option', { value: t.id, text: bits.join(' · ') }));
    });
    if (!findTreatment(state.treatmentId)) state.treatmentId = '';
    select.value = state.treatmentId;
  }

  /* ---------- Booking: calendar ---------- */
  function dayInfo(iso) {
    var today = todayIso();
    var info = { iso: iso, state: 'available', reason: '' };
    if (iso < today) { info.state = 'past'; info.reason = 'התאריך כבר עבר'; return info; }
    if (iso > rangeEnd()) { info.state = 'out'; return info; }
    if (state.status !== 'ready') { info.state = 'pending'; info.reason = 'היומן נטען…'; return info; }
    if (iso > bookMax()) { info.state = 'later'; info.reason = 'ההזמנה לתאריך הזה עוד לא נפתחה'; return info; }
    var blocked = blockedReason(iso);
    if (blocked) { info.state = 'closed'; info.reason = 'סגור: ' + blocked; return info; }
    var h = dayHours(weekday(iso));
    if (!h || !h.active) { info.state = 'closed'; info.reason = 'הספא סגור ביום הזה'; return info; }
    return info;
  }

  function monthBounds() {
    return { min: todayIso().slice(0, 7), max: rangeEnd().slice(0, 7) };
  }

  function renderCalendar(direction) {
    var grid = $('#cal-grid');
    if (!grid) return;
    var bounds = monthBounds();
    if (state.viewMonth < bounds.min) state.viewMonth = bounds.min;
    if (state.viewMonth > bounds.max) state.viewMonth = bounds.max;
    var ym = state.viewMonth;
    var first = ym + '-01';
    var last = ym + '-' + pad(daysInMonth(ym));

    setText('#cal-month', formatMonth(ym));
    setText('#cal-heb-span', window.HebrewDate ? window.HebrewDate.monthSpan(first, last) : '');
    var prev = $('#cal-prev');
    var next = $('#cal-next');
    if (prev) prev.disabled = ym <= bounds.min;
    if (next) next.disabled = ym >= bounds.max;

    clear(grid);
    var head = el('div', { class: 'cal-row', role: 'row' });
    DOW_SHORT.forEach(function (d, i) {
      head.appendChild(el('div', { class: 'cal-dow', role: 'columnheader', 'aria-label': DOW_LONG[i], text: d }));
    });
    grid.appendChild(head);

    var focusIso = pickFocus(ym);
    var lead = weekday(first);
    var total = daysInMonth(ym);
    var cells = [];
    for (var i = 0; i < lead; i++) cells.push(null);
    for (var day = 1; day <= total; day++) cells.push(ym + '-' + pad(day));
    while (cells.length % 7) cells.push(null);

    var row;
    cells.forEach(function (iso, idx) {
      if (idx % 7 === 0) { row = el('div', { class: 'cal-row', role: 'row' }); grid.appendChild(row); }
      var cell = el('div', { class: 'cal-cell', role: 'gridcell' });
      if (iso) cell.appendChild(dayButton(iso, iso === focusIso));
      row.appendChild(cell);
    });

    if (direction) {
      grid.style.setProperty('--slide', direction > 0 ? '-24px' : '24px');
      grid.classList.remove('is-sliding');
      void grid.offsetWidth;
      grid.classList.add('is-sliding');
    }

    var note = $('#day-note');
    if (state.dayNote) {
      if (!note) {
        note = el('p', { id: 'day-note', class: 'day-note', role: 'status' });
        $('#calendar').appendChild(note);
      }
      note.textContent = state.dayNote;
    } else if (note) note.remove();
  }

  function pickFocus(ym) {
    var today = todayIso();
    var candidates = [state.focusDate, state.date, today];
    for (var i = 0; i < candidates.length; i++) {
      var c = candidates[i];
      if (c && c.slice(0, 7) === ym && c >= today && c <= rangeEnd()) return c;
    }
    var firstDay = ym + '-01';
    return firstDay < today ? today : firstDay;
  }

  function dayButton(iso, focusable) {
    var info = dayInfo(iso);
    var heb = hebrew(iso);
    var today = todayIso();
    var classes = ['cal-day', 'is-' + info.state];
    if (iso === today) classes.push('is-today');
    if (iso === state.date) classes.push('is-selected');

    var hebNode = el('span', { class: 'cal-hdate', 'aria-hidden': 'true' });
    if (heb) {
      hebNode.appendChild(el('span', { text: heb.dayText }));
      hebNode.appendChild(document.createTextNode(' '));
      hebNode.appendChild(el('span', { text: heb.month }));
    }
    var stateLabel = {
      available: 'פנוי להזמנה', closed: info.reason, past: 'עבר', later: 'טרם נפתח להזמנה', pending: 'נטען', out: ''
    }[info.state] || '';
    var label = formatLong(iso) + (heb ? ', ' + heb.full : '') + (iso === today ? ', היום' : '') + (stateLabel ? ' — ' + stateLabel : '');

    var btn = el('button', {
      type: 'button',
      class: classes.join(' '),
      'data-date': iso,
      'aria-label': label,
      tabindex: focusable ? '0' : '-1'
    }, el('span', { class: 'cal-greg', 'aria-hidden': 'true', text: String(Number(iso.slice(8))) }), hebNode);
    if (info.state !== 'available') btn.setAttribute('aria-disabled', 'true');
    if (iso === state.date) btn.setAttribute('aria-pressed', 'true');
    if (iso === today) btn.setAttribute('aria-current', 'date');
    if (info.reason) btn.title = info.reason;
    return btn;
  }

  function changeMonth(delta, keepFocus) {
    var bounds = monthBounds();
    var target = addMonths(state.viewMonth, delta);
    if (target < bounds.min || target > bounds.max) return false;
    state.viewMonth = target;
    if (!keepFocus) state.focusDate = '';
    renderCalendar(delta);
    return true;
  }

  function onDayClick(iso) {
    var info = dayInfo(iso);
    state.focusDate = iso;
    if (info.state !== 'available') {
      state.dayNote = info.state === 'later'
        ? 'ההזמנה לתאריך הזה עוד לא נפתחה. כרגע אפשר לקבוע עד ' + formatLong(bookMax()) + '.'
        : info.reason || '';
      renderCalendar();
      focusDay(iso);
      return;
    }
    state.dayNote = '';
    state.date = iso;
    state.time = '';
    renderCalendar();
    focusDay(iso);
    loadSlots();
    renderSummary();
  }

  function focusDay(iso) {
    var btn = $('.cal-day[data-date="' + iso + '"]');
    if (btn) {
      $$('.cal-day[tabindex="0"]').forEach(function (b) { b.setAttribute('tabindex', '-1'); });
      btn.setAttribute('tabindex', '0');
      btn.focus({ preventScroll: true });
    }
  }

  function onCalendarKey(e) {
    var btn = e.target.closest && e.target.closest('.cal-day');
    if (!btn) return;
    var iso = btn.getAttribute('data-date');
    var delta = 0;
    // RTL: חץ שמאלה = היום הבא, חץ ימינה = היום הקודם.
    switch (e.key) {
      case 'ArrowLeft': delta = 1; break;
      case 'ArrowRight': delta = -1; break;
      case 'ArrowDown': delta = 7; break;
      case 'ArrowUp': delta = -7; break;
      case 'Home': delta = -weekday(iso); break;
      case 'End': delta = 6 - weekday(iso); break;
      case 'PageDown': delta = daysInMonth(iso.slice(0, 7)); break;
      case 'PageUp': delta = -daysInMonth(addMonths(iso.slice(0, 7), -1)); break;
      default: return;
    }
    e.preventDefault();
    var target = addDays(iso, delta);
    var today = todayIso();
    if (target < today) target = today;
    if (target > rangeEnd()) target = rangeEnd();
    state.focusDate = target;
    if (target.slice(0, 7) !== state.viewMonth) {
      var dir = target > iso ? 1 : -1;
      state.viewMonth = target.slice(0, 7);
      renderCalendar(dir);
    }
    focusDay(target);
  }

  /* ---------- Booking: slots ---------- */
  function loadSlots(force) {
    var date = state.date;
    var tid = state.treatmentId;
    state.time = '';
    if (!date) { renderSlots(); return; }
    if (!tid) {
      state.slots = null;
      state.slotsLoading = false;
      state.slotsMessage = '';
      renderSlots();
      return;
    }
    var key = date + '|' + tid;
    var cached = state.slotCache[key];
    if (!force && cached && Date.now() - cached.at < SLOT_TTL) {
      state.slots = cached.slots;
      state.slotsMessage = cached.message;
      state.slotsLoading = false;
      renderSlots();
      return;
    }
    var req = ++state.slotReq;
    state.slotsLoading = true;
    state.slots = null;
    renderSlots();
    api('slots', { date: date, treatmentId: tid })
      .then(function (data) {
        var slots = Array.isArray(data.slots) ? data.slots.filter(function (s) { return /^\d{2}:\d{2}$/.test(s); }) : [];
        state.slotCache[key] = { slots: slots, message: data.message || '', at: Date.now() };
        if (req !== state.slotReq) return;
        state.slots = slots;
        state.slotsMessage = data.message || '';
        state.slotsLoading = false;
        renderSlots();
      })
      .catch(function (err) {
        if (req !== state.slotReq) return;
        state.slots = [];
        state.slotsMessage = (err && err.message) || 'לא הצלחנו לטעון שעות.';
        state.slotsLoading = false;
        renderSlots(true);
      });
  }

  function renderSlots(failed) {
    var box = $('#slots');
    if (!box) return;
    clear(box);
    if (!state.date) {
      box.appendChild(el('p', { class: 'hint', text: 'בחרו יום בלוח כדי לראות את השעות הפנויות.' }));
      return;
    }
    var heb = hebrew(state.date);
    box.appendChild(el('p', { class: 'slots-head' },
      el('strong', { text: formatLong(state.date) }),
      heb ? ' · ' + heb.full : ''));
    if (!state.treatmentId) {
      box.appendChild(el('p', { class: 'slots-empty', text: 'בחרו טיפול למעלה, ונציג את השעות הפנויות ליום הזה.' }));
      return;
    }
    if (state.slotsLoading) {
      var sk = el('div', { class: 'slot-grid', 'aria-label': 'בודקים שעות פנויות' });
      for (var i = 0; i < 6; i++) sk.appendChild(el('div', { class: 'sk slot-skeleton' }));
      box.appendChild(sk);
      return;
    }
    if (!state.slots || !state.slots.length) {
      box.appendChild(el('p', { class: 'slots-empty', text: state.slotsMessage || 'אין שעות פנויות ביום הזה. נסו יום אחר.' }));
      if (failed) box.appendChild(el('button', { type: 'button', class: 'btn btn-outline', 'data-reload-slots': '1', text: 'לנסות שוב' }));
      return;
    }
    var grid = el('div', { class: 'slot-grid', role: 'group', 'aria-label': 'שעות פנויות' });
    state.slots.forEach(function (time) {
      grid.appendChild(el('button', {
        type: 'button',
        class: 'slot',
        'data-time': time,
        'aria-pressed': state.time === time ? 'true' : 'false',
        text: time
      }));
    });
    box.appendChild(grid);
  }

  /* ---------- Booking: summary ---------- */
  function renderSummary() {
    var data = { treatment: findTreatment(state.treatmentId), date: state.date, time: state.time };
    ['#summary-list', '#form-summary'].forEach(function (sel) {
      var dl = $(sel);
      if (dl) fillSummary(dl, data);
    });
  }

  function fillSummary(dl, data) {
    clear(dl);
    var t = data.treatment;
    var heb = data.date ? hebrew(data.date) : null;
    addRow(dl, 'טיפול', t ? t.name : '');
    if (t && String(t.therapist || '').trim()) addRow(dl, 'מטפלת', String(t.therapist).trim());
    addRow(dl, 'משך', t ? formatDuration(t.duration) : '');
    var dateNode = null;
    if (data.date) {
      dateNode = el('span', {}, formatLong(data.date));
      if (heb) dateNode.appendChild(el('small', { text: heb.full }));
    }
    addRow(dl, 'תאריך', dateNode);
    addRow(dl, 'שעה', data.time || '');
    addRow(dl, 'מחיר', t ? formatPrice(t.price) : '', 'summary-total');
  }

  function addRow(dl, label, value, cls) {
    var dd = el('dd');
    if (value && typeof value === 'object') dd.appendChild(value);
    else if (value) dd.textContent = value;
    else { dd.textContent = '—'; dd.className = 'is-empty'; }
    dl.appendChild(el('div', { class: cls || '' }, el('dt', { text: label }), dd));
  }

  /* ---------- Booking: wiring ---------- */
  function setupBooking() {
    var select = $('#treatment-select');
    if (select) {
      select.addEventListener('change', function () {
        state.treatmentId = select.value;
        state.time = '';
        renderSummary();
        if (state.date) loadSlots();
        else renderSlots();
      });
    }
    var prev = $('#cal-prev');
    var next = $('#cal-next');
    if (prev) prev.addEventListener('click', function () { changeMonth(-1); });
    if (next) next.addEventListener('click', function () { changeMonth(1); });
    var grid = $('#cal-grid');
    if (grid) {
      grid.addEventListener('click', function (e) {
        var btn = e.target.closest('.cal-day');
        if (btn) onDayClick(btn.getAttribute('data-date'));
      });
      grid.addEventListener('keydown', onCalendarKey);
      // החלקה בין חודשים בנייד
      var sx = null;
      grid.addEventListener('touchstart', function (e) { sx = e.touches[0].clientX; }, { passive: true });
      grid.addEventListener('touchend', function (e) {
        if (sx == null) return;
        var dx = e.changedTouches[0].clientX - sx;
        sx = null;
        if (Math.abs(dx) > 60) changeMonth(dx > 0 ? 1 : -1);
      });
    }
    var slots = $('#slots');
    if (slots) {
      slots.addEventListener('click', function (e) {
        var b = e.target.closest('.slot');
        if (b) {
          state.time = b.getAttribute('data-time');
          $$('.slot', slots).forEach(function (s) { s.setAttribute('aria-pressed', s === b ? 'true' : 'false'); });
          renderSummary();
          clearError();
          return;
        }
        if (e.target.closest('[data-reload-slots]')) loadSlots(true);
      });
    }

    document.addEventListener('click', function (e) {
      var book = e.target.closest && e.target.closest('[data-book]');
      if (book) { preselect(book.getAttribute('data-book')); return; }
      var filter = e.target.closest && e.target.closest('.filter');
      if (filter) {
        state.category = filter.getAttribute('data-category') || '';
        renderTreatments();
        var again = $('.filter[data-category="' + cssEscape(state.category) + '"]');
        if (again) again.focus();
        return;
      }
      if (e.target.closest && e.target.closest('[data-retry]')) { loadCatalog(); renderTreatmentsLoading(); return; }
      if (e.target.closest && e.target.closest('[data-restart]')) { restart(); }
    });

    var form = $('#booking-form');
    if (form) form.addEventListener('submit', function (e) { e.preventDefault(); submitBooking(form); });
    ['name', 'phone', 'email'].forEach(function (n) {
      var input = $('#bf-' + n);
      if (input) input.addEventListener('input', function () { fieldError(n, ''); });
    });
  }

  function renderTreatmentsLoading() {
    var list = $('#treatments-list');
    if (!list) return;
    clear(list);
    for (var i = 0; i < 3; i++) {
      list.appendChild(el('div', { class: 'treatment-card is-skeleton', 'aria-hidden': 'true' },
        el('div', { class: 'sk sk-media' }), el('div', { class: 'sk sk-line' }), el('div', { class: 'sk sk-line short' })));
    }
  }

  function cssEscape(v) { return window.CSS && CSS.escape ? CSS.escape(v) : String(v).replace(/"/g, '\\"'); }

  function preselect(id) {
    if (!findTreatment(id)) return;
    state.treatmentId = id;
    state.time = '';
    var select = $('#treatment-select');
    if (select) {
      select.value = id;
      select.classList.remove('is-flash');
      void select.offsetWidth;
      select.classList.add('is-flash');
    }
    renderSummary();
    if (state.date) loadSlots(); else renderSlots();
    var section = $('#booking');
    if (section) section.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
    setTimeout(function () { if (select) select.focus({ preventScroll: true }); }, reduceMotion ? 0 : 650);
  }

  function isPhone(v) {
    if (!/^[0-9+\-()\s]+$/.test(v)) return false;
    var d = v.replace(/\D/g, '');
    return d.length >= 9 && d.length <= 15;
  }

  function fieldError(name, msg) {
    var input = $('#bf-' + name);
    var out = $('#bf-' + name + '-error');
    if (out) out.textContent = msg;
    if (input) {
      input.closest('.field').classList.toggle('has-error', !!msg);
      if (msg) { input.setAttribute('aria-invalid', 'true'); input.setAttribute('aria-describedby', 'bf-' + name + '-error'); }
      else input.removeAttribute('aria-invalid');
    }
  }
  function clearError() { var e = $('#booking-error'); if (e) e.textContent = ''; }

  function submitBooking(form) {
    if (form.getAttribute('data-busy') === '1') return;
    var errorBox = $('#booking-error');
    var name = form.elements.name.value.trim();
    var phone = form.elements.phone.value.trim();
    var email = form.elements.email.value.trim();
    var notes = form.elements.notes.value.trim();
    var firstBad = null;

    fieldError('name', ''); fieldError('phone', ''); fieldError('email', '');
    if (name.length < 2) { fieldError('name', 'נא למלא שם.'); firstBad = firstBad || 'name'; }
    if (!phone) { fieldError('phone', 'נא למלא מספר טלפון, כדי שנוכל לחזור אליכם.'); firstBad = firstBad || 'phone'; }
    else if (!isPhone(phone)) { fieldError('phone', 'מספר הטלפון לא נראה תקין.'); firstBad = firstBad || 'phone'; }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { fieldError('email', 'כתובת הדוא״ל לא נראית תקינה.'); firstBad = firstBad || 'email'; }

    var missing = [];
    if (!state.treatmentId) missing.push('טיפול');
    if (!state.date) missing.push('יום');
    if (!state.time) missing.push('שעה');
    if (missing.length) {
      errorBox.textContent = 'כמעט! חסר לבחור ' + missing.join(', ') + '.';
      if (!firstBad) {
        var target = !state.treatmentId ? $('#treatment-select') : !state.date ? $('.cal-day[tabindex="0"]') : $('#slots');
        if (target) target.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' });
      }
      return;
    }
    if (firstBad) { $('#bf-' + firstBad).focus(); errorBox.textContent = ''; return; }
    if (state.status !== 'ready') { errorBox.textContent = 'אין חיבור למערכת התורים כרגע. נסו שוב בעוד רגע.'; return; }

    errorBox.textContent = '';
    form.setAttribute('data-busy', '1');
    var button = $('#booking-submit');
    button.disabled = true;
    button.classList.add('is-busy');
    button.setAttribute('aria-busy', 'true');

    var treatment = findTreatment(state.treatmentId);
    var payload = { treatmentId: state.treatmentId, date: state.date, time: state.time, name: name, phone: phone, email: email, notes: notes };
    api('book', payload)
      .then(function (data) {
        var b = data.booking || {};
        state.booked = {
          code: b.code || '',
          date: b.date || payload.date,
          time: b.time || payload.time,
          name: b.name || name,
          treatment: treatment ? Object.assign({}, treatment, { name: b.treatment || treatment.name, therapist: b.therapist != null ? b.therapist : treatment.therapist, duration: b.duration || treatment.duration, price: b.price != null ? b.price : treatment.price }) : null
        };
        delete state.slotCache[payload.date + '|' + payload.treatmentId];
        form.reset();
        showConfirmation();
      })
      .catch(function (err) {
        var msg = (err && err.message) || 'לא הצלחנו לשמור את התור.';
        errorBox.textContent = msg;
        if (err && err.server && /פנוי|תפוס|לא פנויה|מחוץ לטווח|סגור/.test(msg)) {
          errorBox.textContent = msg + ' רעננו עבורכם את השעות הפנויות.';
          loadSlots(true);
          renderSummary();
        }
      })
      .finally(function () {
        form.setAttribute('data-busy', '0');
        button.disabled = false;
        button.classList.remove('is-busy');
        button.removeAttribute('aria-busy');
      });
  }

  function showConfirmation() {
    var b = state.booked;
    var box = $('#confirmation');
    var layout = $('#booking-layout');
    if (!box || !b) return;
    clear(box);
    box.appendChild(svgNode(ICONS.check));
    box.appendChild(el('p', { class: 'eyebrow', text: 'התור נשמר' }));
    box.appendChild(el('h3', { text: b.name ? 'נתראה בקרוב, ' + b.name : 'נתראה בקרוב' }));
    box.appendChild(el('p', { text: 'הכול מוכן. שמרו את קוד התור — איתו אפשר לבטל אם התוכניות משתנות.' }));
    if (b.code) {
      box.appendChild(el('div', {}, el('span', { class: 'confirm-code', text: b.code })));
      box.appendChild(el('p', { class: 'confirm-code-label', text: 'קוד התור' }));
    }
    var dl = el('dl', { class: 'summary-list' });
    fillSummary(dl, { treatment: b.treatment, date: b.date, time: b.time });
    box.appendChild(dl);
    box.appendChild(el('div', { class: 'confirm-actions' },
      el('button', { type: 'button', class: 'btn btn-solid', 'data-restart': '1', text: 'קביעת תור נוסף' }),
      el('a', { class: 'btn btn-outline', href: '#contact', text: 'איך מגיעים' })
    ));
    if (layout) layout.hidden = true;
    box.hidden = false;
    box.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' });
    box.focus({ preventScroll: true });
  }

  function restart() {
    state.booked = null;
    state.date = '';
    state.time = '';
    state.dayNote = '';
    var box = $('#confirmation');
    var layout = $('#booking-layout');
    if (box) box.hidden = true;
    if (layout) layout.hidden = false;
    renderTreatmentSelect();
    renderCalendar();
    renderSlots();
    renderSummary();
    var section = $('#booking');
    if (section) section.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
  }

  /* ---------- Cancel ---------- */
  function setupCancel() {
    var form = $('#cancel-form');
    var code = $('#cancel-code');
    if (code) {
      code.addEventListener('input', function () {
        var cleaned = code.value.toUpperCase().replace(/[\s-]/g, '').slice(0, 6);
        if (cleaned !== code.value) code.value = cleaned;
      });
    }
    var footerLink = $('#footer-cancel');
    if (footerLink) footerLink.addEventListener('click', function () { var d = $('#cancel'); if (d) d.open = true; });
    if (!form) return;
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var result = $('#cancel-result');
      var value = String(form.elements.code.value || '').toUpperCase().replace(/[\s-]/g, '');
      if (!CODE_RE.test(value)) { result.textContent = 'הקוד בנוי מ-6 תווים, בלי 0, 1, O, I או L.'; return; }
      if (!apiUrl()) { result.textContent = 'הביטול יעבוד אחרי חיבור מערכת התורים.'; return; }
      var button = form.querySelector('button[type="submit"]');
      button.disabled = true;
      result.textContent = 'מבטלים…';
      api('cancel', { code: value })
        .then(function (data) {
          var b = data.booking || {};
          result.textContent = 'התור בוטל' + (isIso(b.date) ? ': ' + formatLong(b.date) + (b.time ? ' בשעה ' + b.time : '') : '') + '. מקוות לראות אתכם בפעם אחרת.';
          form.elements.code.value = '';
          state.slotCache = {};
          if (state.date) loadSlots(true);
        })
        .catch(function (err) { result.textContent = (err && err.message) || 'לא הצלחנו לבטל את התור.'; })
        .finally(function () { button.disabled = false; });
    });
  }

  /* =====================================================================
     Chrome: header, drawer, nav highlight, reveal
     ===================================================================== */
  function setupHeader() {
    var header = $('#site-header');
    var hero = $('#home');
    if (!header) return;
    var ticking = false;
    function update() {
      ticking = false;
      var threshold = hero ? hero.offsetHeight - header.offsetHeight - 40 : 40;
      header.classList.toggle('is-solid', window.scrollY > threshold || document.body.classList.contains('is-locked'));
    }
    window.addEventListener('scroll', function () {
      if (!ticking) { ticking = true; requestAnimationFrame(update); }
    }, { passive: true });
    window.addEventListener('resize', update);
    update();
    header._update = update;
  }

  function setupDrawer() {
    var toggle = $('.menu-toggle');
    var drawer = $('#mobile-drawer');
    var header = $('#site-header');
    if (!toggle || !drawer) return;
    function open() {
      drawer.hidden = false;
      document.body.classList.add('is-locked');
      toggle.setAttribute('aria-expanded', 'true');
      toggle.setAttribute('aria-label', 'סגירת תפריט');
      requestAnimationFrame(function () { drawer.classList.add('is-open'); });
      if (header && header._update) header._update();
      var first = $('a', drawer);
      if (first) setTimeout(function () { first.focus(); }, 50);
    }
    function close(returnFocus) {
      drawer.classList.remove('is-open');
      document.body.classList.remove('is-locked');
      toggle.setAttribute('aria-expanded', 'false');
      toggle.setAttribute('aria-label', 'פתיחת תפריט');
      if (header && header._update) header._update();
      setTimeout(function () { if (!drawer.classList.contains('is-open')) drawer.hidden = true; }, reduceMotion ? 0 : 450);
      if (returnFocus) toggle.focus();
    }
    toggle.addEventListener('click', function () {
      if (toggle.getAttribute('aria-expanded') === 'true') close(false); else open();
    });
    drawer.addEventListener('click', function (e) {
      if (e.target.closest('[data-close-drawer]') || e.target.closest('a')) close(false);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && toggle.getAttribute('aria-expanded') === 'true') close(true);
      if (e.key === 'Tab' && toggle.getAttribute('aria-expanded') === 'true') {
        var items = [toggle].concat($$('a', drawer));
        var idx = items.indexOf(document.activeElement);
        if (e.shiftKey && idx <= 0) { e.preventDefault(); items[items.length - 1].focus(); }
        else if (!e.shiftKey && idx === items.length - 1) { e.preventDefault(); items[0].focus(); }
      }
    });
    window.addEventListener('resize', function () {
      if (window.innerWidth > 1080 && toggle.getAttribute('aria-expanded') === 'true') close(false);
    });
  }

  function setupNavHighlight() {
    var ids = ['home', 'treatments', 'gallery', 'about', 'booking', 'contact'];
    var sections = ids.map(function (id) { return document.getElementById(id); }).filter(Boolean);
    if (!('IntersectionObserver' in window) || !sections.length) return;
    var visible = {};
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) { visible[en.target.id] = en.isIntersecting; });
      var current = '';
      for (var i = 0; i < ids.length; i++) if (visible[ids[i]]) { current = ids[i]; break; }
      if (!current) return;
      $$('[data-nav]').forEach(function (a) {
        var on = a.getAttribute('data-nav') === current;
        a.classList.toggle('is-active', on);
        if (on) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
      });
    }, { rootMargin: '-45% 0px -50% 0px' });
    sections.forEach(function (s) { io.observe(s); });
  }

  var revealer = null;
  function setupReveal() {
    if (reduceMotion || !('IntersectionObserver' in window)) return;
    document.documentElement.classList.add('motion');
    revealer = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add('is-in'); revealer.unobserve(en.target); }
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    observeReveal(document);
  }
  function observeReveal(root) {
    if (!revealer) return;
    $$('.reveal:not(.is-in)', root).forEach(function (n, i) {
      n.style.transitionDelay = (i % 4) * 80 + 'ms';
      revealer.observe(n);
    });
  }

  /* =====================================================================
     Lightbox
     ===================================================================== */
  function setupLightbox() {
    var box = $('#lightbox');
    var stage = $('#lb-stage');
    var grid = $('#gallery-list');
    if (!box || !stage || !grid) return;
    var items = [];
    var index = 0;
    var opener = null;

    function collect() {
      return $$('.gallery-item', grid).map(function (fig) {
        return { full: fig.getAttribute('data-full'), caption: fig.getAttribute('data-caption') || '', alt: fig.getAttribute('data-alt') || '', fig: fig };
      });
    }
    function show(i) {
      if (!items.length) return;
      index = (i + items.length) % items.length;
      var item = items[index];
      clear(stage);
      var img = el('img', { src: item.full, alt: item.alt || item.caption });
      img.addEventListener('error', function () {
        item.fig.remove();
        items = collect();
        if (items.length) show(Math.min(index, items.length - 1)); else close();
      });
      stage.appendChild(img);
      setText('#lb-caption', item.caption);
      setText('#lb-count', (index + 1) + ' / ' + items.length);
    }
    function open(fig) {
      items = collect();
      var i = items.map(function (x) { return x.fig; }).indexOf(fig);
      opener = document.activeElement;
      box.hidden = false;
      document.body.classList.add('is-locked');
      show(i < 0 ? 0 : i);
      $('.lb-close', box).focus();
    }
    function close() {
      box.hidden = true;
      document.body.classList.remove('is-locked');
      if (opener && opener.focus) opener.focus();
    }

    grid.addEventListener('click', function (e) {
      var b = e.target.closest('.gallery-open');
      if (b) open(b.closest('.gallery-item'));
    });
    box.addEventListener('click', function (e) {
      var act = e.target.closest('[data-lb]');
      if (act) {
        var a = act.getAttribute('data-lb');
        if (a === 'close') close();
        else if (a === 'next') show(index + 1);
        else if (a === 'prev') show(index - 1);
        return;
      }
      if (e.target === box) close();
    });
    document.addEventListener('keydown', function (e) {
      if (box.hidden) return;
      if (e.key === 'Escape') { e.preventDefault(); close(); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); show(index + 1); }   // RTL: שמאלה = הבאה
      else if (e.key === 'ArrowRight') { e.preventDefault(); show(index - 1); }
      else if (e.key === 'Tab') {
        var f = $$('button', box);
        var at = f.indexOf(document.activeElement);
        if (e.shiftKey && at <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && at === f.length - 1) { e.preventDefault(); f[0].focus(); }
      }
    });
    var sx = null;
    var sy = null;
    box.addEventListener('touchstart', function (e) { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
    box.addEventListener('touchend', function (e) {
      if (sx == null) return;
      var dx = e.changedTouches[0].clientX - sx;
      var dy = e.changedTouches[0].clientY - sy;
      sx = sy = null;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) show(dx > 0 ? index + 1 : index - 1); // RTL: החלקה ימינה = הבאה
      else if (dy > 90 && Math.abs(dy) > Math.abs(dx)) close();
    });
  }

  /* =====================================================================
     DOM utils
     ===================================================================== */
  function setText(sel, value) { var n = $(sel); if (n) n.textContent = value == null ? '' : value; }
  function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }
  function el(tag, attrs) {
    var node = document.createElement(tag);
    var children = Array.prototype.slice.call(arguments, 2);
    if (attrs) {
      Object.keys(attrs).forEach(function (key) {
        var v = attrs[key];
        if (key === 'class') node.className = v;
        else if (key === 'text') node.textContent = v == null ? '' : String(v);
        else if (v != null && v !== false) node.setAttribute(key, String(v));
      });
    }
    children.forEach(function (c) {
      if (c == null || c === false || c === '') return;
      node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return node;
  }
})();
