/* Block Planer — weekly timetable PWA (vanilla JS, localStorage only) */
(function () {
  'use strict';

  /* ------------------------------------------------------------------ *
   *  constants
   * ------------------------------------------------------------------ */
  var LS_KEY = 'blockplaner.v1';
  var SEED_VERSION = 2;      // 1 = 첫 예시(아침 영양제·모유수유·첫째 하원·자유/외출), 2 = 주간 업무·루틴 시간표
  var LEGACY_SEED_TITLES = ['아침 영양제', '모유수유', '첫째 하원', '자유 / 외출'];
  var DAY_START = 7 * 60;    // 07:00
  var DAY_END = 23 * 60;     // 23:00
  var SLOT_COUNT = 32;       // 30-minute slots from 07:00 to 23:00
  var DAY_NAMES = ['월', '화', '수', '목', '금', '토', '일'];
  var FULL_DAY = ['월요일', '화요일', '수요일', '목요일', '금요일', '토요일', '일요일'];
  var COLORS = {
    peach:    { name: '피치',     bg: '#FFD8CD', ink: '#8E3524' },
    apricot:  { name: '살구',     bg: '#FFE2BC', ink: '#85500F' },
    butter:   { name: '버터',     bg: '#FFEEB0', ink: '#6B5700' },
    mint:     { name: '민트',     bg: '#C8EEDC', ink: '#12604A' },
    sky:      { name: '스카이',   bg: '#CEE3FA', ink: '#1A5288' },
    lavender: { name: '라벤더',   bg: '#DFD8F8', ink: '#46348E' },
    rose:     { name: '로즈',     bg: '#FAD2E4', ink: '#8C2B5D' },
    sage:     { name: '그레이지', bg: '#E7E2D9', ink: '#544C3D' }
  };
  var COLOR_KEYS = Object.keys(COLORS);

  var ICONS = {
    edit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>',
    trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>'
  };

  /* ------------------------------------------------------------------ *
   *  tiny helpers
   * ------------------------------------------------------------------ */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function pad2(n) { return String(n).padStart(2, '0'); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function clamp(n, lo, hi) { return Math.min(Math.max(n, lo), hi); }
  function uid() { return 'b' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

  /* dates — local time, no UTC traps */
  function isoOf(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function dateOf(iso) { var p = iso.split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); }
  function addDays(d, n) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); }
  function mondayOf(d) { return addDays(d, -((d.getDay() + 6) % 7)); }
  function dayIdxOf(d) { return (d.getDay() + 6) % 7; }
  function todayISO() { return isoOf(new Date()); }

  function fmtTime(min) { return pad2(Math.floor(min / 60)) + ':' + pad2(min % 60); }
  function parseTime(str) {
    var m = /^(\d{1,2}):(\d{2})/.exec(String(str || ''));
    if (!m) return null;
    return Number(m[1]) * 60 + Number(m[2]);
  }
  function snapMin(m) { return Math.round(m / 30) * 30; }
  function fmtDur(min) {
    var h = Math.floor(min / 60), m = min % 60;
    if (h && m) return h + '시간 ' + m + '분';
    if (h) return h + '시간';
    return m + '분';
  }

  /* ------------------------------------------------------------------ *
   *  state + persistence
   * ------------------------------------------------------------------ */
  var state = {
    blocks: [],
    weekStart: isoOf(mondayOf(new Date())),
    view: 'week',
    selDay: dayIdxOf(new Date())
  };

  function seedBlock(title, days, start, end, color, memo) {
    return { id: uid(), title: title, days: days, start: start, end: end, color: color, memo: memo || '', repeat: 'weekly', done: {} };
  }

  /* 주간 업무·루틴 시간표 13블록 — 서로 겹치지 않게 배치(수유 11:30–12:30, 월·수 16:30 하원, 일요일 오전은 비움) */
  function seedBlocks() {
    return [
      seedBlock('블로그 홈판', [0, 1, 2, 3, 4], 420, 450, 'butter', ''),                // 07:00–07:30 월–금
      seedBlock('집안일', [0, 1, 2, 3, 4], 570, 630, 'sage', ''),                        // 09:30–10:30 월–금
      seedBlock('공방 홍보·관리', [0], 630, 690, 'lavender', '주 1시간 · 스마트플레이스·홍보'), // 10:30–11:30 월
      seedBlock('화장실 청소', [2], 660, 690, 'mint', ''),                              // 11:00–11:30 수
      seedBlock('인스타 잔치모아', [0, 1, 2, 3, 4, 5, 6], 750, 780, 'peach', ''),        // 12:30–13:00 매일
      seedBlock('인스타 얌식이', [0, 2, 4], 780, 840, 'apricot', '주 3회 이상 업로드'),   // 13:00–14:00 월·수·금
      seedBlock('인스타 부산노트', [1, 3, 5], 780, 840, 'sky', '주 3회 이상 업로드'),     // 13:00–14:00 화·목·토
      seedBlock('블로그(체험단)', [0, 1, 2, 3, 4], 840, 900, 'rose', '체험단 위주 · 남는 시간 홈판'), // 14:00–15:00 월–금
      seedBlock('잔치모아 앱 관리', [0, 2, 4], 900, 930, 'mint', '30분 내 체크·관리'),    // 15:00–15:30 월·수·금
      seedBlock('체험단·외주 체크', [1, 3], 630, 660, 'sky', ''),                        // 10:30–11:00 화·목
      seedBlock('강의 준비', [1, 3], 1260, 1320, 'lavender', '주 2시간'),                 // 21:00–22:00 화·목
      seedBlock('살림칸 앱 점검', [5], 630, 660, 'mint', '주 1회 유저·에러 점검'),          // 10:30–11:00 토
      seedBlock('주간 정산·수익 체크', [6], 1260, 1290, 'butter', '원고료·쿠팡·외주 마감 확인') // 21:00–21:30 일
    ];
  }

  /* 예전 기본 예시만 들어 있는 상태인지 (사용자가 직접 추가·수정한 블록이 없으면 true) */
  function isLegacySeed(arr) {
    if (!Array.isArray(arr) || arr.length === 0 || arr.length > LEGACY_SEED_TITLES.length) return false;
    return arr.every(function (b) {
      return b && typeof b === 'object' && LEGACY_SEED_TITLES.indexOf(String(b.title || '').trim()) !== -1;
    });
  }

  function load() {
    var raw = null;
    try { raw = localStorage.getItem(LS_KEY); } catch (e) {}
    if (raw == null) { state.blocks = seedBlocks(); save(); return; }
    var data = null;
    try { data = JSON.parse(raw); } catch (e) { data = null; }
    if (!data || !Array.isArray(data.blocks)) { state.blocks = seedBlocks(); save(); return; }
    var seedVersion = Number(data.seedVersion) || 1;
    if (seedVersion < SEED_VERSION && isLegacySeed(data.blocks)) {
      /* 예전 기본 예시만 있던 브라우저는 새 업무 시간표로 자동 업그레이드 */
      state.blocks = seedBlocks(); save(); return;
    }
    state.blocks = data.blocks.map(normalizeBlock).filter(Boolean);
    /* 직접 만진 시간표는 보존하고, 시드 버전만 올려 다시 덮어쓰지 않게 한다(복원은 설정 → 예시로 되돌리기) */
    if (seedVersion < SEED_VERSION) save();
  }

  function save() {
    try { localStorage.setItem(LS_KEY, JSON.stringify({ v: 1, seedVersion: SEED_VERSION, blocks: state.blocks })); } catch (e) {}
  }

  function normalizeBlock(b) {
    if (!b || typeof b !== 'object') return null;
    var title = String(b.title || '').trim().slice(0, 40);
    if (!title) return null;
    var color = COLORS[b.color] ? b.color : 'peach';
    var repeat = b.repeat === 'once' ? 'once' : 'weekly';
    var days = Array.isArray(b.days) ? b.days.map(Number).filter(function (d) { return Number.isInteger(d) && d >= 0 && d <= 6; }) : [];
    days = Array.from(new Set(days)).sort(function (x, y) { return x - y; });
    var start = Number(b.start), end = Number(b.end);
    if (!isFinite(start)) start = 540;
    if (!isFinite(end)) end = start + 60;
    start = clamp(snapMin(start), DAY_START, DAY_END - 30);
    end = clamp(snapMin(end), start + 30, DAY_END);
    var date;
    if (repeat === 'once') {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(b.date || ''))) return null;
      date = b.date;
      if (!days.length) days = [dayIdxOf(dateOf(date))];
    } else if (!days.length) return null;
    var done = {};
    if (b.done && typeof b.done === 'object') {
      Object.keys(b.done).forEach(function (k) { if (/^\d{4}-\d{2}-\d{2}$/.test(k) && b.done[k]) done[k] = true; });
    }
    var out = { id: typeof b.id === 'string' && b.id ? b.id : uid(), title: title, days: days, start: start, end: end, color: color, memo: String(b.memo || '').slice(0, 120), repeat: repeat, done: done, createdAt: Number(b.createdAt) || Date.now() };
    if (date) out.date = date;
    return out;
  }

  function getBlock(id) {
    for (var i = 0; i < state.blocks.length; i++) if (state.blocks[i].id === id) return state.blocks[i];
    return null;
  }

  function weekDates() {
    var monday = dateOf(state.weekStart);
    var out = [];
    for (var i = 0; i < 7; i++) out.push(addDays(monday, i));
    return out;
  }

  function isCurrentWeek() { return state.weekStart === isoOf(mondayOf(new Date())); }

  function occForDate(dateStr, dayIdx) {
    return state.blocks.filter(function (b) {
      if (b.repeat === 'once') return b.date === dateStr;
      return b.days.indexOf(dayIdx) !== -1;
    });
  }

  function colorForNew() {
    var counts = {};
    COLOR_KEYS.forEach(function (k) { counts[k] = 0; });
    state.blocks.forEach(function (b) { if (counts[b.color] != null) counts[b.color]++; });
    var best = 'peach', min = Infinity;
    COLOR_KEYS.forEach(function (k) {
      if (k === 'sage') return;
      if (counts[k] < min) { min = counts[k]; best = k; }
    });
    return best;
  }

  /* ------------------------------------------------------------------ *
   *  overlap layout
   * ------------------------------------------------------------------ */
  function layout(occ) {
    var items = occ.map(function (b) { return { b: b, start: b.start, end: b.end }; });
    items.sort(function (a, c) { return a.start - c.start || c.end - a.end; });
    var res = [], i = 0;
    while (i < items.length) {
      var j = i, maxEnd = items[i].end;
      while (j + 1 < items.length && items[j + 1].start < maxEnd) {
        j++;
        maxEnd = Math.max(maxEnd, items[j].end);
      }
      var cluster = items.slice(i, j + 1);
      var colEnds = [];
      cluster.forEach(function (it) {
        var c = -1;
        for (var k = 0; k < colEnds.length; k++) { if (colEnds[k] <= it.start) { c = k; break; } }
        if (c === -1) { colEnds.push(it.end); c = colEnds.length - 1; } else { colEnds[c] = it.end; }
        it.col = c;
      });
      var n = colEnds.length;
      cluster.forEach(function (it) { res.push({ b: it.b, col: it.col, n: n }); });
      i = j + 1;
    }
    return res;
  }

  /* ------------------------------------------------------------------ *
   *  HTML builders
   * ------------------------------------------------------------------ */
  function gutterHTML(NOW, showChip) {
    var s = '';
    var nowMin = NOW.getHours() * 60 + NOW.getMinutes();
    var chipOn = !!showChip && nowMin >= DAY_START && nowMin <= DAY_END;
    for (var h = 7; h <= 23; h++) {
      /* 현재 시각 칩이 시간 라벨을 덮지 않도록, 칩 근처(±16분)의 시간 라벨은 숨긴다 */
      if (chipOn && Math.abs(h * 60 - nowMin) < 16) continue;
      var y = (h - 7) * 60;
      var t = 'top: calc(' + y + ' * var(--pm));';
      if (h === 7) t += 'transform: translateY(1px);';
      else if (h === 23) t += 'transform: translateY(-100%);';
      else t += 'transform: translateY(-50%);';
      s += '<span class="hl" style="' + t + '">' + pad2(h) + ':00</span>';
    }
    if (chipOn) {
      s += '<span class="now-chip" style="top: calc(' + (nowMin - DAY_START) + ' * var(--pm))">' + fmtTime(nowMin) + '</span>';
    }
    return '<div class="gutter">' + s + '</div>';
  }

  function blockHTMLIt(b, dateStr, dayIdx, big, col, n) {
    var c = COLORS[b.color] || COLORS.peach;
    var done = !!(b.done && b.done[dateStr]);
    var dur = Math.max(30, b.end - b.start);
    var short = dur <= 30;
    var style = 'top: calc(' + (b.start - DAY_START) + ' * var(--pm)); height: calc(' + dur + ' * var(--pm) - ' + (big ? 4 : 2) + 'px); background:' + c.bg + '; color:' + c.ink + ';';
    if (n > 1) {
      style += ' left: calc(' + (col * 100 / n).toFixed(3) + '% + 1px); width: calc(' + (100 / n).toFixed(3) + '% - 2px); right: auto;';
    }
    var cls = 'block' + (big ? ' big' : '') + (short ? ' short' : '') + (done ? ' done' : '');
    var label = esc(b.title) + ' ' + fmtTime(b.start) + '부터 ' + fmtTime(b.end) + (done ? ' 완료됨' : '') + ' · 탭해서 완료·수정';
    if (big) {
      return '<button type="button" class="' + cls + '" data-id="' + b.id + '" data-date="' + dateStr + '" data-day="' + dayIdx + '" style="' + style + '" aria-label="' + label + '">' +
        '<span class="b-time">' + fmtTime(b.start) + ' – ' + fmtTime(b.end) + '</span>' +
        '<span class="b-title">' + esc(b.title) + '</span>' +
        (b.memo ? '<span class="b-memo">' + esc(b.memo) + '</span>' : '') +
        (done ? '<span class="b-check">✓</span>' : '') +
        '</button>';
    }
    return '<button type="button" class="' + cls + '" data-id="' + b.id + '" data-date="' + dateStr + '" data-day="' + dayIdx + '" style="' + style + '" aria-label="' + label + '">' +
      '<span class="b-title">' + esc(b.title) + '</span>' + (done ? '<span class="b-check">✓</span>' : '') +
      '</button>';
  }

  function colHTML(dayIdx, dateStr, big, NOW, curWeek, withTint) {
    var todayStr = isoOf(NOW);
    var isToday = dateStr === todayStr;
    var occ = layout(occForDate(dateStr, dayIdx));
    var slots = '';
    for (var k = 0; k < SLOT_COUNT; k++) {
      var cls = 'slot' + (k === 0 ? ' first' : '') + (k % 2 === 0 ? ' hour' : ' half');
      slots += '<button type="button" class="' + cls + '" data-day="' + dayIdx + '" data-slot="' + k + '" aria-label="' + DAY_NAMES[dayIdx] + '요일 ' + fmtTime(DAY_START + k * 30) + ' 빈 칸 · 할 일 추가"></button>';
    }
    var blocks = '';
    for (var i = 0; i < occ.length; i++) {
      var it = occ[i];
      blocks += blockHTMLIt(it.b, dateStr, dayIdx, big, it.col, it.n);
    }
    var nowMin = NOW.getHours() * 60 + NOW.getMinutes();
    var inRange = nowMin >= DAY_START && nowMin <= DAY_END;
    var showLine = inRange && (big ? isToday : curWeek);
    var nowline = showLine ? '<div class="nowline' + (isToday ? ' today' : '') + '" style="top: calc(' + (nowMin - DAY_START) + ' * var(--pm))"></div>' : '';
    return '<div class="col' + (isToday && withTint ? ' today-col' : '') + '" data-day="' + dayIdx + '">' + slots + blocks + nowline + '</div>';
  }

  function dayHeadHTML(d, i, curIso) {
    var isToday = isoOf(d) === curIso;
    var cls = 'dh' + (isToday ? ' today' : '') + (i === 5 ? ' sat' : '') + (i === 6 ? ' sun' : '');
    return '<button type="button" class="' + cls + '" data-dayidx="' + i + '" aria-label="' + (d.getMonth() + 1) + '월 ' + d.getDate() + '일 ' + FULL_DAY[i] + ' 크게 보기">' +
      '<span class="dh-name">' + DAY_NAMES[i] + '</span><span class="dh-date">' + d.getDate() + '</span></button>';
  }

  function dayChipHTML(d, i, curIso) {
    var isToday = isoOf(d) === curIso;
    var on = i === state.selDay;
    var cls = 'day-chip' + (isToday ? ' is-today' : '') + (on ? ' on' : '') + (i === 5 ? ' sat' : '') + (i === 6 ? ' sun' : '');
    return '<button type="button" class="' + cls + '" data-vday="' + i + '" aria-pressed="' + (on ? 'true' : 'false') + '" aria-label="' + (d.getMonth() + 1) + '월 ' + d.getDate() + '일 ' + FULL_DAY[i] + '">' +
      '<span class="dc-n">' + DAY_NAMES[i] + '</span><span class="dc-d">' + d.getDate() + '</span></button>';
  }

  /* ------------------------------------------------------------------ *
   *  render
   * ------------------------------------------------------------------ */
  function render() {
    var NOW = new Date();
    var dates = weekDates();
    var curIso = isoOf(NOW);
    var curWeek = isCurrentWeek();

    $('#weekRange').textContent = (dates[0].getMonth() + 1) + '월 ' + dates[0].getDate() + '일 – ' + (dates[6].getMonth() + 1) + '월 ' + dates[6].getDate() + '일';
    var tw = $('#btnThisWeek');
    tw.textContent = curWeek ? '이번 주' : '이번 주로';
    tw.classList.toggle('is-current', curWeek);

    $all('.seg-btn').forEach(function (b) {
      var on = b.getAttribute('data-view') === state.view;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    $('.seg').setAttribute('data-view', state.view);

    $('#weekView').classList.toggle('hidden', state.view !== 'week');
    $('#todayView').classList.toggle('hidden', state.view !== 'today');

    $('#tipWeek').classList.toggle('hidden', state.blocks.length !== 0);

    /* week head */
    $('#weekHead').innerHTML = '<div class="gh-spacer"></div>' + dates.map(function (d, i) { return dayHeadHTML(d, i, curIso); }).join('');

    /* week grid */
    var g = gutterHTML(NOW, curWeek);
    for (var i = 0; i < 7; i++) g += colHTML(i, isoOf(dates[i]), false, NOW, curWeek, true);
    $('#weekGrid').innerHTML = g;

    /* today (big) view */
    $('#dayStrip').innerHTML = dates.map(function (d, i) { return dayChipHTML(d, i, curIso); }).join('');
    renderTodaySummary(dates);
    var selIso = isoOf(dates[state.selDay]);
    $('#todayGrid').innerHTML = gutterHTML(NOW, selIso === curIso) + colHTML(state.selDay, selIso, true, NOW, curWeek, false);

    requestAnimationFrame(function () { scrollToInitial(state.view); });
  }

  function renderTodaySummary(dates) {
    var d = dates[state.selDay];
    var iso = isoOf(d);
    var occ = occForDate(iso, state.selDay);
    var doneN = occ.filter(function (b) { return b.done && b.done[iso]; }).length;
    var pct = occ.length ? Math.round(doneN / occ.length * 100) : 0;
    $('#todaySummary').innerHTML =
      '<div class="ts-row"><span class="ts-date">' + (d.getMonth() + 1) + '월 ' + d.getDate() + '일 ' + FULL_DAY[state.selDay] + '</span>' +
      '<span class="ts-count">' + (occ.length ? doneN + ' / ' + occ.length + ' 완료' : '할 일 없음') + '</span></div>' +
      '<div class="ts-bar"><div class="ts-fill" style="width:' + pct + '%"></div></div>';
  }

  function scrollToInitial(view) {
    var box = view === 'week' ? $('#weekScroll') : $('#todayScroll');
    if (!box || box.getAttribute('data-inited')) return;
    box.setAttribute('data-inited', '1');
    var grid = box.querySelector('.grid');
    var hourH = grid ? parseFloat(getComputedStyle(grid).getPropertyValue('--hour-h')) : NaN;
    if (!hourH) hourH = view === 'week' ? 54 : 72;
    var now = new Date();
    var curWeek = isCurrentWeek();
    var anchor = curWeek ? clamp(now.getHours() * 60 + now.getMinutes(), DAY_START, DAY_END) : 8 * 60;
    var y = (anchor - DAY_START) * hourH / 60;
    box.scrollTop = Math.max(0, y - 110);
  }

  /* ------------------------------------------------------------------ *
   *  sheet plumbing
   * ------------------------------------------------------------------ */
  var sheetRoot = $('#sheetRoot');
  var sheetEl = $('#sheet');
  var sheetCtx = null;
  var pendingConfirm = null;
  var formState = null;
  var toastTimer = null;

  function openSheet(html, ctx) {
    sheetCtx = ctx || {};
    sheetEl.innerHTML = html;
    sheetEl.scrollTop = 0;
    sheetRoot.classList.add('open');
    sheetRoot.setAttribute('aria-hidden', 'false');
  }
  function closeSheet() {
    sheetRoot.classList.remove('open');
    sheetRoot.setAttribute('aria-hidden', 'true');
    sheetCtx = null;
    pendingConfirm = null;
    formState = null;
    setTimeout(function () {
      if (!sheetRoot.classList.contains('open')) sheetEl.innerHTML = '';
    }, 320);
  }
  function toast(msg) {
    var t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 1900);
  }

  /* ------------------------------------------------------------------ *
   *  detail sheet
   * ------------------------------------------------------------------ */
  function detailHTML(ctx) {
    var b = getBlock(ctx.id);
    if (!b) return '';
    var c = COLORS[b.color] || COLORS.peach;
    var done = !!(b.done && b.done[ctx.date]);
    var d = dateOf(ctx.date);
    var dateLabel = (d.getMonth() + 1) + '월 ' + d.getDate() + '일 ' + DAY_NAMES[ctx.day] + '요일';
    var repeatTxt = b.repeat === 'once'
      ? '이번 주만 (일회성)'
      : (b.days.length === 7 ? '매주 반복 · 매일' : '매주 반복 · ' + b.days.map(function (i) { return DAY_NAMES[i]; }).join('·') + '요일');
    return '<div class="sheet-handle"></div>' +
      '<button type="button" class="x-btn d-x" data-act="close" aria-label="닫기">✕</button>' +
      '<div class="d-top"><span class="d-dot" style="background:' + c.bg + ';box-shadow:inset 0 0 0 2px ' + c.ink + '33"></span>' +
      '<span class="d-when">' + dateLabel + ' · ' + fmtTime(b.start) + ' – ' + fmtTime(b.end) + '</span></div>' +
      '<h2 class="d-title' + (done ? ' done' : '') + '">' + esc(b.title) + '</h2>' +
      '<p class="d-meta">' + repeatTxt + '</p>' +
      (b.memo ? '<div class="d-memo">' + esc(b.memo) + '</div>' : '') +
      '<div class="d-actions">' +
      '<button type="button" class="d-act d-done' + (done ? ' on' : '') + '" data-act="toggle-done" aria-pressed="' + (done ? 'true' : 'false') + '">' +
      '<span class="d-check">✓</span><span>' + (done ? '완료 취소' : '완료') + '</span></button>' +
      '<button type="button" class="d-act" data-act="edit">' + ICONS.edit + '수정</button>' +
      '<button type="button" class="d-act danger" data-act="ask-delete">' + ICONS.trash + '삭제</button>' +
      '</div>';
  }

  function openDetail(id, dateStr, dayIdx) {
    if (!getBlock(id)) return;
    var ctx = { mode: 'detail', id: id, date: dateStr, day: dayIdx };
    openSheet(detailHTML(ctx), ctx);
  }

  function toggleDone() {
    if (!sheetCtx || !sheetCtx.id) return;
    var b = getBlock(sheetCtx.id);
    if (!b) return;
    b.done = b.done || {};
    var was = !!b.done[sheetCtx.date];
    if (was) delete b.done[sheetCtx.date]; else b.done[sheetCtx.date] = true;
    save();
    render();
    sheetEl.innerHTML = detailHTML(sheetCtx);
    sheetEl.scrollTop = 0;
    toast(was ? '완료를 풀었어요' : '완료했어요');
  }

  function openConfirm(opts) {
    pendingConfirm = opts.onYes || null;
    openSheet('<div class="sheet-handle"></div>' +
      '<h2 class="c-title">' + esc(opts.title) + '</h2>' +
      '<p class="c-desc">' + esc(opts.desc || '') + '</p>' +
      '<div class="c-actions">' +
      '<button type="button" class="btn ' + (opts.yesCls || 'ink') + '" data-act="confirm-yes">' + esc(opts.yesLabel || '확인') + '</button>' +
      '<button type="button" class="btn plain" data-act="confirm-no">취소</button>' +
      '</div>', { mode: 'confirm' });
  }

  function showDeleteConfirm() {
    if (!sheetCtx || !sheetCtx.id) return;
    var b = getBlock(sheetCtx.id);
    if (!b) return;
    var ctx = sheetCtx;
    var multi = b.repeat === 'weekly' && b.days.length > 1;
    if (multi) {
      openSheet('<div class="sheet-handle"></div>' +
        '<h2 class="c-title">이 할 일을 삭제할까요?</h2>' +
        '<p class="c-desc">‘' + esc(b.title) + '’은 매주 ' + b.days.map(function (i) { return DAY_NAMES[i]; }).join('·') + '요일에 반복돼요.</p>' +
        '<div class="c-actions">' +
        '<button type="button" class="btn ghost" data-act="delete-day">' + DAY_NAMES[ctx.day] + '요일에서만 빼기</button>' +
        '<button type="button" class="btn danger" data-act="delete-all">전체 삭제</button>' +
        '<button type="button" class="btn plain" data-act="close">취소</button>' +
        '</div>', { mode: 'delete', id: ctx.id, date: ctx.date, day: ctx.day });
    } else {
      var c2 = { mode: 'delete', id: ctx.id, date: ctx.date, day: ctx.day };
      openSheet('<div class="sheet-handle"></div>' +
        '<h2 class="c-title">‘' + esc(b.title) + '’을 삭제할까요?</h2>' +
        '<p class="c-desc">삭제하면 되돌릴 수 없어요.</p>' +
        '<div class="c-actions">' +
        '<button type="button" class="btn danger" data-act="delete-all">삭제</button>' +
        '<button type="button" class="btn plain" data-act="close">취소</button>' +
        '</div>', c2);
    }
  }

  function deleteBlock(id) {
    state.blocks = state.blocks.filter(function (b) { return b.id !== id; });
    save(); render(); closeSheet();
    toast('삭제했어요');
  }

  function deleteDayOnly() {
    if (!sheetCtx || !sheetCtx.id) return;
    var b = getBlock(sheetCtx.id);
    if (!b) return;
    var day = sheetCtx.day;
    b.days = b.days.filter(function (d) { return d !== day; });
    if (!b.days.length) state.blocks = state.blocks.filter(function (x) { return x.id !== b.id; });
    save(); render(); closeSheet();
    toast(DAY_NAMES[day] + '요일에서 뺐어요');
  }

  /* ------------------------------------------------------------------ *
   *  add / edit form
   * ------------------------------------------------------------------ */
  function openForm(opts) {
    opts = opts || {};
    var editing = !!opts.block;
    var b = opts.block || null;
    var days, start, end, color, repeat, memo, title;
    var now = new Date();
    if (editing) {
      title = b.title; memo = b.memo || ''; color = b.color; repeat = b.repeat;
      days = repeat === 'once' ? [dayIdxOf(dateOf(b.date))] : b.days.slice();
      start = b.start; end = b.end;
    } else {
      title = ''; memo = ''; repeat = 'weekly';
      var curWeek = isCurrentWeek();
      var dIdx = opts.day != null ? opts.day : (state.view === 'today' ? state.selDay : (curWeek ? dayIdxOf(now) : 0));
      days = [dIdx];
      if (opts.slot != null) {
        start = DAY_START + opts.slot * 30;
      } else if (state.view === 'today' || (opts.day != null && curWeek && opts.day === dayIdxOf(now))) {
        var m = now.getHours() * 60 + now.getMinutes();
        start = Math.ceil((m + 1) / 30) * 30;
        if (start < DAY_START) start = DAY_START;
        if (start > DAY_END - 60) start = DAY_END - 60;
      } else {
        start = 9 * 60;
      }
      end = Math.min(start + 60, DAY_END);
      if (end <= start) { start = DAY_END - 60; end = DAY_END; }
      color = colorForNew();
    }

    formState = {
      id: editing ? b.id : null,
      days: new Set(days),
      start: start, end: end,
      color: color, repeat: repeat
    };

    var isOnce = repeat === 'once';
    var html = '<div class="sheet-handle"></div>' +
      '<div class="f-head"><h2>' + (editing ? '할 일 수정' : '할 일 추가') + '</h2>' +
      '<button type="button" class="x-btn" data-act="close" aria-label="닫기">✕</button></div>' +
      '<form id="blockForm" novalidate autocomplete="off">' +
        '<label class="f-field"><span class="f-label">할 일</span>' +
        '<input id="fTitle" class="f-input" type="text" value="' + esc(title) + '" placeholder="예: 블로그 원고" maxlength="40" autocomplete="off" enterkeyhint="done">' +
        '<span class="f-err" id="fErr"></span></label>' +
        '<div class="f-field"><span class="f-label">요일 <i id="fDayNote">' + (isOnce ? '하나만 골라요' : '여러 개 고를 수 있어요') + '</i></span>' +
        '<div class="f-days">' + [0, 1, 2, 3, 4, 5, 6].map(function (i) {
          var on = formState.days.has(i);
          return '<button type="button" class="f-day' + (on ? ' on' : '') + (i === 5 ? ' sat' : '') + (i === 6 ? ' sun' : '') + '" data-act="fday" data-d="' + i + '" aria-pressed="' + (on ? 'true' : 'false') + '">' + DAY_NAMES[i] + '</button>';
        }).join('') + '</div>' +
        '<span class="f-hint' + (isOnce ? '' : ' hidden') + '" id="fDateHint"></span></div>' +
        '<div class="f-field"><span class="f-label">시간</span>' +
        '<div class="f-time">' +
        '<input id="fStart" class="f-input f-time-in" type="time" value="' + fmtTime(start) + '" step="1800" aria-label="시작 시간">' +
        '<span class="f-tilde">–</span>' +
        '<input id="fEnd" class="f-input f-time-in" type="time" value="' + fmtTime(end) + '" step="1800" aria-label="종료 시간">' +
        '<span class="f-dur" id="fDur">' + fmtDur(end - start) + '</span>' +
        '</div></div>' +
        '<div class="f-field"><span class="f-label">색</span>' +
        '<div class="f-colors">' + COLOR_KEYS.map(function (k) {
          var on = formState.color === k;
          return '<button type="button" class="f-color' + (on ? ' on' : '') + '" data-act="fcolor" data-c="' + k + '" style="--bg:' + COLORS[k].bg + ';--ink:' + COLORS[k].ink + '" aria-label="' + COLORS[k].name + '" aria-pressed="' + (on ? 'true' : 'false') + '"></button>';
        }).join('') + '</div></div>' +
        '<div class="f-field"><span class="f-label">반복</span>' +
        '<div class="f-repeat">' +
        '<button type="button" class="f-rep' + (!isOnce ? ' on' : '') + '" data-act="frepeat" data-r="weekly">매주 반복</button>' +
        '<button type="button" class="f-rep' + (isOnce ? ' on' : '') + '" data-act="frepeat" data-r="once">이번 주만</button>' +
        '</div></div>' +
        '<label class="f-field"><span class="f-label">메모 <i>선택</i></span>' +
        '<textarea id="fMemo" class="f-input f-memo" rows="1" maxlength="120" placeholder="짧게 적어 두기">' + esc(memo) + '</textarea></label>' +
        '<div class="f-actions">' +
        '<button type="button" class="btn ghost" data-act="close">취소</button>' +
        '<button type="submit" class="btn primary">' + (editing ? '수정 완료' : '추가하기') + '</button>' +
        '</div>' +
      '</form>';

    openSheet(html, { mode: 'form' });
    syncForm();
    if (!editing) {
      try { $('#fTitle').focus({ preventScroll: true }); } catch (e) {}
    }
  }

  function syncForm() {
    if (!formState) return;
    var fs = formState;
    var isOnce = fs.repeat === 'once';
    $all('.f-day', sheetEl).forEach(function (el) {
      var on = fs.days.has(Number(el.getAttribute('data-d')));
      el.classList.toggle('on', on);
      el.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    var note = $('#fDayNote'); if (note) note.textContent = isOnce ? '하나만 골라요' : '여러 개 고를 수 있어요';
    var hint = $('#fDateHint');
    if (hint) {
      hint.classList.toggle('hidden', !isOnce);
      if (isOnce) {
        var d = Array.from(fs.days)[0];
        if (d != null) {
          var dt = addDays(dateOf(state.weekStart), d);
          hint.textContent = (dt.getMonth() + 1) + '월 ' + dt.getDate() + '일 (' + DAY_NAMES[d] + ')에만 보여요';
        } else {
          hint.textContent = '요일을 하나 골라 주세요';
        }
      }
    }
    $all('.f-color', sheetEl).forEach(function (el) {
      var on = el.getAttribute('data-c') === fs.color;
      el.classList.toggle('on', on);
      el.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    $all('.f-rep', sheetEl).forEach(function (el) {
      el.classList.toggle('on', el.getAttribute('data-r') === fs.repeat);
    });
    var dur = $('#fDur'); if (dur) dur.textContent = fmtDur(fs.end - fs.start);
  }

  function showFormError(msg) {
    var el = $('#fErr');
    if (!el) return;
    el.textContent = msg;
    el.classList.toggle('show', !!msg);
  }

  function onFormDay(d) {
    if (!formState) return;
    if (formState.repeat === 'once') formState.days = new Set([d]);
    else if (formState.days.has(d)) formState.days.delete(d);
    else formState.days.add(d);
    syncForm();
  }

  function onFormRepeat(r) {
    if (!formState) return;
    formState.repeat = r === 'once' ? 'once' : 'weekly';
    if (formState.repeat === 'once' && formState.days.size > 1) {
      var first = Array.from(formState.days).sort(function (a, b) { return a - b; })[0];
      formState.days = new Set([first]);
    }
    syncForm();
  }

  function onTimeChange() {
    if (!formState) return;
    var sEl = $('#fStart'), eEl = $('#fEnd');
    var s = parseTime(sEl.value); if (s == null) s = formState.start;
    var e = parseTime(eEl.value); if (e == null) e = formState.end;
    s = clamp(snapMin(s), DAY_START, DAY_END - 30);
    e = snapMin(e);
    if (e <= s) e = s + 60;
    e = clamp(e, s + 30, DAY_END);
    formState.start = s; formState.end = e;
    sEl.value = fmtTime(s); eEl.value = fmtTime(e);
    syncForm();
  }

  function submitForm() {
    if (!formState) return;
    var titleEl = $('#fTitle');
    var title = (titleEl.value || '').trim();
    if (!title) { showFormError('할 일 이름을 적어 주세요'); titleEl.focus(); return; }
    if (!formState.days.size) { showFormError('요일을 하나 이상 골라 주세요'); return; }
    showFormError('');

    var s = parseTime($('#fStart').value); if (s == null) s = formState.start;
    var e = parseTime($('#fEnd').value); if (e == null) e = formState.end;
    s = clamp(snapMin(s), DAY_START, DAY_END - 30);
    e = clamp(snapMin(e), s + 30, DAY_END);
    if (e <= s) e = Math.min(s + 60, DAY_END);

    var days = Array.from(formState.days).sort(function (a, b) { return a - b; });
    var repeat = formState.repeat;
    var date = null;
    if (repeat === 'once') date = isoOf(addDays(dateOf(state.weekStart), days[0]));
    var memo = ($('#fMemo').value || '').trim().slice(0, 120);

    if (formState.id) {
      var b = getBlock(formState.id);
      if (b) {
        b.title = title; b.days = days; b.start = s; b.end = e;
        b.color = formState.color; b.memo = memo; b.repeat = repeat;
        if (repeat === 'once') b.date = date; else delete b.date;
      }
    } else {
      var nb = { id: uid(), title: title, days: days, start: s, end: e, color: formState.color, memo: memo, repeat: repeat, done: {}, createdAt: Date.now() };
      if (date) nb.date = date;
      state.blocks.push(nb);
    }
    var wasEdit = !!formState.id;
    save(); render(); closeSheet();
    toast(wasEdit ? '수정했어요' : '추가했어요');
  }

  /* ------------------------------------------------------------------ *
   *  settings / export / import
   * ------------------------------------------------------------------ */
  function openSettings() {
    var n = state.blocks.length;
    openSheet('<div class="sheet-handle"></div>' +
      '<div class="f-head"><h2>설정</h2><button type="button" class="x-btn" data-act="close" aria-label="닫기">✕</button></div>' +
      '<div class="s-card"><div class="s-tip"><span class="s-emoji" aria-hidden="true">📲</span><div><b>홈 화면에 추가</b>' +
      '<p>사파리 아래 <u>공유</u> 버튼 → ‘홈 화면에 추가’를 누르면 주소창 없이 앱처럼 열려요.</p></div></div></div>' +
      '<div class="s-title">데이터 · 지금 ' + n + '개</div>' +
      '<div class="s-card">' +
      '<button type="button" class="s-row" data-act="export"><span>JSON 내보내기</span><em>백업 파일로 저장</em><span class="chev">›</span></button>' +
      '<button type="button" class="s-row" data-act="import"><span>JSON 불러오기</span><em>백업 파일에서 복원</em><span class="chev">›</span></button>' +
      '</div>' +
      '<div class="s-card">' +
      '<button type="button" class="s-row" data-act="ask-clear"><span>기본 예시 비우기</span><em>모든 할 일 삭제</em><span class="chev">›</span></button>' +
      '<button type="button" class="s-row" data-act="ask-reset"><span>예시로 되돌리기</span><em>기본 업무 시간표로 초기화</em><span class="chev">›</span></button>' +
      '</div>' +
      '<p class="s-foot">블록 플래너 v1.1 · 이 기기에 자동 저장돼요</p>', { mode: 'settings' });
  }

  function doExport() {
    var payload = { app: 'block-planer', version: 1, exportedAt: new Date().toISOString(), blocks: state.blocks };
    var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'block-planer-' + todayISO() + '.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
    toast('백업 파일을 내려받았어요');
  }

  function onImportFile(e) {
    var input = e.target;
    var file = input.files && input.files[0];
    input.value = '';
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      var blocks = null;
      try {
        var data = JSON.parse(String(reader.result || ''));
        var arr = Array.isArray(data) ? data : (data && data.blocks);
        if (Array.isArray(arr)) blocks = arr.map(normalizeBlock).filter(Boolean);
      } catch (err) { blocks = null; }
      if (!blocks) { toast('시간표 백업 파일이 아니에요'); return; }
      openConfirm({
        title: '할 일 ' + blocks.length + '개를 불러올까요?',
        desc: '지금 시간표는 불러온 내용으로 바뀌어요.',
        yesLabel: '불러오기',
        yesCls: 'ink',
        onYes: function () {
          state.blocks = blocks;
          save(); render(); closeSheet();
          toast('불러왔어요');
        }
      });
    };
    reader.readAsText(file);
  }

  /* ------------------------------------------------------------------ *
   *  view actions
   * ------------------------------------------------------------------ */
  function setView(v) {
    if (v !== 'week' && v !== 'today') return;
    if (state.view === v) return;
    state.view = v;
    render();
  }
  function shiftWeek(n) {
    state.weekStart = isoOf(addDays(dateOf(state.weekStart), 7 * n));
    render();
  }
  function gotoThisWeek() {
    var cur = isoOf(mondayOf(new Date()));
    if (state.weekStart === cur) { toast('지금 이번 주예요'); return; }
    state.weekStart = cur;
    render();
  }

  /* ------------------------------------------------------------------ *
   *  events
   * ------------------------------------------------------------------ */
  function handleAct(act, el) {
    switch (act) {
      case 'close': closeSheet(); break;
      case 'toggle-done': toggleDone(); break;
      case 'edit':
        if (sheetCtx && sheetCtx.id) {
          var b = getBlock(sheetCtx.id);
          if (b) openForm({ block: b });
        }
        break;
      case 'ask-delete': showDeleteConfirm(); break;
      case 'delete-all': if (sheetCtx && sheetCtx.id) deleteBlock(sheetCtx.id); break;
      case 'delete-day': deleteDayOnly(); break;
      case 'confirm-yes': {
        var fn = pendingConfirm; pendingConfirm = null;
        if (typeof fn === 'function') fn();
        break;
      }
      case 'confirm-no': closeSheet(); break;
      case 'fday': onFormDay(Number(el.getAttribute('data-d'))); break;
      case 'fcolor': if (formState) { formState.color = el.getAttribute('data-c'); syncForm(); } break;
      case 'frepeat': onFormRepeat(el.getAttribute('data-r')); break;
      case 'export': doExport(); break;
      case 'import': $('#fileImport').click(); break;
      case 'ask-clear':
        if (!state.blocks.length) { toast('이미 비어 있어요'); break; }
        openConfirm({
          title: '할 일을 모두 비울까요?',
          desc: '시간표의 모든 블록과 완료 기록이 지워져요.',
          yesLabel: '모두 비우기', yesCls: 'danger',
          onYes: function () { state.blocks = []; save(); render(); closeSheet(); toast('모두 비웠어요'); }
        });
        break;
      case 'ask-reset':
        openConfirm({
          title: '예시로 되돌릴까요?',
          desc: '지금 시간표와 완료 기록이 사라지고, 기본 업무 시간표 13개로 시작해요.',
          yesLabel: '예시로 되돌리기', yesCls: 'ink',
          onYes: function () { state.blocks = seedBlocks(); save(); render(); closeSheet(); toast('예시로 되돌렸어요'); }
        });
        break;
      default: break;
    }
  }

  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest) return;

    var actEl = t.closest('[data-act]');
    if (actEl) { handleAct(actEl.getAttribute('data-act'), actEl); return; }

    var blockEl = t.closest('.block');
    if (blockEl) {
      openDetail(blockEl.getAttribute('data-id'), blockEl.getAttribute('data-date'), Number(blockEl.getAttribute('data-day')));
      return;
    }
    var slotEl = t.closest('.slot');
    if (slotEl) {
      openForm({ day: Number(slotEl.getAttribute('data-day')), slot: Number(slotEl.getAttribute('data-slot')) });
      return;
    }
    var vday = t.closest('[data-vday]');
    if (vday) { state.selDay = Number(vday.getAttribute('data-vday')); render(); return; }
    var dh = t.closest('.dh');
    if (dh) { state.selDay = Number(dh.getAttribute('data-dayidx')); state.view = 'today'; render(); return; }
    var seg = t.closest('.seg-btn');
    if (seg) { setView(seg.getAttribute('data-view')); return; }

    if (t.closest('#btnAdd')) { openForm({}); return; }
    if (t.closest('#btnSettings')) { openSettings(); return; }
    if (t.closest('#btnPrevWeek')) { shiftWeek(-1); return; }
    if (t.closest('#btnNextWeek')) { shiftWeek(1); return; }
    if (t.closest('#btnThisWeek') || t.closest('#weekRange')) { gotoThisWeek(); return; }
  });

  document.addEventListener('submit', function (e) {
    if (e.target && e.target.id === 'blockForm') {
      e.preventDefault();
      submitForm();
    }
  });

  document.addEventListener('input', function (e) {
    if (e.target && e.target.id === 'fTitle') showFormError('');
  });

  document.addEventListener('change', function (e) {
    if (!e.target) return;
    if (e.target.id === 'fStart' || e.target.id === 'fEnd') onTimeChange();
    if (e.target.id === 'fileImport') onImportFile(e);
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && sheetRoot.classList.contains('open')) closeSheet();
  });

  /* auto refresh: now-line + date rollover */
  var _lastToday = todayISO();
  function checkDayRollover() {
    var t = todayISO();
    if (t === _lastToday) return;
    var oldMonday = isoOf(mondayOf(dateOf(_lastToday)));
    if (state.weekStart === oldMonday) state.weekStart = isoOf(mondayOf(new Date()));
    if (state.selDay === dayIdxOf(dateOf(_lastToday))) state.selDay = dayIdxOf(new Date());
    _lastToday = t;
  }
  setInterval(function () {
    if (document.hidden) return;
    checkDayRollover();
    render();
  }, 30000);
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) { checkDayRollover(); render(); }
  });

  /* service worker (relative to this folder) */
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js').catch(function () {});
    });
  }
  window.addEventListener('pageshow', function () { checkDayRollover(); });

  /* boot */
  load();
  render();
})();
