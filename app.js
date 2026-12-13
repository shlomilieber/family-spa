(function () {
  'use strict';

  var DAY_SHORT = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];
  var DAY_LONG = ['יום ראשון', 'יום שני', 'יום שלישי', 'יום רביעי', 'יום חמישי', 'יום שישי', 'שבת'];
  var STEP_ORDER = ['treatment', 'date', 'time', 'details'];
  var STEP_LABELS = ['טיפול', 'תאריך', 'שעה', 'פרטים'];

  var state = {
    config: window.SPA_CONFIG || {},
    catalog: null,
    connected: false,
    category: 'הכל',
    slotRequest: 0,
    booking: freshBooking()
  };

  document.addEventListener('DOMContentLoaded', init);

  function freshBooking() {
    return {
      step: 'treatment',
      treatmentId: '',
      date: '',
      time: '',
      slots: null,
      slotsMessage: '',
      slotsLoading: false,
      result: null
    };
  }

  function init() {
    document.addEventListener('click', onClick);
    document.addEventListener('submit', onSubmit);
    var code = document.getElementById('cancel-code');
    if (code) {
      code.addEventListener('input', function () {
        var cleaned = code.value.toUpperCase().replace(/\s+/g, '').slice(0, 6);
        if (cleaned !== code.value) code.value = cleaned;
      });
    }
    var year = document.getElementById('footer-year');
    if (year) year.textContent = String(new Date().getFullYear());
    render();
    if (apiUrl()) loadCatalog();
    else showSetup();
  }

  function apiUrl() {
    var raw = state.config && state.config.apiUrl ? String(state.config.apiUrl).trim() : '';
    if (!/^https:\/\//i.test(raw)) return '';
    return raw;
  }

  function showSetup() {
    setBanner(
      'האתר במצב הקמה. כדי לחבר את הגיליון, פתחו את config.js והדביקו בשדה apiUrl את כתובת אפליקציית הרשת של Google Apps Script (הכתובת מסתיימת ב-exec). השם, הטקסטים, הטיפולים, המחירים, השעות והתמונות מגיעים מהגיליון ומתיקיית התמונות — לא מקובץ קבוע באתר.',
      false
    );
  }

  function loadCatalog() {
    setBanner('טוענים את הספא מהגיליון…', false);
    api('catalog')
      .then(function (data) {
        state.catalog = data;
        state.connected = true;
        setBanner('', false);
        render();
      })
      .catch(function (err) {
        state.catalog = null;
        state.connected = false;
        setBanner(
          (err && err.message) || 'לא הצלחנו להתחבר לגיליון. בדקו את apiUrl ב-config.js ואת פריסת ה-Web App.',
          true
        );
        render();
      });
  }

  function api(action, payload) {
    var url = apiUrl();
    if (!url) return Promise.reject(new Error('האתר עדיין לא מחובר לגיליון.'));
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
        var cleaned = String(text || '').replace(/^\uFEFF/, '').replace(/^\)\]\}',?\s*/, '');
        if (!cleaned || cleaned.trim().charAt(0) === '<') {
          throw new Error('השרת החזיר דף במקום נתונים. ודאו שה-Web App פורסם עם גישה לכל אחד, גם בלי חשבון Google.');
        }
        var data;
        try {
          data = JSON.parse(cleaned);
        } catch (err) {
          throw new Error('תשובה לא צפויה מהשרת.');
        }
        if (!data.ok) throw new Error(data.error || 'הבקשה לא הצליחה.');
        return data;
      })
      .catch(function (err) {
        if (err && err.name === 'AbortError') {
          throw new Error('החיבור לגיליון לקח יותר מדי זמן. נסו שוב.');
        }
        if (err && err.message && /failed to fetch|network|load failed/i.test(err.message)) {
          throw new Error('לא הצלחנו להתחבר לשרת. בדקו את כתובת apiUrl ואת החיבור לאינטרנט.');
        }
        throw err;
      })
      .finally(function () {
        if (timer) clearTimeout(timer);
      });
  }

  function onClick(event) {
    var button = event.target.closest ? event.target.closest('[data-action]') : null;
    if (!button || button.disabled) return;
    var action = button.getAttribute('data-action');
    if (action === 'pick-category') {
      state.category = button.getAttribute('data-category') || 'הכל';
      renderTreatments();
      markSelected();
    } else if (action === 'pick-treatment') {
      selectTreatment(button.getAttribute('data-id'));
    } else if (action === 'pick-date') {
      selectDate(button.getAttribute('data-date'));
    } else if (action === 'pick-time') {
      selectTime(button.getAttribute('data-time'));
    } else if (action === 'booking-back') {
      goBack();
    } else if (action === 'booking-restart') {
      restartBooking();
    }
  }

  function onSubmit(event) {
    var form = event.target;
    if (!form || !form.id) return;
    if (form.id === 'booking-form' || form.id === 'cancel-form') {
      event.preventDefault();
    }
    if (form.id === 'booking-form') submitBooking(form);
    if (form.id === 'cancel-form') submitCancel(form);
  }

  function render() {
    renderChrome();
    renderStory();
    renderTreatments();
    renderGallery();
    renderHours();
    renderBooking();
    markSelected();
  }

  function renderChrome() {
    var name = siteName();
    document.title = name;
    text('#brand-name', name);
    text('#hero-title', name);
    text('#footer-name', name);
    var settings = settingsOf();
    var tagline = document.getElementById('hero-tagline');
    var welcome = document.getElementById('hero-welcome');
    if (tagline) tagline.textContent = settings.tagline || '';
    if (welcome) {
      welcome.textContent = settings.welcome || '';
      welcome.hidden = !settings.welcome;
    }
    var photo = document.getElementById('hero-photo');
    if (photo) photo.src = resolveImage(settings.heroImage) || 'images/hero.svg';
  }

  function renderStory() {
    var section = document.getElementById('story');
    var target = document.getElementById('story-text');
    var settings = settingsOf();
    var story = settings.story || '';
    var sameAsWelcome = story && story === (settings.welcome || '');
    if (target) target.textContent = story;
    if (section) section.hidden = !story || sameAsWelcome;
  }

  function renderTreatments() {
    var intro = document.getElementById('treatments-intro');
    var list = document.getElementById('treatments-list');
    var bar = document.getElementById('category-bar');
    if (!list || !bar) return;
    clear(list);
    clear(bar);
    var treatments = (state.catalog && state.catalog.treatments) || [];
    if (!state.connected) {
      if (intro) intro.textContent = 'הטיפולים יופיעו כאן מתוך הלשונית «טיפולים» בגיליון, אחרי החיבור.';
      return;
    }
    if (!treatments.length) {
      if (intro) intro.textContent = 'אין טיפולים פעילים כרגע. מוסיפים שורה בגיליון ומסמנים «כן» בעמודת פעיל.';
      return;
    }
    if (intro) intro.textContent = 'בוחרים טיפול כדי לעבור לקביעת תור.';
    var categories = [];
    treatments.forEach(function (item) {
      var category = item.category || 'כללי';
      if (categories.indexOf(category) === -1) categories.push(category);
    });
    if (categories.length > 1) {
      ['הכל'].concat(categories).forEach(function (category) {
        var chip = el('button', {
          type: 'button',
          class: 'chip' + (state.category === category ? ' is-selected' : ''),
          'data-action': 'pick-category',
          'data-category': category,
          'aria-pressed': state.category === category ? 'true' : 'false',
          text: category
        });
        bar.appendChild(chip);
      });
    }
    treatments.filter(function (item) {
      if (state.category === 'הכל') return true;
      return (item.category || 'כללי') === state.category;
    }).forEach(function (item) {
      list.appendChild(treatmentCard(item));
    });
  }

  function treatmentCard(item) {
    var src = resolveImage(item.image);
    var media = src
      ? el('img', { src: src, alt: '' })
      : el('div', { class: 'treatment-fallback', 'aria-hidden': 'true' });
    if (src) {
      media.addEventListener('error', function () {
        var fallback = el('div', { class: 'treatment-fallback', 'aria-hidden': 'true' });
        media.replaceWith(fallback);
      });
    }
    var body = el('div', { class: 'treatment-body' },
      item.category ? el('span', { class: 'kicker', text: item.category }) : null,
      el('h3', { text: item.name }),
      item.description ? el('p', { class: 'muted prose', text: item.description }) : null,
      el('p', { class: 'meta' },
        el('span', { text: formatDuration(item.duration) }),
        el('span', { text: formatPrice(item.price) })
      )
    );
    return el('button', {
      type: 'button',
      class: 'treatment-card',
      'data-action': 'pick-treatment',
      'data-id': item.id,
      'aria-pressed': 'false'
    }, media, body);
  }

  function renderGallery() {
    var section = document.getElementById('gallery');
    var list = document.getElementById('gallery-list');
    var nav = document.getElementById('nav-gallery');
    if (!section || !list) return;
    clear(list);
    var items = ((state.catalog && state.catalog.gallery) || []).filter(function (item) {
      return resolveImage(item.image);
    });
    var show = items.length > 0;
    section.hidden = !show;
    if (nav) nav.hidden = !show;
    items.forEach(function (item) {
      var img = el('img', {
        src: resolveImage(item.image),
        alt: item.title || item.caption || 'תמונה מהגלריה',
        loading: 'lazy'
      });
      img.addEventListener('error', function () { img.remove(); });
      var caption = el('figcaption');
      if (item.title) caption.appendChild(el('strong', { text: item.title }));
      if (item.caption && item.caption !== item.title) caption.appendChild(el('span', { text: item.caption }));
      var figure = el('figure', { class: 'gallery-card' }, img);
      if (caption.childNodes.length) figure.appendChild(caption);
      list.appendChild(figure);
    });
  }

  function renderHours() {
    var list = document.getElementById('hours-list');
    var intro = document.getElementById('hours-intro');
    var contact = document.getElementById('contact');
    if (!list || !contact) return;
    clear(list);
    clear(contact);
    var hours = (state.catalog && state.catalog.hours) || [];
    if (!state.connected || !hours.length) {
      if (intro) intro.textContent = 'שעות הפעילות יופיעו כאן מהלשונית «שעות פעילות».';
      return;
    }
    if (intro) intro.textContent = '';
    hours.forEach(function (row) {
      var label = DAY_LONG[row.dayIndex] || row.label || '';
      var when = row.active && row.open && row.close ? row.open + '–' + row.close : 'סגור';
      var line = el('div', { class: 'hour-row' + (row.active ? '' : ' is-closed') },
        el('span', { text: label }),
        el('span', { class: 'ltr', text: when })
      );
      list.appendChild(line);
    });
    var settings = settingsOf();
    if (settings.phone) {
      var phone = el('p', {}, el('span', { text: 'טלפון' }));
      var link = el('a', { class: 'ltr', href: 'tel:' + String(settings.phone).replace(/[^\d+]/g, ''), text: settings.phone });
      phone.appendChild(link);
      contact.appendChild(phone);
    }
    if (settings.address) {
      var address = el('p', {}, el('span', { text: 'כתובת' }));
      address.appendChild(el('a', {
        href: 'https://maps.google.com/?q=' + encodeURIComponent(settings.address),
        target: '_blank',
        rel: 'noopener noreferrer',
        text: settings.address
      }));
      contact.appendChild(address);
    }
    contact.hidden = !contact.childNodes.length;
  }

  function renderBooking() {
    var panel = document.getElementById('booking-panel');
    if (!panel) return;
    clear(panel);
    if (!state.connected) {
      panel.appendChild(el('p', {
        class: 'empty',
        text: 'קביעת התור תיפתח כשהאתר מחובר לגיליון. בוחרים טיפול, אחר כך תאריך ושעה פנויה, ומשאירים שם.'
      }));
      return;
    }
    var treatments = (state.catalog && state.catalog.treatments) || [];
    if (!treatments.length) {
      panel.appendChild(el('p', {
        class: 'empty',
        text: 'ברגע שיהיו טיפולים פעילים בגיליון, אפשר יהיה לקבוע כאן תור.'
      }));
      return;
    }
    if (state.booking.step === 'done' && state.booking.result) {
      panel.appendChild(renderConfirmation());
      return;
    }
    panel.appendChild(renderSteps());
    if (state.booking.step === 'treatment') panel.appendChild(renderTreatmentStep(treatments));
    else if (state.booking.step === 'date') panel.appendChild(renderDateStep());
    else if (state.booking.step === 'time') panel.appendChild(renderTimeStep());
    else panel.appendChild(renderDetailsStep());
  }

  function renderSteps() {
    var list = el('ol', { class: 'steps' });
    var current = STEP_ORDER.indexOf(state.booking.step);
    STEP_LABELS.forEach(function (label, index) {
      var cls = index === current ? 'is-current' : index < current ? 'is-done' : '';
      list.appendChild(el('li', { class: cls, text: label }));
    });
    return list;
  }

  function renderTreatmentStep(treatments) {
    var box = el('div', {}, el('p', { class: 'summary', text: 'איזה טיפול מתאים להיום?' }));
    var choices = el('div', { class: 'choice-list' });
    treatments.forEach(function (item) {
      choices.appendChild(el('button', {
        type: 'button',
        class: 'choice',
        'data-action': 'pick-treatment',
        'data-id': item.id,
        text: item.name + ' · ' + formatDuration(item.duration) + ' · ' + formatPrice(item.price)
      }));
    });
    box.appendChild(choices);
    return box;
  }

  function renderDateStep() {
    var treatment = findTreatment(state.booking.treatmentId);
    var box = el('div');
    box.appendChild(summaryLine(treatment));
    var grid = el('div', { class: 'date-grid' });
    eachDate().forEach(function (iso) {
      var index = weekdayIndex(iso);
      var hours = dayHours(index);
      var reason = blockedReason(iso);
      var closed = !hours || !hours.active || reason;
      var button = el('button', {
        type: 'button',
        class: 'date-btn' + (state.booking.date === iso ? ' is-selected' : ''),
        'data-action': 'pick-date',
        'data-date': iso,
        'aria-pressed': state.booking.date === iso ? 'true' : 'false'
      }, el('strong', { text: DAY_SHORT[index] || '' }), el('span', { text: chipDate(iso) }));
      if (closed) {
        button.disabled = true;
        button.title = reason || 'הספא סגור ביום הזה';
        button.appendChild(el('small', { text: 'סגור' }));
      }
      grid.appendChild(button);
    });
    box.appendChild(grid);
    box.appendChild(backButton());
    return box;
  }

  function renderTimeStep() {
    var treatment = findTreatment(state.booking.treatmentId);
    var box = el('div');
    box.appendChild(summaryLine(treatment));
    if (state.booking.slotsLoading) {
      box.appendChild(el('p', { text: 'בודקים שעות פנויות…' }));
    } else if (!state.booking.slots || !state.booking.slots.length) {
      box.appendChild(el('p', { class: 'empty', text: state.booking.slotsMessage || 'אין שעות פנויות ביום הזה.' }));
    } else {
      var grid = el('div', { class: 'time-grid' });
      state.booking.slots.forEach(function (time) {
        grid.appendChild(el('button', {
          type: 'button',
          class: 'time-btn' + (state.booking.time === time ? ' is-selected' : ''),
          'data-action': 'pick-time',
          'data-time': time,
          text: time
        }));
      });
      box.appendChild(grid);
    }
    box.appendChild(backButton());
    return box;
  }

  function renderDetailsStep() {
    var treatment = findTreatment(state.booking.treatmentId);
    var box = el('div');
    box.appendChild(summaryLine(treatment));
    var form = el('form', { id: 'booking-form', novalidate: 'novalidate' });
    form.appendChild(field('שם', 'name', 'text', true));
    form.appendChild(field('משפחה (לא חובה)', 'family', 'text', false));
    form.appendChild(field('טלפון (לא חובה)', 'phone', 'tel', false));
    form.appendChild(field('דוא״ל (לא חובה)', 'email', 'email', false));
    var notes = el('label', { class: 'field', text: 'הערות (לא חובה)' });
    notes.appendChild(el('textarea', { name: 'notes', maxlength: '500' }));
    form.appendChild(notes);
    form.appendChild(el('p', { id: 'booking-error', class: 'error', role: 'alert' }));
    var actions = el('div', { class: 'form-actions' });
    actions.appendChild(el('button', { type: 'submit', class: 'button', text: 'שמירת התור' }));
    actions.appendChild(el('button', { type: 'button', class: 'button secondary', 'data-action': 'booking-back', text: 'חזרה' }));
    form.appendChild(actions);
    box.appendChild(form);
    var phone = form.querySelector('input[name="phone"]');
    var email = form.querySelector('input[name="email"]');
    if (phone) phone.setAttribute('dir', 'ltr');
    if (email) email.setAttribute('dir', 'ltr');
    return box;
  }

  function renderConfirmation() {
    var booking = state.booking.result;
    var box = el('div', { class: 'confirm' });
    box.appendChild(el('h3', { text: 'התור נשמר' }));
    box.appendChild(el('p', { text: 'שמרו את הקוד. איתו אפשר לבטל את התור.' }));
    box.appendChild(el('p', { class: 'booking-code', text: booking.code || '' }));
    box.appendChild(el('p', {
      text: [booking.treatment, formatFullDate(booking.date), booking.time].filter(Boolean).join(' · ')
    }));
    box.appendChild(el('p', {
      text: [formatDuration(booking.duration), formatPrice(booking.price)].filter(Boolean).join(' · ')
    }));
    box.appendChild(el('button', {
      type: 'button',
      class: 'button',
      'data-action': 'booking-restart',
      text: 'קביעת תור נוסף'
    }));
    return box;
  }

  function field(label, name, type, required) {
    var input = el('input', {
      name: name,
      type: type,
      autocomplete: name === 'family' ? 'family-name' : name === 'phone' ? 'tel' : name === 'name' ? 'name' : name
    });
    if (required) input.required = true;
    if (name === 'phone') input.setAttribute('inputmode', 'tel');
    var wrap = el('label', { class: 'field', text: label });
    wrap.appendChild(input);
    return wrap;
  }

  function summaryLine(treatment) {
    var bits = [];
    if (treatment) bits.push(treatment.name);
    if (state.booking.date) bits.push(formatFullDate(state.booking.date));
    if (state.booking.time) bits.push(state.booking.time);
    if (treatment) bits.push(formatDuration(treatment.duration) + ' · ' + formatPrice(treatment.price));
    return el('p', { class: 'summary', text: bits.join(' · ') });
  }

  function backButton() {
    return el('div', { class: 'form-actions' }, el('button', {
      type: 'button',
      class: 'button secondary',
      'data-action': 'booking-back',
      text: 'חזרה'
    }));
  }

  function selectTreatment(id) {
    if (!findTreatment(id)) return;
    state.booking.treatmentId = id;
    state.booking.date = '';
    state.booking.time = '';
    state.booking.slots = null;
    state.booking.result = null;
    state.booking.step = 'date';
    renderBooking();
    markSelected();
    scrollToBooking();
  }

  function selectDate(iso) {
    if (!iso) return;
    state.booking.date = iso;
    state.booking.time = '';
    state.booking.slots = null;
    state.booking.slotsMessage = '';
    state.booking.slotsLoading = true;
    state.booking.step = 'time';
    renderBooking();
    var request = ++state.slotRequest;
    api('slots', { date: iso, treatmentId: state.booking.treatmentId })
      .then(function (data) {
        if (request !== state.slotRequest) return;
        state.booking.slots = data.slots || [];
        state.booking.slotsMessage = data.message || '';
        state.booking.slotsLoading = false;
        renderBooking();
      })
      .catch(function (err) {
        if (request !== state.slotRequest) return;
        state.booking.slots = [];
        state.booking.slotsMessage = err.message || 'לא הצלחנו לטעון שעות.';
        state.booking.slotsLoading = false;
        renderBooking();
      });
  }

  function selectTime(time) {
    state.booking.time = time;
    state.booking.step = 'details';
    renderBooking();
  }

  function goBack() {
    var step = state.booking.step;
    if (step === 'date') {
      state.booking.step = 'treatment';
      state.booking.treatmentId = '';
    } else if (step === 'time') {
      state.slotRequest += 1;
      state.booking.step = 'date';
      state.booking.time = '';
    } else if (step === 'details') {
      state.booking.step = 'time';
    }
    renderBooking();
    markSelected();
  }

  function restartBooking() {
    state.booking = freshBooking();
    renderBooking();
    markSelected();
    scrollToBooking();
  }

  function submitBooking(form) {
    if (form.getAttribute('data-busy') === '1') return;
    var error = document.getElementById('booking-error');
    var name = form.name.value.trim();
    var phone = form.phone.value.trim();
    var email = form.email.value.trim();
    if (name.length < 2) return setFormError(error, 'נא למלא שם.');
    if (phone && !isPhone(phone)) return setFormError(error, 'מספר הטלפון לא נראה תקין.');
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return setFormError(error, 'כתובת הדוא״ל לא נראית תקינה.');
    setFormError(error, '');
    form.setAttribute('data-busy', '1');
    var button = form.querySelector('button[type="submit"]');
    if (button) button.disabled = true;
    api('book', {
      treatmentId: state.booking.treatmentId,
      date: state.booking.date,
      time: state.booking.time,
      name: name,
      phone: phone,
      email: email,
      family: form.family.value.trim(),
      notes: form.notes.value.trim()
    })
      .then(function (data) {
        state.booking.result = data.booking;
        state.booking.step = 'done';
        renderBooking();
      })
      .catch(function (err) {
        setFormError(error, err.message || 'לא הצלחנו לשמור את התור.');
        form.setAttribute('data-busy', '0');
        if (button) button.disabled = false;
      });
  }

  function submitCancel(form) {
    var result = document.getElementById('cancel-result');
    if (!state.connected) {
      if (result) result.textContent = 'הביטול יעבוד אחרי חיבור הגיליון.';
      return;
    }
    var code = String(form.code.value || '').toUpperCase().replace(/[\s-]/g, '');
    if (!/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/.test(code)) {
      if (result) result.textContent = 'הקוד בנוי מ-6 תווים, בלי 0, 1, O, I או L.';
      return;
    }
    var button = form.querySelector('button[type="submit"]');
    if (button) button.disabled = true;
    if (result) result.textContent = 'מבטלים…';
    api('cancel', { code: code })
      .then(function (data) {
        var booking = data.booking || {};
        if (result) {
          result.textContent = 'התור בוטל' +
            (booking.date ? ': ' + formatFullDate(booking.date) + (booking.time ? ' בשעה ' + booking.time : '') : '') +
            '.';
        }
        form.code.value = '';
      })
      .catch(function (err) {
        if (result) result.textContent = err.message || 'לא הצלחנו לבטל את התור.';
      })
      .finally(function () {
        if (button) button.disabled = false;
      });
  }

  function markSelected() {
    var id = state.booking.treatmentId;
    var cards = document.querySelectorAll('[data-action="pick-treatment"]');
    Array.prototype.forEach.call(cards, function (card) {
      var on = card.getAttribute('data-id') === id;
      card.classList.toggle('is-selected', on);
      card.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  function scrollToBooking() {
    var section = document.getElementById('booking');
    if (!section) return;
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    section.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  }

  function settingsOf() {
    return (state.catalog && state.catalog.settings) || {};
  }

  function siteName() {
    if (settingsOf().siteName) return settingsOf().siteName;
    if (state.config && state.config.fallbackName) return state.config.fallbackName;
    return 'ספא משפחתי';
  }

  function findTreatment(id) {
    var list = (state.catalog && state.catalog.treatments) || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  function eachDate() {
    var settings = settingsOf();
    var dates = [];
    if (!settings.today || !settings.maxDate) return dates;
    var cursor = settings.today;
    var guard = 0;
    while (cursor <= settings.maxDate && guard < 92) {
      dates.push(cursor);
      cursor = addDays(cursor, 1);
      guard++;
    }
    return dates;
  }

  function dayHours(index) {
    var hours = (state.catalog && state.catalog.hours) || [];
    for (var i = 0; i < hours.length; i++) if (hours[i].dayIndex === index) return hours[i];
    return null;
  }

  function blockedReason(iso) {
    var list = (state.catalog && state.catalog.blocked) || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i].date === iso) return list[i].reason || 'סגור';
    }
    return '';
  }

  function weekdayIndex(iso) {
    var parts = iso.split('-').map(Number);
    return new Date(Date.UTC(parts[0], parts[1] - 1, parts[2])).getUTCDay();
  }

  function addDays(iso, days) {
    var parts = iso.split('-').map(Number);
    var date = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + days));
    return date.toISOString().slice(0, 10);
  }

  function chipDate(iso) {
    var parts = iso.split('-');
    return String(Number(parts[2])) + '.' + String(Number(parts[1]));
  }

  function formatFullDate(iso) {
    if (!iso) return '';
    var parts = iso.split('-').map(Number);
    try {
      return new Intl.DateTimeFormat('he-IL', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        timeZone: 'UTC'
      }).format(new Date(Date.UTC(parts[0], parts[1] - 1, parts[2])));
    } catch (err) {
      return iso;
    }
  }

  function formatDuration(minutes) {
    var value = Math.round(Number(minutes));
    if (!value) return '';
    if (value === 60) return 'שעה';
    if (value === 90) return 'שעה וחצי';
    if (value === 120) return 'שעתיים';
    return value + ' דקות';
  }

  function formatPrice(price) {
    var value = Number(price);
    if (!isFinite(value)) return '';
    try {
      return new Intl.NumberFormat('he-IL', {
        style: 'currency',
        currency: 'ILS',
        maximumFractionDigits: Math.round(value * 100) % 100 === 0 ? 0 : 2
      }).format(value);
    } catch (err) {
      return value + ' ₪';
    }
  }

  function resolveImage(raw) {
    var value = String(raw || '').trim();
    if (!value) return '';
    if (/^https?:\/\//i.test(value)) {
      try {
        var url = new URL(value);
        if (url.protocol === 'http:' || url.protocol === 'https:') return url.href;
      } catch (err) {
        return '';
      }
    }
    if (/^[a-z][a-z0-9+.-]*:/i.test(value)) return '';
    var path = value.replace(/\\/g, '/');
    if (path.indexOf('..') !== -1) return '';
    path = path.replace(/^\.\//, '').replace(/^\/+/, '');
    if (/^images\//i.test(path)) path = path.replace(/^images\//i, '');
    if (!path || path.indexOf('/') !== -1) return '';
    if (!/^[\w\u0590-\u05FF. ()-]+$/u.test(path)) return '';
    return 'images/' + path;
  }

  function isPhone(value) {
    if (!/^[0-9+\-()\s]+$/.test(value)) return false;
    var digits = value.replace(/\D/g, '');
    return digits.length >= 7 && digits.length <= 15;
  }

  function setBanner(message, isError) {
    var banner = document.getElementById('setup-banner');
    if (!banner) return;
    banner.hidden = !message;
    banner.textContent = message || '';
    banner.classList.toggle('is-error', !!isError && !!message);
  }

  function setFormError(node, message) {
    if (node) node.textContent = message || '';
  }

  function text(selector, value) {
    var node = document.querySelector(selector);
    if (node) node.textContent = value || '';
  }

  function clear(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    var children = Array.prototype.slice.call(arguments, 2);
    if (attrs) {
      Object.keys(attrs).forEach(function (key) {
        if (key === 'class') node.className = attrs[key];
        else if (key === 'text') node.textContent = attrs[key] == null ? '' : String(attrs[key]);
        else if (attrs[key] != null && attrs[key] !== false) node.setAttribute(key, String(attrs[key]));
      });
    }
    children.forEach(function (child) {
      if (child == null || child === false) return;
      node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
    });
    return node;
  }
})();
