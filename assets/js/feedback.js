/**
 * טופס המשוב — feedback.html.
 *
 * הקישור מגיע מהמייל על תור חדש: feedback.html?code=AB23CD
 *   POST text/plain {action:'feedbackInfo', code}  → { found, name, treatment, therapist, date, time }
 *   POST text/plain {action:'feedback', code, name, overall, atmosphere, cleanliness, therapistRating,
 *                    recommend, message, website}  → { ok }
 *   POST text/plain {action:'catalog'}             → רק בשביל שם הספא והסלוגן בכותרת
 * אותה כתובת exec ואותו מנגנון כמו app.js (config.js → apiUrl).
 */
(function () {
  'use strict';

  var CODE_RE = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/;
  var MAX_MESSAGE = 2000;
  var STAR_WORDS = ['', 'לא טוב', 'סביר', 'טוב', 'טוב מאוד', 'מושלם'];
  var STAR_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 3.2l2.6 5.5 6 .8-4.4 4.1 1.1 5.9L12 16.6l-5.3 2.9 1.1-5.9L3.4 9.5l6-.8z"/></svg>';

  var config = window.SPA_CONFIG || {};
  var ratings = { overall: 0, atmosphere: 0, cleanliness: 0, therapistRating: 0 };
  var lookupSeq = 0;
  var lastLookup = '';

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  document.addEventListener('DOMContentLoaded', init);

  function init() {
    var year = $('#footer-year');
    if (year) year.textContent = String(new Date().getFullYear());
    $$('[data-stars]').forEach(buildStars);
    setupForm();

    var code = normalizeCode(new URLSearchParams(window.location.search).get('code'));
    var input = $('#fb-code');
    if (code && input) {
      input.value = code.slice(0, 6);
      if (CODE_RE.test(code)) lookup(code);
    }
    if (apiUrl()) {
      api('catalog').then(function (data) {
        var s = (data && data.settings) || {};
        if (s.siteName) {
          $$('[data-site-name]').forEach(function (n) { n.textContent = s.siteName; });
          document.title = 'משוב על הטיפול · ' + s.siteName;
        }
        if (s.tagline) setText('#footer-tagline', s.tagline);
      }).catch(function () { /* השם נשאר ברירת המחדל */ });
    }
  }

  /* ---------- API (כמו ב-app.js) ---------- */
  function apiUrl() {
    var raw = config && config.apiUrl ? String(config.apiUrl).trim() : '';
    return /^https:\/\//i.test(raw) ? raw : '';
  }

  function api(action, payload) {
    var url = apiUrl();
    if (!url) return Promise.reject(new Error('האתר עדיין לא מחובר למערכת.'));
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
        if (!cleaned || cleaned.trim().charAt(0) === '<') throw new Error('השרת לא החזיר נתונים כרגע. נסו שוב בעוד רגע.');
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

  /* ---------- פרטי התור ---------- */
  function normalizeCode(v) { return String(v || '').toUpperCase().replace(/[\s-]/g, ''); }

  function lookup(code) {
    if (!apiUrl() || code === lastLookup) return;
    lastLookup = code;
    var seq = ++lookupSeq;
    var box = $('#fb-booking');
    var list = $('#fb-booking-list');
    clear(list);
    box.hidden = false;
    box.classList.add('is-loading');
    list.appendChild(el('p', { class: 'fb-hint', text: 'מחפשים את פרטי התור…' }));
    api('feedbackInfo', { code: code })
      .then(function (data) {
        if (seq !== lookupSeq) return;
        box.classList.remove('is-loading');
        clear(list);
        if (!data.found) {
          box.hidden = true;
          fieldError('code', 'לא מצאנו תור עם הקוד הזה. בדקו את הקוד.');
          setTherapist('');
          return;
        }
        fieldError('code', '');
        showBooking(data);
      })
      .catch(function () {
        if (seq !== lookupSeq) return;
        lastLookup = '';
        box.classList.remove('is-loading');
        box.hidden = true;
      });
  }

  function showBooking(d) {
    var list = $('#fb-booking-list');
    clear(list);
    if (d.treatment) addRow(list, 'טיפול', d.treatment);
    if (d.therapist) addRow(list, 'מטפלת', d.therapist);
    if (isIso(d.date)) {
      var node = el('span', {}, formatLong(d.date));
      var heb = window.HebrewDate ? window.HebrewDate.fromIso(d.date) : null;
      if (heb) node.appendChild(el('small', { text: heb.full }));
      addRow(list, 'תאריך', node);
    }
    if (/^\d{2}:\d{2}$/.test(String(d.time || ''))) addRow(list, 'שעה', d.time);
    $('#fb-booking').hidden = !list.childNodes.length;
    setTherapist(d.therapist || '');
    var name = $('#fb-name');
    if (name && !name.value.trim() && d.name) name.value = String(d.name).slice(0, 80);
  }

  function setTherapist(name) {
    var n = $('#fb-therapist-name');
    if (n) n.textContent = name ? ' (' + name + ')' : '';
  }

  /* ---------- כוכבים ---------- */
  function buildStars(group) {
    var key = group.getAttribute('data-stars');
    for (var v = 1; v <= 5; v++) {
      var input = el('input', { type: 'radio', name: key, value: String(v), class: 'star-input' });
      if (key === 'overall') input.required = true;
      var label = el('label', { class: 'star', 'data-value': String(v) }, input);
      label.insertAdjacentHTML('beforeend', STAR_SVG);
      label.appendChild(el('span', { class: 'visually-hidden', text: v + ' מתוך 5 — ' + STAR_WORDS[v] }));
      group.appendChild(label);
    }
    group.addEventListener('change', function (e) {
      if (!e.target || e.target.name !== key) return;
      ratings[key] = Number(e.target.value) || 0;
      paint(group, ratings[key]);
      if (key === 'overall') {
        setText('#fb-overall-caption', STAR_WORDS[ratings[key]] || '');
        fieldError('overall', '');
      }
    });
    group.addEventListener('mouseover', function (e) {
      var star = e.target.closest && e.target.closest('.star');
      if (star) paint(group, Number(star.getAttribute('data-value')), true);
    });
    group.addEventListener('mouseleave', function () { paint(group, ratings[key]); });
  }

  function paint(group, value, preview) {
    $$('.star', group).forEach(function (s) {
      var on = Number(s.getAttribute('data-value')) <= value;
      s.classList.toggle('is-on', on);
    });
    group.classList.toggle('is-preview', !!preview);
  }

  /* ---------- הטופס ---------- */
  function setupForm() {
    var form = $('#feedback-form');
    var code = $('#fb-code');
    var message = $('#fb-message');
    if (code) {
      code.addEventListener('input', function () {
        var cleaned = normalizeCode(code.value).slice(0, 6);
        if (cleaned !== code.value) code.value = cleaned;
        fieldError('code', '');
        if (CODE_RE.test(cleaned)) lookup(cleaned);
        else { lookupSeq++; lastLookup = ''; $('#fb-booking').hidden = true; setTherapist(''); }
      });
    }
    var name = $('#fb-name');
    if (name) name.addEventListener('input', function () { fieldError('name', ''); });
    if (message) {
      var update = function () { setText('#fb-message-count', message.value.length + ' / ' + MAX_MESSAGE); };
      message.addEventListener('input', update);
      update();
    }
    if (form) form.addEventListener('submit', function (e) { e.preventDefault(); submit(form); });
  }

  function submit(form) {
    if (form.getAttribute('data-busy') === '1') return;
    var errorBox = $('#feedback-error');
    errorBox.textContent = '';
    var code = normalizeCode(form.elements.code.value);
    var name = form.elements.name.value.trim().replace(/\s+/g, ' ');
    var message = form.elements.message.value.trim();
    var recommend = (form.querySelector('input[name="recommend"]:checked') || {}).value || '';
    var first = null;

    fieldError('code', ''); fieldError('name', ''); fieldError('overall', '');
    if (!CODE_RE.test(code)) { fieldError('code', 'הקוד בנוי מ-6 תווים, בלי 0, 1, O, I או L.'); first = first || $('#fb-code'); }
    if (name.length < 2) { fieldError('name', 'נא למלא שם.'); first = first || $('#fb-name'); }
    if (!ratings.overall) { fieldError('overall', 'נא לבחור בין כוכב אחד לחמישה.'); first = first || $('#fb-overall input'); }
    if (message.length > MAX_MESSAGE) { errorBox.textContent = 'המשוב ארוך מדי (עד ' + MAX_MESSAGE + ' תווים).'; first = first || $('#fb-message'); }
    if (first) { first.focus(); return; }
    if (!apiUrl()) { errorBox.textContent = 'הטופס יעבוד אחרי חיבור האתר למערכת.'; return; }

    var button = $('#feedback-submit');
    form.setAttribute('data-busy', '1');
    button.disabled = true;
    button.classList.add('is-busy');
    button.setAttribute('aria-busy', 'true');

    api('feedback', {
      code: code,
      name: name,
      overall: ratings.overall,
      atmosphere: ratings.atmosphere,
      cleanliness: ratings.cleanliness,
      therapistRating: ratings.therapistRating,
      recommend: recommend,
      message: message,
      website: form.elements.website.value
    })
      .then(function () {
        form.hidden = true;
        $('#fb-booking').hidden = true;
        var thanks = $('#fb-thanks');
        var who = name.split(' ')[0];
        setText('#fb-thanks-title', who ? 'תודה רבה, ' + who + '!' : 'תודה רבה!');
        thanks.hidden = false;
        thanks.scrollIntoView({ block: 'center' });
        thanks.focus({ preventScroll: true });
      })
      .catch(function (err) {
        var msg = (err && err.message) || 'לא הצלחנו לשלוח את המשוב.';
        errorBox.textContent = msg;
        if (/קוד/.test(msg)) fieldError('code', msg);
      })
      .finally(function () {
        form.setAttribute('data-busy', '0');
        button.disabled = false;
        button.classList.remove('is-busy');
        button.removeAttribute('aria-busy');
      });
  }

  /* ---------- עזר ---------- */
  function fieldError(name, msg) {
    var box = $('#fb-' + name + '-error');
    if (box) box.textContent = msg || '';
    var wrap = box ? box.closest('.field, .fb-overall') : null;
    if (wrap) wrap.classList.toggle('has-error', !!msg);
    var input = $('#fb-' + name);
    if (input) {
      if (msg) input.setAttribute('aria-invalid', 'true');
      else input.removeAttribute('aria-invalid');
    }
  }

  function isIso(v) { return /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')); }
  function formatLong(iso) {
    var p = iso.split('-').map(Number);
    try {
      return new Intl.DateTimeFormat('he-IL', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
        .format(new Date(Date.UTC(p[0], p[1] - 1, p[2])));
    } catch (err) { return iso; }
  }
  function addRow(dl, label, value) {
    var dd = el('dd');
    if (value && typeof value === 'object') dd.appendChild(value); else dd.textContent = value;
    dl.appendChild(el('div', {}, el('dt', { text: label }), dd));
  }
  function setText(sel, value) { var n = $(sel); if (n) n.textContent = value == null ? '' : value; }
  function clear(node) { while (node && node.firstChild) node.removeChild(node.firstChild); }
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
