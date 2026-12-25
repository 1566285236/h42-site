/* ============================================================
 * ИНСТИТУТ ПРИКЛАДНОЙ ИЗОЛЯЦИИ
 * js/app.js — терминальный интерфейс · SPA без сервера
 * ============================================================ */
(function () {
  'use strict';

  var ARG = window.ARG;
  if (!ARG) {
    document.body.innerHTML = '<pre style="color:#ff5a3d;padding:40px;font-family:monospace">ОШИБКА: js/data.js не загружен. Проверьте путь.</pre>';
    return;
  }
  var cfg = ARG.config || {};
  var REPORTS = ARG.reports || [];
  var ARCHIVE = ARG.archive || [];
  var BOT = ARG.bot || [];
  var DOSSIER = ARG.dossier || {};

  /* ---------- состояния ---------- */
  var state = {
    authed: false,
    route: 'dossier',
    reportId: null,
    sound: cfg.soundEnabled !== false,
    unlocked: {},
    attempts: 0,
    cooldown: false,
    startedAt: Date.now(),
  };

  /* ---------- DOM-ссылки ---------- */
  function $(id) { return document.getElementById(id); }
  var entryScreen = $('entry-screen');
  var mainScreen = $('main-screen');
  var entryText = $('entry-text');
  var entryInput = $('entry-code');
  var entrySubmit = $('entry-submit');
  var entryError = $('entry-error');
  var content = $('content');
  var leftNav = $('left-nav');
  var logLines = $('log-lines');

  /* ---------- звукоряд ---------- */
  var audioCtx = null;
  function blip(freq, dur, vol) {
    if (!state.sound) return;
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      var o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.type = 'square'; o.frequency.value = freq || 1600;
      g.gain.setValueAtTime(vol || 0.018, audioCtx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + (dur || 0.02));
      o.connect(g); g.connect(audioCtx.destination);
      o.start(); o.stop(audioCtx.currentTime + (dur || 0.02));
    } catch (e) { /* звук не критичен */ }
  }
  function typeClick() { blip(1200 + Math.random() * 700, 0.018, 0.012); }
  function okSound() { blip(720, 0.07, 0.04); setTimeout(function () { blip(1080, 0.09, 0.04); }, 80); }
  function errSound() { blip(190, 0.16, 0.05); setTimeout(function () { blip(140, 0.18, 0.05); }, 120); }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  function now() {
    var d = new Date();
    var p = function (n) { return String(n).padStart(2, '0'); };
    return p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
  }

  /* ---------- журнал ---------- */
  function log(kind, text) {
    if (!logLines) return;
    var div = document.createElement('div');
    div.className = 'log-line log-' + (kind || 'SYS');
    div.innerHTML = '<span class="t">[' + now() + ']</span><span class="k">' + esc(kind || 'SYS').toUpperCase() + '</span><span class="m">' + esc(text) + '</span>';
    logLines.appendChild(div);
    while (logLines.children.length > 90) logLines.removeChild(logLines.firstChild);
    logLines.scrollTop = logLines.scrollHeight;
  }

  /* ---------- печатающий текст / scramble ---------- */
  function typeOut(el, text, ms) {
    return new Promise(function (resolve) {
      var i = 0; el.textContent = '';
      var t = setInterval(function () {
        el.textContent = text.slice(0, ++i);
        if (i >= text.length) { clearInterval(t); resolve(); }
      }, ms || 22);
    });
  }

  function scramble(el, finalText, ms, done) {
    var chars = '#%&@$?!*+=<>/\\|01';
    var start = Date.now();
    var iv = setInterval(function () {
      if (Date.now() - start > ms) {
        clearInterval(iv); el.textContent = finalText; if (done) done();
        return;
      }
      var s = '';
      for (var i = 0; i < finalText.length; i++) {
        s += Math.random() < 0.55 ? finalText[i] : chars[(Math.random() * chars.length) | 0];
      }
      el.textContent = s;
    }, 34);
  }

  /* ---------- звукоряд кнопок ---------- */
  document.addEventListener('keydown', function (e) {
    if (e.target && e.target.tagName === 'INPUT') typeClick();
  });

  /* ============================================================================
   * ЭКРАН ВХОДА
   * ========================================================================== */
  var ENTRY_TEXT =
    '══════════════════════════════════════════\n' +
    '  ' + cfg.institute + '\n' +
    '  ' + cfg.terminal + ' · СЕКТОР 42\n' +
    '══════════════════════════════════════════\n\n' +
    'ДОСТУП ОГРАНИЧЕН.\n\n' +
    'ВВЕДИТЕ КОД ОПЕРАТОРА.\n\n' +
    'ЖДУ…';

  function runEntryTyping() {
    typeOut(entryText, ENTRY_TEXT, 14);
    if (entryInput) entryInput.focus();
  }

  function showEntryError(msg, isLockout) {
    entryError.textContent = msg;
    entryError.classList.add('is-on', 'is-error');
    entryError.classList.toggle('is-lockout', !!isLockout);
    errSound();
  }

  function tryLogin() {
    if (state.cooldown) return;
    var code = (entryInput.value || '').trim().toUpperCase();
    if (!code) { showEntryError('⚠ КОД НЕ ВВЕДЁН'); return; }
    if (code === String(cfg.operatorCode || '').trim().toUpperCase()) {
      state.authed = true;
      entryError.textContent = '';
      entryError.classList.remove('is-on', 'is-error', 'is-lockout');
      enterMainScreen();
    } else {
      state.attempts++;
      var msg = '⚠ ОШИБКА ДОСТУПА · ПРОБОЙ ' + state.attempts + '/5';
      showEntryError(msg);
      if (state.attempts >= 5) {
        state.cooldown = true;
        entrySubmit.disabled = true;
        entryInput.disabled = true;
        var s = 10;
        showEntryError('⚠ ДОСТУП ЗАБЛОКИРОВАН · ОПЕРАЦИЯ ДОЖИДАЕТ ' + s + ' c', true);
        var iv = setInterval(function () {
          s--;
          if (s <= 0) {
            clearInterval(iv);
            state.cooldown = false;
            state.attempts = 0;
            entrySubmit.disabled = false;
            entryInput.disabled = false;
            entryError.classList.remove('is-on', 'is-error', 'is-lockout');
            entryError.textContent = '';
          } else {
            entryError.textContent = '⚠ ДОСТУП ЗАБЛОКИРОВАН · ОПЕРАЦИЯ ДОЖИДАЕТ ' + s + ' c';
          }
        }, 1000);
      }
    }
  }

  async function enterMainScreen() {
    okSound();
    scramble(entryText, 'ДОСТУП РАЗРЕШЁН.\nСМЕНА ОПЕРАТОРА: В-9.\n\nТЕРМИНАЛ ЗАГРУЖЕН.', 700);
    await new Promise(function (r) { setTimeout(r, 950); });
    entryScreen.classList.add('exit');
    entryScreen.style.display = 'none';
    mainScreen.classList.remove('hidden');
    mainScreen.setAttribute('aria-hidden', 'false');
    mainScreen.classList.add('enter');
    state.startedAt = Date.now();
    render('dossier', true);
    startClock();
    streamEntryLogs();
  }

  function streamEntryLogs() {
    var boot = (ARG.logs && ARG.logs.boot) || [];
    var after = (ARG.logs && ARG.logs.afterLogin) || [];
    var hints = (ARG.logs && ARG.logs.hints) || [];
    var d = 0;
    boot.forEach(function (l) { d += 320; setTimeout(function () { log('SYS', l); }, d); });
    after.forEach(function (l) { d += 380; setTimeout(function () { log('SYS', l); }, d); });
    hints.forEach(function (l) { d += 3000; setTimeout(function () { log('SYS', l); }, d); });
  }

  /* ---------- часы ---------- */
  function startClock() {
    var el = $('header-clock');
    if (!el) return;
    var tick = function () { el.textContent = now(); };
    tick();
    if (startClock._iv) clearInterval(startClock._iv);
    startClock._iv = setInterval(tick, 1000);
  }

  /* ============================================================================
   * НАВИГАЦИЯ
   * ========================================================================== */
  var ROUTES = [
    { id: 'dossier', label: 'ОБЪЕКТ Х-42', icon: '◈' },
    { id: 'reports', label: 'ОТЧЁТЫ', icon: '▤' },
    { id: 'bot', label: 'ОПЕРАТОР В-9', icon: '◉' },
    { id: 'archive', label: 'АРХИВ', icon: '⌂' },
  ];

  function buildNav() {
    leftNav.innerHTML = ROUTES.map(function (r) {
      return '<button class="nav-item" data-route="' + r.id + '">' +
        '<span class="nav-icon">' + r.icon + '</span>' +
        '<span class="nav-label">' + r.label + '</span></button>';
    }).join('');
    leftNav.innerHTML += '<div class="nav-foot">ЭКЗ. № 003 · РЕЖИМ НАБЛЮДЕНИЯ</div>';
  }

  function updateNav() {
    var cur = state.route === 'report' ? 'reports' : state.route;
    leftNav.querySelectorAll('.nav-item').forEach(function (b) {
      b.classList.toggle('active', b.dataset.route === cur);
    });
  }

  /* ============================================================================
   * ВИДЫ
   * ========================================================================== */
  function render(route, first) {
    state.route = route || state.route;
    updateNav();
    var html = '';
    if (state.route === 'dossier') html = dossierHTML();
    else if (state.route === 'reports') html = reportsListHTML();
    else if (state.route === 'report') html = reportHTML(state.reportId);
    else if (state.route === 'bot') html = botHTML();
    else if (state.route === 'archive') html = archiveHTML();
    content.innerHTML = html;
    content.scrollTop = 0;
    bindContent();
    if (first) log('SYS', 'ФАЙЛ: терминал готов');
    else if (state.route === 'reports') log('SYS', 'ОТЧЁТЫ: ' + REPORTS.length + ' записей');
    else if (state.route === 'archive') log('SYS', 'АРХИВ: ' + ARCHIVE.length + ' записей · доступ ограничен');
    else if (state.route === 'bot') log('BOT', 'БАЗА ЗНАНИЙ В-9 загружена');
    else if (state.route === 'dossier') log('SYS', 'ДОСЬЕ: объект Х-42');
  }

  /* ---------- Досье ---------- */
  function dossierHTML() {
    var d = DOSSIER;
    var notes = (d.notes || []).map(function (n, i) {
      return '<li><span class="dim">' + String(i + 1).padStart(2, '0') + '</span>' + esc(n) + '</li>';
    }).join('');
    return (
      '<div class="page-head">' +
        '<div class="page-head-meta">ОБЪЕКТ · ДОСЬЕ</div>' +
        '<h1 class="page-title">Х-42</h1>' +
        '<div class="page-sub">' + esc(d.classification || '') + '</div>' +
      '</div>' +
      '<div class="dossier-grid">' +
        '<div class="dossier-card">' +
          '<h2 class="dd-h">КЛАССИФИКАЦИЯ И СТАТУС</h2>' +
          '<dl class="dd-list">' +
            '<div><dt>Классификация</dt><dd>' + esc(d.classification) + '</dd></div>' +
            '<div><dt>Статус изоляции</dt><dd>' + esc(d.status) + '</dd></div>' +
            '<div><dt>Класс опасности</dt><dd>' + esc(d.safety) + '</dd></div>' +
            '<div><dt>Срок наблюдения</dt><dd>' + esc(d.age) + '</dd></div>' +
            '<div><dt>Масса</dt><dd>' + esc(d.mass) + '</dd></div>' +
            '<div><dt>Температура</dt><dd>' + esc(d.temp) + '</dd></div>' +
          '</dl>' +
        '</div>' +
        '<div class="dossier-card dossier-card-wide">' +
          '<h2 class="dd-h">ФОТО / СХЕМА</h2>' +
          '<div class="diagram">' +
            '<div class="diagram-chamber"></div>' +
            '<div class="diagram-contour"></div>' +
            '<div class="diagram-eye"></div>' +
            '<div class="diagram-sensor s1"></div><div class="diagram-sensor s2"></div><div class="diagram-sensor s3"></div>' +
            '<div class="diagram-bar">██████</div>' +
            '<div class="diagram-bar bar2">████</div>' +
            '<canvas id="diagram-noise" class="diagram-noise"></canvas>' +
            '<div class="diagram-caption">СХЕМА · СТРАНИЦА 42-А · НЕОБРАТИМА</div>' +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div class="dossier-card">' +
        '<h2 class="dd-h">ЗАМЕТКИ ПОДСТРОЕК</h2>' +
        '<ul class="notes-list">' + notes + '</ul>' +
      '</div>'
    );
  }

  /* ---------- Отчёты: список ---------- */
  function reportsListHTML() {
    var rows = REPORTS.map(function (r) {
      return (
        '<button class="report-row" data-route="report" data-id="' + r.id + '">' +
          '<span class="report-row-name">' + esc(r.fileName) + '</span>' +
          '<span class="report-row-title">' + esc(r.title) + '</span>' +
          '<span class="report-row-arrow">→</span>' +
        '</button>'
      );
    }).join('');
    return (
      '<div class="page-head">' +
        '<div class="page-head-meta">ОФИЦИАЛЬНЫЕ ОТЧЁТЫ</div>' +
        '<h1 class="page-title">ОТЧЁТЫ</h1>' +
        '<div class="page-sub">Архив · ' + REPORTS.length + ' записей · неполная выборка</div>' +
        '<div class="page-hint">Имена файлов записаны в формате сканера. Первые буквы — намеренно.</div>' +
      '</div>' +
      '<div class="report-list">' + rows + '</div>'
    );
  }

  /* ---------- Отчёт: просмотр ---------- */
  function reportHTML(id) {
    var r = REPORTS.find(function (x) { return x.id === id; });
    if (!r) return '<div class="page-hint">Отчёт не найден.</div>';
    var isCaesar = r.id === 'r4';
    return (
      '<div class="page-head">' +
        '<button class="back-btn" data-route="reports">← ко всем отчётам</button>' +
        '<h1 class="page-title">' + esc(r.title) + '</h1>' +
        '<div class="page-sub">' + esc(r.fileName) + '</div>' +
      '</div>' +
      '<article class="scan">' +
        '<div class="scan-stamp ' + (r.stamp === 'УТВЕРЖДЕНО' ? 'stamp-ok' : 'stamp-secret') + '">' + esc(r.stamp || 'СОВЕРШЕННО СЕКРЕТНО') + '</div>' +
        '<div class="scan-meta">' + esc(r.meta || '') + '</div>' +
        '<div class="scan-body">' + r.body + '</div>' +
        '<div class="scan-foot"><span>ИНСТИТУТ ПРИКЛАДНОЙ ИЗОЛЯЦИИ</span><span>' + esc(r.fileName) + '</span></div>' +
      '</article>' +
      (isCaesar ? decoderHTML() : '')
    );
  }

  function decoderHTML() {
    return (
      '<div class="decoder">' +
        '<div class="decoder-head"><span class="decoder-mark">◈</span> ДЕКОДЕР СЕКРЕТА · сдвиг −3</div>' +
        '<div class="decoder-row">' +
          '<input id="caesar-input" class="decoder-input" type="text" spellcheck="false" autocomplete="off" value="ФЛРШ-7">' +
          '<button id="caesar-btn" type="button" class="decoder-btn">ДЕКОДЕР</button>' +
        '</div>' +
        '<div class="decoder-out" id="caesar-out"></div>' +
      '</div>'
    );
  }

  function caesar(text, shift) {
    var RUS = 'АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ';
    return String(text).toUpperCase().split('').map(function (ch) {
      var i = RUS.indexOf(ch);
      if (i === -1) return ch;
      var j = (i + shift + RUS.length * 4) % RUS.length;
      return RUS[j];
    }).join('');
  }

  /* ---------- Оператор В-9 ---------- */
  function botHTML() {
    return (
      '<div class="page-head">' +
        '<div class="page-head-meta">СИСТЕМА ОТВЕТОВ</div>' +
        '<h1 class="page-title">ОПЕРАТОР В-9</h1>' +
        '<div class="page-sub">Автоматизированный FAQ · вежливо, бесстрастно, услужливо</div>' +
      '</div>' +
      '<div class="bot-window">' +
        '<div class="bot-window-head">' +
          '<span class="bot-window-dot"></span>' +
          '<span class="bot-window-title">В-9 · СИСТЕМА ОТВЕТОВ · СЕКРЕТНО</span>' +
        '</div>' +
        '<div id="bot-msgs" class="bot-msgs"></div>' +
        '<div class="bot-input-row">' +
          '<input id="bot-input" class="bot-input" type="text" placeholder="Введите вопрос…" autocomplete="off" spellcheck="false">' +
          '<button id="bot-send" type="button">СЕНД</button>' +
        '</div>' +
      '</div>' +
      '<div class="bot-hint">Подсказка: В-9 будет отвечать. Иногда — не туда.</div>'
    );
  }

  function botLog(text, kind) {
    var msgs = $('bot-msgs');
    if (!msgs) return;
    var div = document.createElement('div');
    div.className = 'bot-msg bot-msg-' + (kind || 'bot');
    div.innerHTML = '<span class="bot-msg-who">' + (kind === 'user' ? 'ОПЕРАТОР' : 'В-9') + '</span><span class="bot-msg-text"></span>';
    msgs.appendChild(div);
    msgs.scrollTop = msgs.scrollHeight;
    var textEl = div.querySelector('.bot-msg-text');
    if (kind === 'user') { textEl.textContent = text; }
    else { typeInto(textEl, text); }
    if (kind === 'bot') log('BOT', 'ответ: ' + (text || '').slice(0, 70));
  }

  function typeInto(el, text) {
    var i = 0;
    el.textContent = '';
    var iv = setInterval(function () {
      el.textContent = text.slice(0, ++i);
      if (i >= text.length) clearInterval(iv);
    }, 14);
  }

  function normalizeQ(q) {
    return String(q).toLowerCase().replace(/[^a-zа-яё0-9\- ]/gi, ' ').replace(/\s+/g, ' ').trim();
  }

  function botAsk(q) {
    var text = q.trim();
    if (!text) return;
    botLog(text, 'user');
    log('SYS', 'запрос → В-9');
    var nq = normalizeQ(text);
    var found = null;
    for (var i = 0; i < BOT.length; i++) {
      var trig = BOT[i].triggers || [];
      for (var j = 0; j < trig.length; j++) {
        if (nq.indexOf(normalizeQ(trig[j])) !== -1) { found = BOT[i]; break; }
      }
      if (found) break;
    }
    var reply;
    var withGlitch = false;
    if (!found) {
      reply = 'Запрос не найден в базе знаний. Ваша оплошность ожидается.';
    } else {
      reply = found.text;
      if (found.access === 'admin') {
        withGlitch = true;
      } else {
        withGlitch = !!found.сбой || Math.random() < 0.10;
        if (withGlitch && !found.сбой) reply = reply + ' [неизвестный сбой]';
      }
    }
    setTimeout(function () {
      botLog(reply, 'bot');
      if (withGlitch) {
        var msgs = $('bot-msgs');
        if (msgs) {
          var last = msgs.lastElementChild;
          if (last) last.classList.add('is-glitch');
        }
        log('BOT', 'СБОЙ В-9 · ответоственная строка');
        errSound();
      }
    }, 350);
  }

  /* ---------- Архив ---------- */
  function archiveHTML() {
    var items = ARCHIVE.map(function (a) {
      var isOpen = !!state.unlocked[a.id];
      var contentHtml = isOpen
        ? '<div class="chapter"><div class="chapter-title">' + esc(a.chapterTitle || a.title) + '</div>' + a.chapter + '</div>'
        : '<div class="chapter-locked"><span class="lock-glyph">◈</span><span>ДОСТУП ОГРАНИЧЕН</span></div>';
      return (
        '<div class="archive-item" data-id="' + a.id + '">' +
          '<div class="archive-item-head">' +
            '<div><div class="archive-item-name">' + esc(a.fileName) + '</div>' +
            '<div class="archive-item-title">' + esc(a.title) + '</div></div>' +
            '<span class="archive-item-badge ' + (isOpen ? 'is-open' : '') + '">' + (isOpen ? 'ОТКРЫТО' : 'ЗАКРЫТО') + '</span>' +
          '</div>' +
          contentHtml +
        '</div>'
      );
    }).join('');
    return (
      '<div class="page-head">' +
        '<div class="page-head-meta">ЗАКРЫТЫЕ ФАЙЛЫ</div>' +
        '<h1 class="page-title">АРХИВ</h1>' +
        '<div class="page-sub">5 записей · 3 демо-кода доступны</div>' +
        '<div class="page-hint">Код каждой записи спрятан в структуре имён. Посмотрите на первую букву каждого имени отчёта.</div>' +
      '</div>' +
      '<div class="archive-list">' + items + '</div>' +
      '<div class="archive-unlock">' +
        '<div class="archive-unlock-label">ВВЕДИТЕ КОД АРХИВА</div>' +
        '<div class="archive-unlock-row">' +
          '<input id="archive-code" class="archive-input" type="text" autocomplete="off" spellcheck="false" placeholder="КОД">' +
          '<button id="archive-submit" type="button" class="archive-btn">ОТПРАВИТЬ</button>' +
        '</div>' +
        '<div id="archive-error" class="archive-error"></div>' +
      '</div>'
    );
  }

  function tryUnlockArchive(code) {
    var c = (code || '').trim().toUpperCase();
    if (!c) return;
    for (var i = 0; i < ARCHIVE.length; i++) {
      var a = ARCHIVE[i];
      if (a.code && c === String(a.code).trim().toUpperCase()) {
        state.unlocked[a.id] = true;
        okSound();
        log('ARM', 'файл открыт: ' + a.fileName);
        render('archive');
        return;
      }
    }
    errSound();
    var err = $('archive-error');
    if (err) { err.textContent = '⚠ КОД НЕ НАЙДЕН В АРХИВЕ'; err.classList.add('is-on'); }
    log('ARM', 'неверный код архива');
    setTimeout(function () { var e = $('archive-error'); if (e) e.classList.remove('is-on'); }, 2500);
  }

  /* ============================================================================
   * ВЕНДЫ/СОБЫТИЯ
   * ========================================================================== */
  function bindContent() {
    // Клики по [data-route] обрабатываются глобальной делегацией в init().
    var caesarBtn = $('caesar-btn');
    var caesarInput = $('caesar-input');
    if (caesarBtn && caesarInput) {
      caesarBtn.addEventListener('click', function () {
        typeClick();
        var out = caesar(caesarInput.value, -3);
        var outEl = $('caesar-out');
        outEl.innerHTML = '<span class="decoder-result">' + esc(out) + '</span>' +
          (out === 'СИНХ-7' ? '<span class="decoder-ok">КОД НАЙДЕН · ПОПРОБУЙТЕ В АРХИВЕ</span>' : '');
        if (out === 'СИНХ-7') log('SYS', 'декодер: фрагмент акта-114 соответствует СИНХ-7');
      });
      caesarInput.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { caesarBtn.click(); }
      });
    }
    var send = $('bot-send');
    var botInput = $('bot-input');
    if (send && botInput) {
      send.addEventListener('click', function () { typeClick(); botAsk(botInput.value); botInput.value = ''; });
      botInput.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { send.click(); }
      });
      var msgs = $('bot-msgs');
      if (msgs && !msgs.children.length) {
        var greet = 'Ваш запрос зарегистрирован. Я — Оператор В-9. Я отвечаю. Остальное засекречено.';
        setTimeout(function () { botLog(greet, 'bot'); }, 250);
      }
      botInput.focus();
    }
    var archiveSubmit = $('archive-submit');
    var archiveInput = $('archive-code');
    if (archiveSubmit && archiveInput) {
      archiveSubmit.addEventListener('click', function () {
        typeClick();
        tryUnlockArchive(archiveInput.value);
        archiveInput.value = '';
      });
      archiveInput.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { archiveSubmit.click(); }
      });
    }
    var noise = $('diagram-noise');
    if (noise) paintNoise(noise);
  }

  function paintNoise(cv) {
    try {
      var w = cv.width = cv.clientWidth || 600;
      var h = cv.height = cv.clientHeight || 26;
      var ctx = cv.getContext('2d');
      var img = ctx.createImageData(w, h);
      for (var i = 0; i < img.data.length; i += 4) {
        var v = 80 + (Math.random() * 140 | 0);
        img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
        img.data[i + 3] = Math.random() > 0.18 ? 200 : 0;
      }
      ctx.putImageData(img, 0, 0);
    } catch (e) {}
  }

  /* ============================================================================
   * ИНИЦИАЛИЗАЦИЯ
   * ========================================================================== */
  function init() {
    buildNav();
    mainScreen.classList.add('hidden');
    mainScreen.setAttribute('aria-hidden', 'true');

    // глобальная делегация: вся навигация по data-route
    document.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('[data-route]') : null;
      if (!b) return;
      typeClick();
      var r = b.dataset.route;
      if (r === 'report') {
        state.reportId = b.dataset.id;
        render('report');
      } else if (r) {
        render(r);
      }
    });

    if (entrySubmit) entrySubmit.addEventListener('click', function () { typeClick(); tryLogin(); });
    if (entryInput) {
      entryInput.addEventListener('keydown', function (e) { if (e.key === 'Enter') tryLogin(); });
    }
    var snd = $('sound-toggle');
    if (snd) snd.addEventListener('click', function () {
      typeClick();
      state.sound = !state.sound;
      snd.textContent = state.sound ? 'ЗВУК: ВКЛ' : 'ЗВУК: ВЫКЛ';
    });
    var out = $('signout-btn');
    if (out) out.addEventListener('click', function () {
      typeClick();
      mainScreen.classList.add('hidden');
      mainScreen.setAttribute('aria-hidden', 'true');
      entryScreen.classList.remove('exit');
      entryScreen.style.display = '';
      state.authed = false;
      state.attempts = 0;
      entryInput.value = '';
      logLines.innerHTML = '';
      runEntryTyping();
    });

    // навигация по пресетированным кнопкам на входе (none) + dead handlers
    runEntryTyping();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
