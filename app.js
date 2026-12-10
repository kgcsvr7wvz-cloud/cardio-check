/* 하나둘셋뛰어 — 매일 유산소 출석체크 PWA
   기록은 전부 이 기기의 localStorage 에만 저장됩니다. 서버로 보내는 코드는 없습니다. */
(function () {
  'use strict';

  const APP_VERSION = '1.0.0';
  const STATE_KEY = 'hana-dul-set-ttwieo.state.v1';
  const CHALLENGE = Object.freeze({ start: '2026-12-10', end: '2027-02-28' });

  const TYPES = [
    { id: 'run', label: '러닝', emoji: '🏃' },
    { id: 'walk', label: '걷기', emoji: '🚶' },
    { id: 'cycle', label: '사이클', emoji: '🚴' },
    { id: 'swim', label: '수영', emoji: '🏊' },
    { id: 'indoor', label: '실내유산소', emoji: '🏋️' },
    { id: 'etc', label: '기타', emoji: '✨' }
  ];
  const TYPE_MAP = new Map(TYPES.map((t) => [t.id, t]));
  const WEEK_KO = ['일', '월', '화', '수', '목', '금', '토'];
  const CHECK_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.6 12.7l4.7 4.7L19.4 6.5" fill="none" stroke="currentColor" stroke-width="3.1" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const DAY_MS = 86400000;
  const RING_C = 326.73; // 2πr, r=52

  /* ---------------------------------------------------------------- 날짜 유틸 */
  const pad = (n) => String(n).padStart(2, '0');

  function parseKey(key) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key || '');
    if (!m) return null;
    const t = Date.UTC(+m[1], +m[2] - 1, +m[3]);
    const d = new Date(t);
    if (d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) return null;
    return t;
  }
  function keyOf(ms) {
    const d = new Date(ms);
    return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
  }
  function addDays(key, n) { return keyOf(parseKey(key) + n * DAY_MS); }
  function diffDays(a, b) { return Math.round((parseKey(b) - parseKey(a)) / DAY_MS); }
  function weekdayOf(key) { return new Date(parseKey(key)).getUTCDay(); }
  function eachDay(a, b) {
    const out = [];
    const endT = parseKey(b);
    for (let t = parseKey(a); t <= endT; t += DAY_MS) out.push(keyOf(t));
    return out;
  }
  function seoulToday() {
    try {
      return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit'
      }).format(new Date());
    } catch (e) {
      const d = new Date(Date.now() + 9 * 3600000);
      return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
    }
  }
  function resolveToday() {
    // ?today=YYYY-MM-DD 는 확인·검증용 고정 날짜입니다.
    let raw = null;
    try { raw = new URLSearchParams(location.search).get('today'); } catch (e) { raw = null; }
    if (raw && parseKey(raw)) return raw;
    return seoulToday();
  }
  let today = resolveToday();

  const shortDate = (key) => (+key.slice(5, 7)) + '.' + (+key.slice(8, 10));
  function labelKorean(key) {
    return (+key.slice(5, 7)) + '월 ' + (+key.slice(8, 10)) + '일 ' + WEEK_KO[weekdayOf(key)] + '요일';
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => (
      { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
    ));
  }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

  /* ---------------------------------------------------------------- 상태 */
  function blankState() {
    return { version: 1, challenge: { start: CHALLENGE.start, end: CHALLENGE.end }, records: {}, travel: [] };
  }

  function normalize(raw) {
    const s = blankState();
    if (!raw || typeof raw !== 'object') return s;
    if (raw.challenge && parseKey(raw.challenge.start) && parseKey(raw.challenge.end)
      && diffDays(raw.challenge.start, raw.challenge.end) >= 0) {
      s.challenge = { start: raw.challenge.start, end: raw.challenge.end };
    }
    if (raw.records && typeof raw.records === 'object') {
      Object.keys(raw.records).forEach((k) => {
        const v = raw.records[k];
        if (!parseKey(k) || !v || typeof v !== 'object') return;
        s.records[k] = {
          type: TYPE_MAP.has(v.type) ? v.type : '',
          minutes: Number.isFinite(+v.minutes) && +v.minutes > 0 ? Math.round(+v.minutes) : null,
          memo: typeof v.memo === 'string' ? v.memo.slice(0, 60) : '',
          at: typeof v.at === 'string' ? v.at : ''
        };
      });
    }
    if (Array.isArray(raw.travel)) {
      const ids = new Set();
      raw.travel.forEach((g) => {
        if (!g || !parseKey(g.start) || !parseKey(g.end)) return;
        let a = g.start, b = g.end;
        if (diffDays(a, b) < 0) { const t = a; a = b; b = t; }
        let id = typeof g.id === 'string' && g.id ? g.id : uid();
        while (ids.has(id)) id = uid();
        ids.add(id);
        s.travel.push({ id: id, start: a, end: b, memo: typeof g.memo === 'string' ? g.memo.slice(0, 30) : '', createdAt: typeof g.createdAt === 'string' ? g.createdAt : '' });
      });
    }
    s.travel.sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
    return s;
  }

  let state = loadState();

  function loadState() {
    try {
      const raw = localStorage.getItem(STATE_KEY);
      if (!raw) return blankState();
      return normalize(JSON.parse(raw));
    } catch (e) {
      return blankState();
    }
  }

  function save() {
    try {
      localStorage.setItem(STATE_KEY, JSON.stringify(state));
      return true;
    } catch (e) {
      toast('저장 공간이 부족해 기록을 저장하지 못했어요');
      return false;
    }
  }

  /* ---------------------------------------------------------------- 계산 */
  function challengeDays() {
    if (diffDays(state.challenge.start, state.challenge.end) < 0) return [];
    return eachDay(state.challenge.start, state.challenge.end);
  }

  function travelSet() {
    const set = new Set();
    state.travel.forEach((g) => { eachDay(g.start, g.end).forEach((d) => set.add(d)); });
    return set;
  }

  function travelGroupsFor(day) {
    return state.travel.filter((g) => day >= g.start && day <= g.end);
  }

  function computeStats() {
    const days = challengeDays();
    const tset = travelSet();
    const recs = state.records;
    const effective = days.filter((d) => !tset.has(d));
    const done = effective.filter((d) => recs[d]);
    const elapsed = effective.filter((d) => d <= today);
    const elapsedDone = elapsed.filter((d) => recs[d]);
    const remaining = effective.filter((d) => d > today).length;
    const missed = elapsed.filter((d) => !recs[d] && d < today);
    const travelDays = days.filter((d) => tset.has(d)).length;

    // 최장 연속 — 여행일은 건너뛴 채 이어진 기록만 센다
    let longest = 0, run = 0;
    effective.forEach((d) => {
      if (recs[d]) { run += 1; if (run > longest) longest = run; } else { run = 0; }
    });

    // 현재 연속 — 오늘(아직 안 한 날)은 끊긴 것으로 치지 않는다
    let current = 0;
    const past = effective.filter((d) => d <= today);
    for (let i = past.length - 1; i >= 0; i -= 1) {
      const d = past[i];
      if (recs[d]) current += 1;
      else if (d === today) continue;
      else break;
    }

    const targetDays = effective.length;
    const overallPct = targetDays ? (done.length / targetDays) * 100 : 0;
    const elapsedPct = elapsed.length ? (elapsedDone.length / elapsed.length) * 100 : 0;
    const dayNo = today < state.challenge.start ? 0
      : (today > state.challenge.end ? days.length : days.indexOf(today) + 1);

    return {
      days: days, effective: effective, targetDays: targetDays, travelDays: travelDays,
      doneCount: done.length, elapsedTargets: elapsed.length, elapsedDone: elapsedDone.length,
      remaining: remaining, missed: missed, overallPct: overallPct, elapsedPct: elapsedPct,
      current: current, longest: longest, todayDone: !!recs[today], todayTravel: tset.has(today),
      dayNo: dayNo
    };
  }

  /* ---------------------------------------------------------------- 조작 */
  function setDone(day, type) {
    const prev = state.records[day];
    state.records[day] = {
      type: type != null ? type : (prev ? prev.type : ''),
      minutes: prev ? prev.minutes : null,
      memo: prev ? prev.memo : '',
      at: new Date().toISOString()
    };
    if (state.records[day].type && !TYPE_MAP.has(state.records[day].type)) state.records[day].type = '';
    save();
  }

  function clearDone(day) {
    delete state.records[day];
    save();
  }

  function removeTravelDay(day) {
    const idx = state.travel.findIndex((g) => day >= g.start && day <= g.end);
    if (idx < 0) return false;
    const g = state.travel[idx];
    if (g.start === g.end) {
      state.travel.splice(idx, 1);
    } else if (g.start === day) {
      g.start = addDays(day, 1);
    } else if (g.end === day) {
      g.end = addDays(day, -1);
    } else {
      const tail = { id: uid(), start: addDays(day, 1), end: g.end, memo: g.memo, createdAt: g.createdAt };
      g.end = addDays(day, -1);
      state.travel.splice(idx + 1, 0, tail);
    }
    return true;
  }

  /* ---------------------------------------------------------------- 화면 */
  let view = 'today';
  let calMonth = null;
  let justStamped = false;
  let sheetState = null;
  let travelDraft = null;
  let dayMemoDraft = '';
  let toastTimer = null;

  const viewEl = document.getElementById('view');
  const sheetLayer = document.getElementById('sheet-layer');
  const topDate = document.getElementById('top-date');

  function toast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 2400);
  }

  function render() {
    topDate.textContent = shortDate(today) + ' ' + WEEK_KO[weekdayOf(today)];
    if (view === 'today') viewEl.innerHTML = viewToday();
    else if (view === 'calendar') viewEl.innerHTML = viewCalendar();
    else viewEl.innerHTML = viewSettings();
    document.querySelectorAll('.tab').forEach((t) => {
      const on = t.dataset.tab === view;
      t.classList.toggle('on', on);
      if (on) t.setAttribute('aria-current', 'page'); else t.removeAttribute('aria-current');
    });
    justStamped = false;
  }

  function goView(next) {
    if (view !== next) {
      view = next;
      if (next === 'calendar') calMonth = clampMonth(today.slice(0, 7));
      window.scrollTo(0, 0);
    }
    render();
  }

  /* ---------- 오늘 ---------- */
  function viewToday() {
    const st = computeStats();
    const inRange = today >= state.challenge.start && today <= state.challenge.end;
    const eyebrow = inRange
      ? labelKorean(today) + ' · ' + st.dayNo + '일차 / ' + st.days.length + '일'
      : labelKorean(today) + ' · 챌린지 기간 밖';

    let head = '<section class="hero">'
      + '<div class="hero-eyebrow num">' + esc(eyebrow) + '</div>'
      + '<h1 class="hero-title">' + (st.todayTravel ? '오늘은 여행일이에요' : (inRange ? '오늘도 한 번, 유산소' : '챌린지 기간이 아니에요')) + '</h1>'
      + '<p class="hero-sub">' + (inRange
        ? (st.todayTravel ? '여행일은 목표에서 빠지니 마음 편히 다녀오세요' : '도장 한 번이면 오늘 몫은 끝나요')
        : esc(state.challenge.start.replace(/-/g, '.')) + ' ~ ' + esc(state.challenge.end.replace(/-/g, '.'))) + '</p>'
      + '</section>';

    if (!inRange) {
      return head + progressCard(st) + statsGrid(st);
    }

    return head
      + stampCard(st)
      + progressCard(st)
      + statsGrid(st)
      + weekSection()
      + '<div class="sec-head"><h2>여행일</h2><span>' + (state.travel.length ? state.travel.length + '건' : '아직 없음') + '</span></div>'
      + travelCard(st);
  }

  function stampCard(st) {
    const rec = state.records[today];
    const done = !!rec;

    if (st.todayTravel) {
      return '<div class="card stamp-card is-travel">'
        + '<div class="travel-face"><span class="plane">✈️</span><b>오늘은 여행일</b>'
        + '<p>목표 일수에서 빠지고, 연속 기록도 끊기지 않아요</p></div>'
        + '<button class="btn ghost" data-act="remove-travel" data-date="' + today + '">여행일 해제</button>'
        + '</div>';
    }

    const info = rec && rec.type ? TYPE_MAP.get(rec.type) : null;
    const detail = [
      info ? info.emoji + ' ' + info.label : '',
      rec && rec.minutes ? rec.minutes + '분' : '',
      rec && rec.memo ? rec.memo : ''
    ].filter(Boolean).join(' · ');

    const status = done
      ? '오늘 출석 완료' + (st.current > 0 ? ' · <b>' + st.current + '일 연속</b>' : '')
      : '아직이에요 · 버튼 한 번이면 끝';

    const chips = TYPES.map((t) => {
      const on = rec && rec.type === t.id;
      return '<button class="chip' + (on ? ' on' : '') + '" data-act="type" data-type="' + t.id
        + '" aria-pressed="' + (on ? 'true' : 'false') + '">' + t.emoji + ' ' + t.label + '</button>';
    }).join('');

    return '<div class="card stamp-card' + (done ? ' is-done' : '') + (justStamped ? ' pop' : '') + '">'
      + '<div class="stamp-wrap">'
      + '<button class="stamp' + (done ? ' is-done' : '') + '" data-act="stamp" aria-label="'
      + (done ? '오늘 출석 완료' : '오늘 출석 도장 찍기') + '">'
      + '<span class="stamp-face"><span class="stamp-main">' + (done ? CHECK_SVG : '출석') + '</span>'
      + '<span class="stamp-sub">' + (done ? shortDate(today) : '도장 찍기') + '</span></span>'
      + '</button></div>'
      + '<p class="stamp-status">' + status + '</p>'
      + (done && detail ? '<p class="stamp-hint">' + esc(detail) + '</p>' : '')
      + '<div class="type-row">' + chips + '</div>'
      + (done
        ? '<div class="fields">'
          + '<label class="field small"><span>시간(분)</span>'
          + '<input class="num" type="number" inputmode="numeric" min="0" max="600" step="5" data-act="minutes" value="'
          + (rec.minutes ? rec.minutes : '') + '" placeholder="30"></label>'
          + '<label class="field grow"><span>메모</span>'
          + '<input type="text" maxlength="60" data-act="memo" value="' + esc(rec.memo) + '" placeholder="예: 한강 5km"></label>'
          + '</div>'
          + '<div class="card-actions"><button class="link danger" data-act="undo-today">출석 취소</button></div>'
        : '<p class="stamp-hint">종류를 고르면 그 종류로 바로 출석돼요 · 시간·메모는 나중에</p>'
        + '<div class="card-actions"><button class="link" data-act="day" data-date="' + today + '">오늘 여행이면 ✈️ 여행일로 표시</button></div>')
      + '</div>';
  }

  function progressCard(st) {
    const pct = clamp(st.overallPct, 0, 100);
    const offset = RING_C * (1 - pct / 100);
    return '<div class="card progress-card">'
      + '<div class="ring">'
      + '<svg viewBox="0 0 120 120" aria-hidden="true">'
      + '<defs><linearGradient id="ringGrad" x1="0" y1="0" x2="1" y2="1">'
      + '<stop offset="0" stop-color="#4A5BD6"/><stop offset="1" stop-color="#0E9E7C"/>'
      + '</linearGradient></defs>'
      + '<circle class="ring-bg" cx="60" cy="60" r="52"/>'
      + '<circle class="ring-fg" cx="60" cy="60" r="52" style="stroke-dasharray:' + RING_C
      + ';stroke-dashoffset:' + offset.toFixed(1) + (pct < 2 ? ';opacity:0' : '') + '"/>'
      + '</svg>'
      + '<div class="ring-label"><b class="num">' + Math.round(st.overallPct) + '<i>%</i></b><span>전체 달성</span></div>'
      + '</div>'
      + '<div class="progress-lines">'
      + '<div class="pline"><span>경과 달성률</span><b class="num">' + Math.round(st.elapsedPct) + '%</b></div>'
      + '<div class="bar"><i style="width:' + pct.toFixed(1) + '%"></i></div>'
      + '<div class="pline"><span>목표 ' + st.targetDays + '일 · 출석 ' + st.doneCount + '일</span><em>남은 ' + st.remaining + '일</em></div>'
      + '</div></div>';
  }

  function statsGrid(st) {
    return '<div class="stat-grid">'
      + '<div class="stat' + (st.current > 0 ? ' hot' : '') + '"><b class="num">' + st.current + '<small>일</small></b><span>연속</span></div>'
      + '<div class="stat"><b class="num">' + st.longest + '<small>일</small></b><span>최장 연속</span></div>'
      + '<div class="stat"><b class="num">' + st.doneCount + '<small>일</small></b><span>총 출석</span></div>'
      + '<div class="stat"><b class="num">' + st.travelDays + '<small>일</small></b><span>여행일</span></div>'
      + '</div>';
  }

  function weekSection() {
    const strip = weekStrip();
    if (!strip) return '';
    return '<div class="sec-head"><h2>최근 7일</h2><span>눌러서 고칠 수 있어요</span></div>' + strip;
  }

  function weekStrip() {
    const tset = travelSet();
    let end = today;
    if (end > state.challenge.end) end = state.challenge.end;
    let start = addDays(end, -6);
    if (start < state.challenge.start) start = state.challenge.start;
    const days = eachDay(start, end);
    if (days.length < 3) return ''; // 시작 직후에는 빈 칸만 남으니 숨긴다
    return '<div class="week">' + days.map((d) => {
      const done = !!state.records[d];
      const travel = tset.has(d);
      const missed = !done && !travel && d < today;
      const cls = ['wd'];
      if (travel) cls.push('travel');
      else if (done) cls.push('done');
      if (missed) cls.push('missed');
      if (d === today) cls.push('today');
      const mark = travel ? '✈️' : (done ? '<span style="color:var(--mint-dk)">✓</span>' : (missed ? '<span style="color:var(--coral)">•</span>' : ''));
      return '<button class="' + cls.join(' ') + '" data-act="day" data-date="' + d + '">'
        + '<span class="w">' + WEEK_KO[weekdayOf(d)] + '</span>'
        + '<span class="d num">' + (+d.slice(8, 10)) + '</span>'
        + '<span class="m">' + mark + '</span></button>';
    }).join('') + '</div>';
  }

  function travelCard(st) {
    const n = state.travel.length;
    const memo = state.travel.slice(0, 2).map((g) => g.memo || (shortDate(g.start) + '~' + shortDate(g.end))).join(' · ');
    return '<button class="card travel-card" data-act="open-travel">'
      + '<span class="tc-ico">✈️</span>'
      + '<span class="tc-body"><b>여행일 관리' + (n ? ' · ' + st.travelDays + '일' : '') + '</b>'
      + '<span>' + (n ? esc(memo) + (n > 2 ? ' 외' : '') : '여행 가는 날은 목표에서 빼고 연속 기록은 이어져요') + '</span></span>'
      + '<span class="tc-arrow">›</span></button>';
  }

  /* ---------- 캘린더 ---------- */
  function monthsList() {
    const out = [];
    let y = +state.challenge.start.slice(0, 4);
    let m = +state.challenge.start.slice(5, 7);
    const ey = +state.challenge.end.slice(0, 4);
    const em = +state.challenge.end.slice(5, 7);
    while (y < ey || (y === ey && m <= em)) {
      out.push(y + '-' + pad(m));
      m += 1;
      if (m > 12) { m = 1; y += 1; }
    }
    return out.length ? out : [today.slice(0, 7)];
  }

  function clampMonth(mk) {
    const ms = monthsList();
    if (ms.indexOf(mk) >= 0) return mk;
    return mk < ms[0] ? ms[0] : ms[ms.length - 1];
  }

  function viewCalendar() {
    const months = monthsList();
    const mk = calMonth || clampMonth(today.slice(0, 7));
    calMonth = mk;
    const idx = months.indexOf(mk);

    const [y, m] = mk.split('-').map(Number);
    const dim = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const lead = weekdayOf(mk + '-01');
    const tset = travelSet();

    let cells = '';
    for (let i = 0; i < lead; i += 1) cells += '<span class="cal-cell blank"></span>';

    let mDone = 0, mTravel = 0, mTarget = 0;
    for (let d = 1; d <= dim; d += 1) {
      const key = mk + '-' + pad(d);
      const inRange = key >= state.challenge.start && key <= state.challenge.end;
      const done = !!state.records[key];
      const travel = tset.has(key);
      const isToday = key === today;
      const missed = inRange && !done && !travel && key < today;

      if (inRange) {
        mTarget += 1;
        if (travel) mTravel += 1;
        else if (done) mDone += 1;
      }

      const cls = ['cal-cell'];
      if (!inRange) cls.push('out');
      if (travel) cls.push('travel');
      else if (done) cls.push('done');
      if (missed) cls.push('missed');
      if (isToday) cls.push('today');

      const mark = travel ? '<span class="m">✈️</span>'
        : (done ? '<span class="m" style="color:var(--mint-dk)">✓</span>'
          : (missed ? '<span class="m"><i class="dot"></i></span>' : '<span class="m"></span>'));
      const label = d + '일 ' + (travel ? '여행일' : done ? '출석 완료' : missed ? '미완료' : isToday ? '오늘' : inRange ? '예정' : '기간 밖');

      if (inRange) {
        cells += '<button class="' + cls.join(' ') + '" data-act="day" data-date="' + key + '" aria-label="' + label + '">'
          + '<span class="n">' + d + '</span>' + mark + '</button>';
      } else {
        cells += '<span class="' + cls.join(' ') + '" aria-label="' + label + '">'
          + '<span class="n">' + d + '</span><span class="m"></span></span>';
      }
    }

    const targetOfMonth = mTarget - mTravel;
    const rate = targetOfMonth ? Math.round((mDone / targetOfMonth) * 100) : 0;

    return '<section class="hero" style="padding:6px 4px 12px">'
      + '<div class="hero-eyebrow num">' + esc(mk.slice(0, 4)) + '.' + esc(mk.slice(5, 7)) + '</div>'
      + '<h1 class="hero-title">한 달을 한눈에</h1>'
      + '<p class="hero-sub">날짜를 누르면 출석·여행일을 바꿀 수 있어요</p></section>'
      + '<div class="card cal-card">'
      + '<div class="cal-head">'
      + '<button class="nav-btn" data-act="prev-month" aria-label="이전 달"' + (idx <= 0 ? ' disabled' : '') + '>‹</button>'
      + '<div class="cal-title"><b class="num">' + y + '년 ' + m + '월</b><span class="num">이 달 출석 ' + mDone + ' / ' + targetOfMonth + '일</span></div>'
      + '<button class="nav-btn" data-act="next-month" aria-label="다음 달"' + (idx >= months.length - 1 ? ' disabled' : '') + '>›</button>'
      + '</div>'
      + '<div class="cal-week">' + WEEK_KO.map((w) => '<span>' + w + '</span>').join('') + '</div>'
      + '<div class="cal-grid">' + cells + '</div>'
      + '<div class="legend"><span><i class="lg-done"></i>출석</span><span><i class="lg-travel"></i>여행</span>'
      + '<span><i class="lg-missed"></i>미완료</span><span><i class="lg-today"></i>오늘</span></div>'
      + '<div class="month-sum">'
      + '<div><b class="num">' + mDone + '</b><span>출석</span></div>'
      + '<div><b class="num">' + targetOfMonth + '</b><span>목표</span></div>'
      + '<div><b class="num">' + rate + '%</b><span>달성률</span></div>'
      + '<div><b class="num">' + mTravel + '</b><span>여행일</span></div>'
      + '</div></div>'
      + '<div class="sec-head"><h2>연속 기록</h2><span>여행일은 건너뛰어요</span></div>'
      + statsGrid(computeStats())
      + '<div class="sec-head"><h2>여행일</h2><span>' + (state.travel.length ? state.travel.length + '건' : '아직 없음') + '</span></div>'
      + travelCard(computeStats());
  }

  /* ---------- 설정 ---------- */
  function viewSettings() {
    const st = computeStats();
    return '<section class="hero" style="padding:6px 4px 12px">'
      + '<div class="hero-eyebrow">기록과 설정</div>'
      + '<h1 class="hero-title">설정</h1>'
      + '<p class="hero-sub">기록은 이 기기에만 저장돼요</p></section>'
      + '<div class="card">'
      + '<div class="set-row"><div class="kv"><span class="k">챌린지 기간</span></div>'
      + '<div class="v num">' + esc(state.challenge.start.replace(/-/g, '.')) + ' ~ ' + esc(state.challenge.end.replace(/-/g, '.')) + '</div></div>'
      + '<div class="set-row"><span class="k">전체 일수</span><span class="v num">' + st.days.length + '일</span></div>'
      + '<div class="set-row"><span class="k">여행일 (목표 제외)</span><span class="v num">' + st.travelDays + '일</span></div>'
      + '<div class="set-row"><span class="k">목표 일수</span><span class="v num">' + st.targetDays + '일</span></div>'
      + '<div class="set-row"><span class="k">지금까지 출석</span><span class="v num">' + st.doneCount + '일</span></div>'
      + '</div>'
      + '<div class="sec-head"><h2>백업과 복원</h2><span>JSON 파일</span></div>'
      + '<div class="card">'
      + '<button class="btn ghost block" data-act="export">JSON으로 내보내기</button>'
      + '<label class="btn line block" style="display:block;text-align:center;margin-top:8px;cursor:pointer">'
      + 'JSON 가져오기<input id="import-file" type="file" accept="application/json,.json" hidden></label>'
      + '<p class="note">내보낸 파일은 아이폰 파일 앱에 저장돼요. 기기를 바꾸거나 앱을 지우기 전에 백업해 두세요.</p>'
      + '<div class="divider"></div>'
      + '<button class="btn danger block" data-act="reset">모든 기록 초기화</button>'
      + '</div>'
      + '<div class="sec-head"><h2>홈 화면에 추가</h2><span>아이폰 Safari</span></div>'
      + '<div class="card">'
      + '<p class="note" style="margin-top:0">Safari에서 이 페이지를 연 뒤 <b>공유</b> 버튼 → <b>홈 화면에 추가</b>를 누르면 앱처럼 열려요. '
      + '기록은 홈 화면 앱에서도 그대로 이어집니다.</p>'
      + '</div>'
      + '<p class="note" style="text-align:center;margin-top:18px">하나둘셋뛰어 v' + APP_VERSION + ' · 기록은 이 기기 브라우저에만 저장됩니다</p>';
  }

  /* ---------------------------------------------------------------- 시트 */
  function openSheet(html, opts) {
    const animate = !opts || opts.animate !== false;
    sheetLayer.innerHTML = '<div class="sheet-backdrop" data-act="close-sheet"></div>'
      + '<div class="sheet' + (animate ? '' : ' no-anim') + '" role="dialog" aria-modal="true">' + html + '</div>';
    sheetLayer.hidden = false;
    document.body.style.overflow = 'hidden';
  }

  function closeSheet() {
    sheetLayer.hidden = true;
    sheetLayer.innerHTML = '';
    document.body.style.overflow = '';
    sheetState = null;
  }

  function refreshSheet() {
    if (!sheetState) return;
    const prev = sheetLayer.querySelector('.sheet');
    const top = prev ? prev.scrollTop : 0;
    if (sheetState.kind === 'day') openDaySheet(sheetState.day, { animate: false });
    else if (sheetState.kind === 'travel') renderTravelSheet({ animate: false });
    const next = sheetLayer.querySelector('.sheet');
    if (next) next.scrollTop = top;
  }

  function commit() {
    render();
    refreshSheet();
  }

  function openDaySheet(day, opts) {
    sheetState = { kind: 'day', day: day };
    const rec = state.records[day];
    const tset = travelSet();
    const travel = tset.has(day);
    const inRange = day >= state.challenge.start && day <= state.challenge.end;
    const future = day > today;
    const missed = inRange && !rec && !travel && day < today;

    const badges = [];
    if (travel) badges.push('<span class="badge travel">✈️ 여행일</span>');
    if (rec && !travel) badges.push('<span class="badge done">✓ 출석</span>');
    if (missed) badges.push('<span class="badge missed">미완료</span>');
    if (!inRange) badges.push('<span class="badge">기간 밖</span>');

    const sub = !inRange ? '챌린지 기간 밖'
      : day === today ? '오늘'
        : future ? '예정' : '지난 날';

    let body = '';
    if (!inRange) {
      body = '<p class="sheet-note">챌린지 기간(' + esc(shortDate(state.challenge.start)) + ' ~ '
        + esc(shortDate(state.challenge.end)) + ') 밖의 날이에요. 이 날은 기록할 수 없어요.</p>';
    } else if (travel) {
      const groups = travelGroupsFor(day).filter((g) => g.memo);
      body = '<p class="sheet-note">✈️ 여행일로 등록된 날이에요. 목표 일수에서 빠지고, 연속 기록도 끊기지 않아요.'
        + (groups.length ? '<br>메모: ' + esc(groups[0].memo) : '') + '</p>'
        + (rec ? '<p class="note" style="margin:0 0 12px">이 날 출석 기록은 여행일을 해제하면 다시 살아나요.</p>' : '')
        + '<div class="day-actions"><button class="btn ghost block" data-act="remove-travel" data-date="' + day + '">여행일 해제</button></div>';
    } else {
      if (future) {
        body = '<p class="sheet-note">아직 오지 않은 날이에요. 출석은 그날 할 수 있고, 여행일은 미리 등록할 수 있어요.</p>';
      } else {
        body = '<div class="day-actions">'
          + '<button class="btn ' + (rec ? 'line' : 'mint') + ' block" data-act="toggle-att" data-date="' + day + '">'
          + (rec ? '출석 취소' : '출석 도장 찍기') + '</button></div>';
      }
      if (rec) {
        const info = rec.type ? TYPE_MAP.get(rec.type) : null;
        body += '<div class="type-row" style="justify-content:flex-start;margin-top:14px">'
          + TYPES.map((t) => '<button class="chip' + (rec.type === t.id ? ' on' : '') + '" data-act="type" data-type="' + t.id
            + '" data-date="' + day + '">' + t.emoji + ' ' + t.label + '</button>').join('')
          + '</div>'
          + '<div class="fields">'
          + '<label class="field small"><span>시간(분)</span><input class="num" type="number" inputmode="numeric" min="0" max="600" step="5" data-act="minutes" data-date="' + day
          + '" value="' + (rec.minutes || '') + '" placeholder="30"></label>'
          + '<label class="field grow"><span>메모</span><input type="text" maxlength="60" data-act="memo" data-date="' + day
          + '" value="' + esc(rec.memo) + '" placeholder="예: 한강 5km"></label>'
          + '</div>'
          + (info ? '' : '');
      }
      body += '<div class="divider"></div>'
        + '<h3 class="sub">여행일로 표시</h3>'
        + '<div class="fields" style="margin-top:8px">'
        + '<label class="field grow"><span>메모 (선택)</span><input type="text" maxlength="30" data-act="day-travel-memo" value="'
        + esc(dayMemoDraft) + '" placeholder="예: 제주 여행"></label></div>'
        + '<button class="btn line block" style="margin-top:10px" data-act="mark-travel" data-date="' + day + '">이 날을 여행일로</button>';
    }

    openSheet('<div class="sheet-grab"></div>'
      + '<div class="sheet-head"><div><h2>' + labelKorean(day) + '</h2>'
      + '<p>' + sub + '</p></div>'
      + '<button class="close" data-act="close-sheet" aria-label="닫기">✕</button></div>'
      + (badges.length ? '<div class="day-status">' + badges.join('') + '</div>' : '')
      + body, opts);
  }

  function renderTravelSheet(opts) {
    sheetState = { kind: 'travel' };
    const d = travelDraft || { start: clampDay(today), end: clampDay(today), memo: '' };
    travelDraft = d;
    const st = computeStats();
    const list = state.travel.length
      ? '<ul class="travel-list">' + state.travel.map((g) => {
        const n = diffDays(g.start, g.end) + 1;
        const range = g.start === g.end
          ? (+g.start.slice(5, 7)) + '월 ' + (+g.start.slice(8, 10)) + '일 (' + WEEK_KO[weekdayOf(g.start)] + ')'
          : shortDate(g.start) + ' ~ ' + shortDate(g.end);
        return '<li class="travel-item"><span class="ti-ico">✈️</span>'
          + '<span class="ti-body"><b>' + esc(range) + '</b>'
          + '<span>' + (g.memo ? esc(g.memo) + ' · ' : '') + n + '일</span></span>'
          + '<button class="ti-del" data-act="del-travel" data-id="' + esc(g.id) + '">삭제</button></li>';
      }).join('') + '</ul>'
      : '<div class="empty-list">등록된 여행일이 없어요</div>';

    openSheet('<div class="sheet-grab"></div>'
      + '<div class="sheet-head"><div><h2>여행일 설정</h2><p>여행 가는 날은 목표에서 빼고, 연속 기록은 이어져요</p></div>'
      + '<button class="close" data-act="close-sheet" aria-label="닫기">✕</button></div>'
      + '<p class="sheet-note">✈️ 여행일로 등록한 날은 달성률의 목표 일수(분모)에서 빠지고, 연속 달성 일수도 끊기지 않아요. '
      + '하루만 가도, 기간으로 잡아도 돼요.</p>'
      + '<div class="range-row">'
      + '<label class="field"><span>시작일</span><input type="date" data-act="tv-start" min="' + state.challenge.start
      + '" max="' + state.challenge.end + '" value="' + d.start + '"></label>'
      + '<span class="tilde">~</span>'
      + '<label class="field"><span>종료일</span><input type="date" data-act="tv-end" min="' + state.challenge.start
      + '" max="' + state.challenge.end + '" value="' + d.end + '"></label>'
      + '</div>'
      + '<label class="field" style="margin-top:10px"><span>메모 (선택)</span><input type="text" maxlength="30" data-act="tv-memo" value="'
      + esc(d.memo) + '" placeholder="예: 제주 여행"></label>'
      + '<div id="tv-error" class="error" hidden></div>'
      + '<button class="btn primary block" style="margin-top:12px" data-act="add-travel">여행일 등록</button>'
      + '<h3 class="sub">등록된 여행일 <span style="color:var(--muted);font-weight:700">' + st.travelDays + '일</span></h3>'
      + list, opts);
  }

  function clampDay(day) {
    if (day < state.challenge.start) return state.challenge.start;
    if (day > state.challenge.end) return state.challenge.end;
    return day;
  }

  function openTravelSheet() {
    travelDraft = { start: clampDay(today), end: clampDay(today), memo: '' };
    renderTravelSheet({ animate: true });
  }

  /* ---------------------------------------------------------------- 백업 */
  function exportJSON() {
    const payload = {
      app: 'hana-dul-set-ttwieo',
      version: 1,
      exportedAt: new Date().toISOString(),
      challenge: state.challenge,
      records: state.records,
      travel: state.travel
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'hana-dul-set-ttwieo-backup-' + today + '.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast('백업 파일을 내려받았어요');
  }

  function importText(text) {
    let data;
    try { data = JSON.parse(text); } catch (e) { toast('JSON 파일을 읽을 수 없어요'); return; }
    if (!data || typeof data !== 'object' || (data.app && data.app !== 'hana-dul-set-ttwieo')) {
      toast('하나둘셋뛰어 백업 파일이 아니에요');
      return;
    }
    const next = normalize(data);
    if (!Object.keys(next.records).length && !next.travel.length && !data.challenge) {
      toast('백업 파일에 기록이 없어요');
      return;
    }
    if (!confirm('지금 기록을 백업 파일로 덮어쓸까요? 지금 기록은 사라져요.')) return;
    state = next;
    save();
    closeSheet();
    render();
    toast('백업을 복원했어요');
  }

  /* ---------------------------------------------------------------- 이벤트 */
  function onAction(el) {
    const act = el.dataset.act;
    const day = el.dataset.date;

    switch (act) {
      case 'tab':
        goView(el.dataset.tab);
        return;

      case 'go-calendar':
        goView('calendar');
        return;

      case 'stamp': {
        if (state.records[today]) { openDaySheet(today); return; }
        if (travelSet().has(today)) return;
        setDone(today, '');
        justStamped = true;
        render();
        const st = computeStats();
        toast('오늘 출석 완료!' + (st.current > 1 ? ' ' + st.current + '일 연속 🔥' : ' 첫 도장이에요 🎉'));
        return;
      }

      case 'type': {
        const d = day || today;
        if (travelSet().has(d)) return;
        const type = el.dataset.type;
        const rec = state.records[d];
        if (!rec) {
          setDone(d, type);
          justStamped = d === today;
          commit();
          const st = computeStats();
          toast('출석 완료! ' + st.current + '일 연속 🔥');
        } else {
          rec.type = rec.type === type ? '' : type;
          save();
          commit();
        }
        return;
      }

      case 'undo-today':
        clearDone(today);
        render();
        toast('오늘 출석을 취소했어요');
        return;

      case 'toggle-att': {
        if (travelSet().has(day)) return;
        if (state.records[day]) {
          clearDone(day);
          commit();
          toast('출석을 취소했어요');
        } else {
          if (day > today) return;
          setDone(day, '');
          commit();
          toast(labelKorean(day) + ' 출석 완료!');
        }
        return;
      }

      case 'day':
        dayMemoDraft = '';
        openDaySheet(day);
        return;

      case 'mark-travel': {
        if (dayMemoDraft && dayMemoDraft.length > 30) dayMemoDraft = dayMemoDraft.slice(0, 30);
        const memo = dayMemoDraft.trim();
        const dup = state.travel.some((g) => g.start === day && g.end === day);
        if (!dup) {
          state.travel.push({ id: uid(), start: day, end: day, memo: memo, createdAt: new Date().toISOString() });
          state.travel.sort((a, b) => (a.start < b.start ? -1 : 1));
          save();
        }
        dayMemoDraft = '';
        commit();
        toast(labelKorean(day) + '을 여행일로 표시했어요 ✈️');
        return;
      }

      case 'remove-travel': {
        const ok = removeTravelDay(day);
        if (ok) save();
        commit();
        toast(ok ? '여행일을 해제했어요' : '여행일이 아니에요');
        return;
      }

      case 'open-travel':
        openTravelSheet();
        return;

      case 'close-sheet':
        closeSheet();
        return;

      case 'prev-month': {
        const months = monthsList();
        const i = months.indexOf(calMonth || clampMonth(today.slice(0, 7)));
        if (i > 0) { calMonth = months[i - 1]; render(); }
        return;
      }

      case 'next-month': {
        const months = monthsList();
        const i = months.indexOf(calMonth || clampMonth(today.slice(0, 7)));
        if (i >= 0 && i < months.length - 1) { calMonth = months[i + 1]; render(); }
        return;
      }

      case 'add-travel': {
        const d = travelDraft;
        const errEl = document.getElementById('tv-error');
        const fail = (msg) => {
          if (errEl) { errEl.textContent = msg; errEl.hidden = false; }
        };
        if (!d || !parseKey(d.start) || !parseKey(d.end)) return fail('날짜를 골라 주세요');
        if (d.start > d.end) return fail('종료일이 시작일보다 빨라요');
        if (d.start < state.challenge.start || d.end > state.challenge.end) {
          return fail('챌린지 기간(' + shortDate(state.challenge.start) + ' ~ ' + shortDate(state.challenge.end) + ') 안에서만 등록할 수 있어요');
        }
        const dup = state.travel.some((g) => g.start === d.start && g.end === d.end);
        if (dup) return fail('같은 기간의 여행일이 이미 있어요');
        const n = diffDays(d.start, d.end) + 1;
        state.travel.push({ id: uid(), start: d.start, end: d.end, memo: d.memo.trim(), createdAt: new Date().toISOString() });
        state.travel.sort((a, b) => (a.start < b.start ? -1 : 1));
        save();
        const savedMemo = d.memo;
        travelDraft = { start: d.start, end: d.end, memo: savedMemo };
        commit();
        toast('여행일 ' + n + '일을 등록했어요 ✈️');
        return;
      }

      case 'del-travel': {
        const id = el.dataset.id;
        const g = state.travel.find((x) => x.id === id);
        if (!g) return;
        const n = diffDays(g.start, g.end) + 1;
        state.travel = state.travel.filter((x) => x.id !== id);
        save();
        commit();
        toast('여행일 ' + n + '일을 삭제했어요');
        return;
      }

      case 'export':
        exportJSON();
        return;

      case 'reset':
        if (!confirm('모든 출석·여행 기록을 지울까요? 되돌릴 수 없어요.')) return;
        state = blankState();
        try { localStorage.removeItem(STATE_KEY); } catch (e) { /* noop */ }
        render();
        toast('기록을 모두 지웠어요');
        return;

      default:
        return;
    }
  }

  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    if (el.tagName === 'INPUT' || el.tagName === 'LABEL') return;
    onAction(el);
  });

  document.addEventListener('change', (e) => {
    const el = e.target;
    const act = el.dataset ? el.dataset.act : null;
    if (!act) {
      if (el.id === 'import-file' && el.files && el.files[0]) {
        const file = el.files[0];
        const reader = new FileReader();
        reader.onload = () => importText(String(reader.result || ''));
        reader.onerror = () => toast('파일을 읽지 못했어요');
        reader.readAsText(file);
      }
      return;
    }

    if (act === 'minutes') {
      const d = el.dataset.date || today;
      const rec = state.records[d];
      if (!rec) return;
      const v = el.value.trim();
      const n = v === '' ? null : clamp(Math.round(+v), 0, 600);
      rec.minutes = Number.isFinite(n) && n > 0 ? n : null;
      save();
      commit();
      return;
    }
    if (act === 'memo') {
      const d = el.dataset.date || today;
      const rec = state.records[d];
      if (!rec) return;
      rec.memo = el.value.slice(0, 60);
      save();
      commit();
      return;
    }
    if (act === 'tv-start' || act === 'tv-end') {
      if (!travelDraft) travelDraft = { start: clampDay(today), end: clampDay(today), memo: '' };
      const v = el.value;
      if (!parseKey(v)) return;
      travelDraft[act === 'tv-start' ? 'start' : 'end'] = v;
      if (travelDraft.start > travelDraft.end) {
        if (act === 'tv-start') travelDraft.end = travelDraft.start;
        else travelDraft.start = travelDraft.end;
      }
      renderTravelSheet({ animate: false });
      return;
    }
    if (act === 'tv-memo') {
      if (!travelDraft) travelDraft = { start: clampDay(today), end: clampDay(today), memo: '' };
      travelDraft.memo = el.value.slice(0, 30);
      return;
    }
    if (act === 'day-travel-memo') {
      dayMemoDraft = el.value.slice(0, 30);
      return;
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && sheetState) closeSheet();
  });

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) syncToday();
  });
  setInterval(syncToday, 60000);
  function syncToday() {
    const t = resolveToday();
    if (t !== today) { today = t; render(); }
  }

  /* ---------------------------------------------------------------- 시작 */
  render();

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => { /* 오프라인 캐시는 없어도 동작 */ });
    });
  }

  // 확인·검증용 읽기 전용 훅
  window.Ttwieo = {
    version: APP_VERSION,
    get today() { return today; },
    get state() { return JSON.parse(JSON.stringify(state)); },
    stats: () => computeStats(),
    reload: () => { state = loadState(); render(); }
  };
})();
