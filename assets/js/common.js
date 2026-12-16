/**
 * עזרים משותפים ל-app.js ול-assets/js/feedback.js.
 * נטען לפניהם ב-index.html וב-feedback.html.
 */
(function (window) {
  'use strict';

  var $ = function (sel, root) { return (root || document).querySelector(sel); };

  function apiUrl() {
    var cfg = window.SPA_CONFIG || {};
    var raw = cfg.apiUrl ? String(cfg.apiUrl).trim() : '';
    return /^https:\/\//i.test(raw) ? raw : '';
  }

  /** notConnectedMessage: ההודעה כשאין כתובת שרת (שונה בין הדפים, כדי לשמור על הנוסח הקיים). */
  function api(action, payload, notConnectedMessage) {
    var url = apiUrl();
    if (!url) return Promise.reject(new Error(notConnectedMessage || 'האתר עדיין לא מחובר למערכת התורים.'));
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
        var cleaned = String(text || '').replace(/^\ufeff/, '').replace(/^\)\]\}',?\s*/, '');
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

  function isIso(v) { return /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')); }

  function formatLong(iso) {
    var p = String(iso).split('-').map(Number);
    try {
      return new Intl.DateTimeFormat('he-IL', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
        .format(new Date(Date.UTC(p[0], p[1] - 1, p[2])));
    } catch (err) { return iso; }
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

  window.SPA_COMMON = {
    apiUrl: apiUrl, api: api, isIso: isIso, formatLong: formatLong,
    setText: setText, clear: clear, el: el
  };
})(window);
