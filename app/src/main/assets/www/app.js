/* 가계부 앱 화면 (WebView 안에서 동작)
 * 데이터는 휴대폰 안 파일(data.json)에 저장되고, 문자·알림은 안드로이드 쪽에서 받아서 넘겨줍니다.
 */
(function () {
  'use strict';

  // ================= 기본 도구 =================
  var $ = function (s, el) { return (el || document).querySelector(s); };
  var $$ = function (s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); };
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function won(n) { n = Math.round(Number(n) || 0); return (n < 0 ? '-' : '') + Math.abs(n).toLocaleString('ko-KR'); }
  var uidSeq = 0;
  function uid() { uidSeq++; return Date.now().toString(36) + uidSeq.toString(36) + Math.random().toString(36).slice(2, 6); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function hm(d) { return pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  function parseYmd(s) { var p = String(s).split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function addDays(d, n) { var x = new Date(d.getTime()); x.setDate(x.getDate() + n); return x; }
  function md(s) { var p = String(s).split('-'); return (+p[1]) + '.' + (+p[2]); }
  function num(v) { var n = Number(String(v == null ? '' : v).replace(/[^\d.\-]/g, '')); return isFinite(n) ? n : 0; }
  function today() { return ymd(new Date()); }
  var WEEK = ['일', '월', '화', '수', '목', '금', '토'];
  function delegate(el, map) {
    el.onclick = function (e) {
      var t = e.target.closest('[data-act]');
      if (!t || !el.contains(t)) return;
      var fn = map[t.getAttribute('data-act')];
      if (fn) fn(t, e);
    };
  }
  function toast(msg) {
    var el = $('#toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.classList.remove('show'); }, 2400);
  }

  // ================= 안드로이드 연결 =================
  var handlers = {};
  window.__native = function (ev, payload) {
    var d = {};
    try { d = payload ? JSON.parse(payload) : {}; } catch (e) { d = { raw: payload }; }
    (handlers[ev] || []).slice().forEach(function (fn) { try { fn(d); } catch (e) { console.error(e); } });
  };
  function onNative(ev, fn) { (handlers[ev] = handlers[ev] || []).push(fn); }
  function onceNative(ev, fn) {
    var w = function (d) { handlers[ev] = (handlers[ev] || []).filter(function (x) { return x !== w; }); fn(d); };
    onNative(ev, w);
  }
  var IS_APP = !!window.Android;
  var Native = window.Android || makeMock();

  // 브라우저에서 미리보기할 때 쓰는 가짜 연결
  function makeMock() {
    var emit = function (ev, obj) { setTimeout(function () { window.__native(ev, JSON.stringify(obj || {})); }, 60); };
    var LS = {
      get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
      set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) { /* 무시 */ } }
    };
    var mem = {};
    function getL(k) { var v = LS.get(k); return v == null ? (mem[k] || null) : v; }
    function setL(k, v) { mem[k] = v; LS.set(k, v); }
    var pending = null;
    function mdhm(t) { var d = new Date(t); return pad(d.getMonth() + 1) + '/' + pad(d.getDate()) + ' ' + hm(d); }
    function demo() {
      var n = Date.now();
      return [
        { id: 'd1', source: 'sms', sender: '15447200', ts: n - 7200e3, body: '[Web발신]\n신한카드(1234)승인 홍*동 12,000원(일시불)' + mdhm(n - 7200e3) + ' 스타벅스 누적1,234,567원' },
        { id: 'd2', source: 'noti', sender: '카카오톡', ts: n - 3600e3, body: 'KB국민카드\n[KB국민카드] 5678승인 홍*동님 23,800원 일시불 ' + mdhm(n - 3600e3) + ' 배달의민족 누적512,300원' },
        { id: 'd3', source: 'noti', sender: '카카오뱅크', ts: n - 1800e3, body: '입금 50,000원\n엄마 | 잔액 1,100,000원' },
        { id: 'd4', source: 'sms', sender: '15881688', ts: n - 600e3, body: '[Web발신]\n우리 ' + mdhm(n - 600e3) + '\n*123456\n출금 350,000원\n신한카드\n잔액 1,234,567원' }
      ];
    }
    function getP() {
      if (pending === null) { var s = getL('gb_pending'); pending = s ? JSON.parse(s) : demo(); }
      return pending;
    }
    function download(text, name, mime) {
      try {
        var blob = new Blob([text], { type: mime || 'application/octet-stream' });
        var a = document.createElement('a');
        a.href = URL.createObjectURL(blob); a.download = name;
        document.body.appendChild(a); a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
        return true;
      } catch (e) { return false; }
    }
    return {
      isMock: function () { return true; },
      loadData: function () { return getL('gb_data') || ''; },
      loadBackupData: function () { return ''; },
      saveData: function (s) { setL('gb_data', s); return true; },
      getPending: function () { return JSON.stringify(getP()); },
      removePending: function (ids) {
        var list = JSON.parse(ids);
        pending = getP().filter(function (p) { return list.indexOf(p.id) < 0; });
        setL('gb_pending', JSON.stringify(pending));
      },
      hasSmsPermission: function () { return getL('gb_sms') === '1'; },
      requestSmsPermission: function () { setL('gb_sms', '1'); emit('smsPermission', { granted: true }); },
      isNotiAccessEnabled: function () { return false; },
      openNotiAccessSettings: function () { toast('(미리보기) 휴대폰에서는 알림 접근 설정 화면이 열려요'); },
      openAppDetails: function () { toast('(미리보기) 휴대폰에서는 앱 정보 화면이 열려요'); },
      readRecentSms: function () { return JSON.stringify({ added: 0, scanned: 0, error: '미리보기에서는 문자를 읽을 수 없어요' }); },
      saveFile: function (text, name, mime) { var ok = download(text, name, mime); emit('saveFile', { ok: ok, msg: ok ? name : '저장 실패' }); },
      shareFile: function (text, name, mime) { var ok = download(text, name, mime); emit('shareFile', { ok: ok }); },
      openFile: function () {
        var inp = document.createElement('input');
        inp.type = 'file';
        inp.onchange = function () {
          var f = inp.files && inp.files[0];
          if (!f) return;
          var r = new FileReader();
          r.onload = function () { emit('openFile', { ok: true, text: String(r.result) }); };
          r.readAsText(f);
        };
        inp.click();
      },
      chooseBackupFolder: function () { emit('backupFolder', { ok: false, msg: '미리보기에서는 폴더를 고를 수 없어요' }); },
      getBackupFolderName: function () { return ''; },
      autoBackup: function () { return '폴더 없음'; },
      toast: function (m) { toast(m); },
      getAppVersion: function () { return '미리보기'; }
    };
  }
  function nativeCall(name) {
    var args = Array.prototype.slice.call(arguments, 1);
    try { if (typeof Native[name] === 'function') return Native[name].apply(Native, args); } catch (e) { console.error(name, e); }
    return undefined;
  }

  // ================= 데이터 =================
  var VERSION = 1;
  var GROUPS = [
    { id: 'cash', name: '현금', icon: '💵', liability: false },
    { id: 'bank', name: '은행', icon: '🏦', liability: false },
    { id: 'card', name: '카드', icon: '💳', liability: true },
    { id: 'invest', name: '증권·투자', icon: '📈', liability: false },
    { id: 'loan', name: '대출', icon: '🧾', liability: true },
    { id: 'etc', name: '기타', icon: '👛', liability: false }
  ];
  var PRESETS = [
    { name: '토스뱅크', group: 'bank', keys: ['토스뱅크', '토스'] },
    { name: 'KB국민은행', group: 'bank', keys: ['KB국민은행'] },
    { name: '우리은행', group: 'bank', keys: ['우리은행'] },
    { name: '카카오뱅크', group: 'bank', keys: ['카카오뱅크'] },
    { name: 'NH농협은행', group: 'bank', keys: ['NH농협은행'] },
    { name: '신한은행', group: 'bank', keys: ['신한은행'] },
    { name: 'KB국민카드', group: 'card', keys: ['KB국민카드'] },
    { name: '신한카드', group: 'card', keys: ['신한카드'] },
    { name: '우리카드', group: 'card', keys: ['우리카드'] },
    { name: 'NH농협카드', group: 'card', keys: ['NH농협카드'] },
    { name: '미래에셋증권', group: 'invest', keys: ['미래에셋증권'] }
  ];
  var TYPE_NAME = { expense: '지출', income: '수입', transfer: '이체' };

  function defaultCategories() {
    var E = [
      ['🍚', '식비', ['식사', '카페·간식', '편의점', '배달']],
      ['🛒', '생활', ['마트', '생활용품']],
      ['🚌', '교통', ['대중교통', '택시', '주유', '주차·통행료']],
      ['🏠', '주거·통신', ['월세·관리비', '공과금', '통신비']],
      ['👕', '쇼핑', ['의류', '온라인쇼핑']],
      ['🏥', '의료·건강', ['병원', '약국']],
      ['📚', '교육', ['도서', '강의']],
      ['🎬', '문화·여가', ['영화·공연', '여행', '취미', '구독서비스']],
      ['💝', '경조사·선물', []],
      ['💳', '금융', ['보험', '이자·수수료']],
      ['📦', '기타', []]
    ];
    var I = [
      ['💰', '급여', []], ['🎁', '상여', []], ['💵', '용돈', []],
      ['📈', '금융수입', ['이자', '배당']], ['🔁', '환급·캐시백', []], ['📦', '기타수입', []]
    ];
    var cats = [];
    function add(kind, list) {
      list.forEach(function (row, i) {
        var id = uid();
        cats.push({ id: id, kind: kind, name: row[1], icon: row[0], parentId: null, order: i });
        row[2].forEach(function (s, j) { cats.push({ id: uid(), kind: kind, name: s, icon: '', parentId: id, order: j }); });
      });
    }
    add('expense', E); add('income', I);
    return cats;
  }
  function defaultDB() {
    return {
      version: VERSION,
      settings: { monthStartDay: 1, weekendAdjust: 'none', monthLabel: 'start', lastAutoBackup: '', welcomeDone: false, lastAcc: {} },
      accounts: [{ id: uid(), name: '현금', group: 'cash', initial: 0, keys: [], perfTarget: 0, hidden: false, order: 0, memo: '' }],
      categories: defaultCategories(),
      transactions: [],
      budgets: { total: { base: 0, months: {} }, cats: {} },
      rules: { merchants: {}, accounts: {} },
      seen: []
    };
  }
  function migrate(d) {
    var base = defaultDB();
    if (!d || typeof d !== 'object') return base;
    d.settings = Object.assign({}, base.settings, d.settings || {});
    if (!d.settings.lastAcc || typeof d.settings.lastAcc !== 'object') d.settings.lastAcc = {};
    if (!Array.isArray(d.accounts)) d.accounts = base.accounts;
    if (!Array.isArray(d.categories) || !d.categories.length) d.categories = base.categories;
    if (!Array.isArray(d.transactions)) d.transactions = [];
    d.budgets = d.budgets || base.budgets;
    d.budgets.total = d.budgets.total || { base: 0, months: {} };
    d.budgets.total.months = d.budgets.total.months || {};
    d.budgets.cats = d.budgets.cats || {};
    d.rules = d.rules || base.rules;
    d.rules.merchants = d.rules.merchants || {};
    d.rules.accounts = d.rules.accounts || {};
    if (!Array.isArray(d.seen)) d.seen = [];
    d.accounts.forEach(function (a) {
      a.keys = Array.isArray(a.keys) ? a.keys : [];
      a.initial = Number(a.initial) || 0;
      a.perfTarget = Number(a.perfTarget) || 0;
      if (!a.group) a.group = 'etc';
    });
    d.transactions.forEach(function (t) { t.amount = Number(t.amount) || 0; });
    d.version = VERSION;
    return d;
  }
  function validBackup(o) { return o && typeof o === 'object' && Array.isArray(o.accounts) && Array.isArray(o.transactions) && Array.isArray(o.categories); }

  var DB = null, saveTimer = null, dataBroken = false;
  function save(now) {
    if (dataBroken) return;
    clearTimeout(saveTimer);
    var run = function () {
      saveTimer = null;
      var ok = nativeCall('saveData', JSON.stringify(DB));
      if (ok === false) toast('저장하지 못했어요. 휴대폰 저장공간을 확인해 주세요');
    };
    if (now) run(); else saveTimer = setTimeout(run, 250);
  }
  function flushSave() { if (saveTimer) save(true); }
  function loadDB() {
    var s = nativeCall('loadData') || '';
    if (!s) { DB = defaultDB(); save(true); return; }
    try { DB = migrate(JSON.parse(s)); return; } catch (e) { /* 아래에서 처리 */ }
    var b = nativeCall('loadBackupData') || '';
    try {
      DB = migrate(JSON.parse(b));
      setTimeout(function () { toast('저장 파일이 손상되어 직전 복사본으로 불러왔어요'); }, 500);
      save(true);
    } catch (e2) {
      DB = defaultDB();
      dataBroken = true;
    }
  }

  // ================= 분류 =================
  function byOrder(a, b) { return (a.order || 0) - (b.order || 0); }
  function catById(id) { if (!id) return null; for (var i = 0; i < DB.categories.length; i++) if (DB.categories[i].id === id) return DB.categories[i]; return null; }
  function topCats(kind) { return DB.categories.filter(function (c) { return c.kind === kind && !c.parentId; }).sort(byOrder); }
  function subCats(pid) { return DB.categories.filter(function (c) { return c.parentId === pid; }).sort(byOrder); }
  function catTop(id) { var c = catById(id); if (!c) return null; return c.parentId ? (catById(c.parentId) || c) : c; }
  function catLabel(id) {
    var c = catById(id);
    if (!c) return '미분류';
    if (c.parentId) { var p = catById(c.parentId); return (p ? p.name + ' · ' : '') + c.name; }
    return c.name;
  }
  function catIcon(id) { var t = catTop(id); return t ? (t.icon || '📁') : '❔'; }
  function findCatPath(kind, path) {
    var parts = path.split('/');
    var top = topCats(kind).filter(function (c) { return c.name === parts[0]; })[0];
    if (!top) return '';
    if (!parts[1]) return top.id;
    var s = subCats(top.id).filter(function (c) { return c.name === parts[1]; })[0];
    return s ? s.id : top.id;
  }
  function normalizeOrders(list) { list.sort(byOrder).forEach(function (c, i) { c.order = i; }); }

  // ================= 자산 =================
  function groupOf(id) { for (var i = 0; i < GROUPS.length; i++) if (GROUPS[i].id === id) return GROUPS[i]; return GROUPS[GROUPS.length - 1]; }
  function accById(id) { if (!id) return null; for (var i = 0; i < DB.accounts.length; i++) if (DB.accounts[i].id === id) return DB.accounts[i]; return null; }
  function accName(id) { var a = accById(id); return a ? a.name : '(없는 자산)'; }
  function sortedAccounts(includeHidden) {
    var gi = {}; GROUPS.forEach(function (g, i) { gi[g.id] = i; });
    return DB.accounts.filter(function (a) { return includeHidden || !a.hidden; }).sort(function (a, b) {
      return (gi[a.group] - gi[b.group]) || ((a.order || 0) - (b.order || 0)) || a.name.localeCompare(b.name);
    });
  }
  function computeBalances() {
    var b = {};
    DB.accounts.forEach(function (a) { b[a.id] = Number(a.initial) || 0; });
    DB.transactions.forEach(function (t) {
      var amt = Number(t.amount) || 0;
      if (t.type === 'expense') b[t.accountId] = (b[t.accountId] || 0) - amt;
      else if (t.type === 'income') b[t.accountId] = (b[t.accountId] || 0) + amt;
      else if (t.type === 'transfer') {
        b[t.accountId] = (b[t.accountId] || 0) - amt;
        b[t.toAccountId] = (b[t.toAccountId] || 0) + amt;
      }
    });
    return b;
  }
  function cardUsage(accId, y, m) {
    var start = y + '-' + pad(m) + '-01', end = y + '-' + pad(m) + '-31';
    var s = 0;
    DB.transactions.forEach(function (t) {
      if (t.type === 'expense' && t.accountId === accId && t.date >= start && t.date <= end) s += t.amount;
    });
    return s;
  }
  function accOptions(sel, emptyLabel) {
    var h = emptyLabel ? '<option value="">' + esc(emptyLabel) + '</option>' : '';
    GROUPS.forEach(function (g) {
      var list = sortedAccounts(true).filter(function (a) { return a.group === g.id && (!a.hidden || a.id === sel); });
      if (!list.length) return;
      h += '<optgroup label="' + g.icon + ' ' + g.name + '">' + list.map(function (a) {
        return '<option value="' + a.id + '"' + (a.id === sel ? ' selected' : '') + '>' + esc(a.name) + '</option>';
      }).join('') + '</optgroup>';
    });
    return h;
  }
  function catOptions(kind, sel) {
    var h = '<option value="">미분류</option>';
    topCats(kind).forEach(function (t) {
      var subs = subCats(t.id);
      h += '<optgroup label="' + (t.icon || '') + ' ' + esc(t.name) + '">' +
        '<option value="' + t.id + '"' + (t.id === sel ? ' selected' : '') + '>' + esc(t.name) + (subs.length ? ' (전체)' : '') + '</option>' +
        subs.map(function (s) { return '<option value="' + s.id + '"' + (s.id === sel ? ' selected' : '') + '>' + esc(t.name) + ' · ' + esc(s.name) + '</option>'; }).join('') +
        '</optgroup>';
    });
    return h;
  }

  // ================= 기간 (월 시작일) =================
  function nextYM(y, m, k) {
    var t = y * 12 + (m - 1) + k;
    var ny = Math.floor(t / 12);
    return { y: ny, m: t - ny * 12 + 1 };
  }
  function periodStart(y, m) {
    var S = DB.settings;
    var day = Math.min(Math.max(1, parseInt(S.monthStartDay, 10) || 1), 28);
    var sy = y, sm = m;
    if (S.monthLabel === 'end' && day > 1) { var p = nextYM(y, m, -1); sy = p.y; sm = p.m; }
    var d = new Date(sy, sm - 1, day);
    var w = d.getDay();
    if (S.weekendAdjust === 'before') { if (w === 6) d.setDate(d.getDate() - 1); else if (w === 0) d.setDate(d.getDate() - 2); }
    else if (S.weekendAdjust === 'after') { if (w === 6) d.setDate(d.getDate() + 2); else if (w === 0) d.setDate(d.getDate() + 1); }
    return d;
  }
  function getPeriod(y, m) {
    var start = periodStart(y, m);
    var n = nextYM(y, m, 1);
    var end = addDays(periodStart(n.y, n.m), -1);
    return { y: y, m: m, key: y + '-' + pad(m), start: ymd(start), end: ymd(end), label: y + '년 ' + m + '월' };
  }
  function currentYM() {
    var t = today(), now = new Date();
    for (var k = -1; k <= 1; k++) {
      var c = nextYM(now.getFullYear(), now.getMonth() + 1, k);
      var p = getPeriod(c.y, c.m);
      if (p.start <= t && t <= p.end) return c;
    }
    return { y: now.getFullYear(), m: now.getMonth() + 1 };
  }
  var viewOffset = 0;
  function viewPeriod(off) {
    var c = currentYM();
    var n = nextYM(c.y, c.m, off == null ? viewOffset : off);
    return getPeriod(n.y, n.m);
  }
  function txInRange(start, end) { return DB.transactions.filter(function (t) { return t.date >= start && t.date <= end; }); }
  function txSort(a, b) {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    var at = a.time || '', bt = b.time || '';
    if (at !== bt) return at < bt ? 1 : -1;
    return (b.created || 0) - (a.created || 0);
  }

  // ================= 예산 =================
  function budgetTotal(key) {
    var b = DB.budgets.total, v = b.months[key];
    return (v != null && v !== '') ? Number(v) || 0 : Number(b.base) || 0;
  }
  function budgetCat(id, key) {
    var b = DB.budgets.cats[id];
    if (!b) return 0;
    var v = b.months && b.months[key];
    return (v != null && v !== '') ? Number(v) || 0 : Number(b.base) || 0;
  }

  // ================= 자동 인식 =================
  var DICT = [
    [/GS25|지에스25|CU\b|씨유|세븐일레븐|이마트24|미니스톱|편의점/i, '식비/편의점'],
    [/스타벅스|커피|카페|투썸|이디야|메가\s*MGC|메가커피|컴포즈|빽다방|폴바셋|할리스|파스쿠찌|베이커리|파리바게|뚜레쥬르|던킨|배스킨|설빙|공차|디저트/i, '식비/카페·간식'],
    [/배달의민족|배민|요기요|쿠팡이츠|땡겨요/, '식비/배달'],
    [/맥도날드|버거킹|롯데리아|KFC|맘스터치|식당|김밥|분식|치킨|피자|국밥|한식|중식|일식|고기|칼국수|냉면|돈까스|버거|샐러드|도시락|반점|횟집|족발|보쌈/i, '식비/식사'],
    [/다이소|올리브영|생활용품/, '생활/생활용품'],
    [/이마트|홈플러스|롯데마트|코스트코|트레이더스|하나로마트|마트|노브랜드|식자재/, '생활/마트'],
    [/쿠팡|11번가|G마켓|지마켓|옥션|SSG|무신사|에이블리|지그재그|스마트스토어|컬리|알리익스프레스|테무/i, '쇼핑/온라인쇼핑'],
    [/유니클로|자라|ZARA|탑텐|스파오|의류|아울렛/i, '쇼핑/의류'],
    [/택시|카카오\s*T|카카오모빌리티|우티|타다/i, '교통/택시'],
    [/버스|지하철|티머니|캐시비|코레일|KTX|SRT|철도|교통카드/i, '교통/대중교통'],
    [/주유|SK에너지|GS칼텍스|S-?OIL|에쓰오일|오일뱅크|알뜰주유|충전소/i, '교통/주유'],
    [/주차|하이패스|통행료|도로공사/, '교통/주차·통행료'],
    [/SKT|SK텔레콤|KT\b|케이티|LG\s*U|유플러스|알뜰폰|통신요금/i, '주거·통신/통신비'],
    [/관리비|월세/, '주거·통신/월세·관리비'],
    [/한국전력|한전|도시가스|수도요금|전기요금/, '주거·통신/공과금'],
    [/약국/, '의료·건강/약국'],
    [/병원|의원|치과|한의원|내과|외과|소아과|안과|피부과|이비인후과|검진/, '의료·건강/병원'],
    [/교보문고|영풍문고|알라딘|예스24|YES24|서점|밀리의서재|리디/i, '교육/도서'],
    [/학원|클래스101|인프런|강의/, '교육/강의'],
    [/CGV|메가박스|롯데시네마|영화|인터파크|티켓|공연/i, '문화·여가/영화·공연'],
    [/넷플릭스|NETFLIX|유튜브|YOUTUBE|티빙|웨이브|왓챠|디즈니|멜론|지니뮤직|스포티파이|APPLE\.COM|구글플레이|GOOGLE|쿠팡와우|네이버플러스/i, '문화·여가/구독서비스'],
    [/호텔|숙박|야놀자|여기어때|에어비앤비|항공|대한항공|아시아나|제주항공|진에어|티웨이|리조트|콘도/i, '문화·여가/여행'],
    [/보험|생명|화재|손해/, '금융/보험'],
    [/수수료/, '금융/이자·수수료']
  ];
  var DICT_IN = [
    [/급여|월급|임금|상여|보너스/, '급여'],
    [/이자/, '금융수입/이자'],
    [/배당/, '금융수입/배당'],
    [/캐시백|환급|환불/, '환급·캐시백'],
    [/용돈/, '용돈']
  ];
  function dictCategory(text, kind) {
    var list = kind === 'income' ? DICT_IN : DICT;
    for (var i = 0; i < list.length; i++) {
      if (list[i][0].test(text)) { var id = findCatPath(kind, list[i][1]); if (id) return id; }
    }
    return '';
  }
  function normKey(s) { return String(s || '').toLowerCase().replace(/\s+/g, ''); }
  function merchantKeys(m) {
    var keys = [], k = normKey(m);
    if (!k) return keys;
    keys.push(k);
    var parts = String(m).trim().split(/\s+/);
    if (parts.length > 1) keys.push(normKey(parts.slice(0, -1).join('')));
    if (/점$/.test(k) && k.length > 4) keys.push(k.slice(0, k.length - 3));
    return keys.filter(function (x, i, a) { return x.length >= 2 && a.indexOf(x) === i; });
  }
  function findMerchantRule(m) {
    var k = normKey(m);
    if (!k) return null;
    var R = DB.rules.merchants;
    if (R[k]) return R[k];
    var best = null, bestLen = 0;
    Object.keys(R).forEach(function (key) {
      if (key.length >= 2 && key.length > bestLen && k.indexOf(key) === 0) { best = R[key]; bestLen = key.length; }
    });
    return best;
  }
  function matchAccount(inst, tail) {
    if (!inst) return '';
    var R = DB.rules.accounts;
    var key = inst + (tail ? '#' + tail : '');
    if (R[key] && accById(R[key])) return R[key];
    var best = '', bestScore = 0;
    DB.accounts.forEach(function (a) {
      if (a.hidden) return;
      var keys = a.keys.map(function (k) { return String(k).trim(); }).filter(Boolean);
      var s = 0;
      if (keys.indexOf(inst) >= 0) s += 5;
      else if (normKey(a.name).indexOf(normKey(inst)) >= 0) s += 3;
      if (s && tail && keys.indexOf(tail) >= 0) s += 4;
      if (s > bestScore) { bestScore = s; best = a.id; }
    });
    if (!best && R[inst] && accById(R[inst])) best = R[inst];
    return best;
  }
  function suggestFor(p, flatText) {
    var s = {
      type: p.type === 'income' ? 'income' : 'expense', amount: p.amount || 0, cancel: !!p.cancel,
      date: p.date || today(), time: p.time || '', accountId: '', toAccountId: '', categoryId: '',
      memo: p.merchant || '', side: 'from'
    };
    var own = matchAccount(p.inst, p.tail);
    s.accountId = own;
    var rule = findMerchantRule(p.merchant);
    var other;
    if (rule) {
      if (rule.type === 'transfer') {
        other = rule.otherId && accById(rule.otherId) ? rule.otherId : '';
        s.type = 'transfer';
        if (p.type === 'income') { s.accountId = other; s.toAccountId = own; s.side = 'to'; }
        else s.toAccountId = other;
      } else {
        if (rule.type === 'income' || rule.type === 'expense') s.type = rule.type;
        if (rule.categoryId && catById(rule.categoryId)) s.categoryId = rule.categoryId;
      }
    } else if (p.counterInst) {
      other = matchAccount(p.counterInst, '');
      if (other && other !== own) {
        s.type = 'transfer';
        if (p.type === 'income') { s.accountId = other; s.toAccountId = own; s.side = 'to'; }
        else s.toAccountId = other;
      }
    }
    if (s.type !== 'transfer' && !s.categoryId) {
      s.categoryId = dictCategory(p.merchant || '', s.type);
      if (!s.categoryId && s.type === 'income') s.categoryId = dictCategory(flatText || '', 'income');
    }
    return s;
  }
  function learnFrom(item, f) {
    var p = item.p;
    var sideAcc = f.type === 'transfer' ? (f.side === 'to' ? f.toAccountId : f.accountId) : f.accountId;
    if (p.inst && sideAcc) DB.rules.accounts[p.inst + (p.tail ? '#' + p.tail : '')] = sideAcc;
    var keys = merchantKeys(p.merchant);
    if (!keys.length) return;
    var rule = {
      type: f.type,
      categoryId: f.type === 'transfer' ? '' : (f.categoryId || ''),
      otherId: f.type === 'transfer' ? (f.side === 'to' ? f.accountId : f.toAccountId) : '',
      label: p.merchant
    };
    keys.forEach(function (k) { DB.rules.merchants[k] = rule; });
  }
  function markSeen(h) {
    if (!h) return;
    if (DB.seen.indexOf(h) < 0) DB.seen.push(h);
    if (DB.seen.length > 4000) DB.seen.splice(0, DB.seen.length - 4000);
  }

  var pendingItems = [];
  var localPending = [];
  function loadPending() {
    var arr = [];
    try { arr = JSON.parse(nativeCall('getPending') || '[]'); } catch (e) { arr = []; }
    if (!Array.isArray(arr)) arr = [];
    var seen = {}; DB.seen.forEach(function (h) { seen[h] = 1; });
    DB.transactions.forEach(function (t) { if (t.srcHash) seen[t.srcHash] = 1; });
    var old = {}; pendingItems.forEach(function (x) { old[x.id] = x; });
    var remove = [], items = [], dirty = false;
    arr.sort(function (a, b) { return (a.ts || 0) - (b.ts || 0); });
    arr.forEach(function (it) {
      if (old[it.id]) { items.push(old[it.id]); return; }
      var label = it.sender || '';
      var p = window.FinParser.parse(it.body, it.ts, label);
      if (seen[p.hash]) { remove.push(it.id); return; }
      if (p.ignore) { remove.push(it.id); markSeen(p.hash); dirty = true; return; }
      var twin = items.filter(function (x) {
        return p.amount > 0 && x.p.amount === p.amount && x.p.date === p.date && x.p.time && x.p.time === p.time &&
          x.p.type === p.type && (x.p.merchant === p.merchant || (x.p.inst && x.p.inst === p.inst));
      })[0];
      if (twin) { remove.push(it.id); return; }
      var flat = String(it.body || '').replace(/\s+/g, ' ');
      items.push({ id: it.id, source: it.source || 'sms', sender: label, body: it.body, ts: it.ts, p: p, s: suggestFor(p, flat) });
    });
    if (remove.length) nativeCall('removePending', JSON.stringify(remove));
    if (dirty) save();
    pendingItems = items.concat(localPending);
    pendingItems.forEach(function (x) { x.dup = isLikelyRecorded(x); });
    updateBadge();
  }
  function refreshSuggestions() {
    pendingItems.forEach(function (x) {
      if (x.touched) return;
      x.s = suggestFor(x.p, String(x.body || '').replace(/\s+/g, ' '));
      x.dup = isLikelyRecorded(x);
    });
    if (pendingSheet) renderPendingSheet(pendingSheet);
  }
  function isLikelyRecorded(x) {
    var amt = x.p.amount;
    if (!amt) return false;
    var tmin = toMin(x.s.time || x.p.time);
    return DB.transactions.some(function (t) {
      if (Math.abs(t.amount) !== amt || t.date !== (x.s.date || x.p.date)) return false;
      if (tmin < 0 || !t.time) return true;
      return Math.abs(toMin(t.time) - tmin) <= 3;
    });
  }
  function toMin(t) { if (!t || t.indexOf(':') < 0) return -1; var p = t.split(':'); return (+p[0]) * 60 + (+p[1]); }
  function removePendingItem(item) {
    pendingItems = pendingItems.filter(function (x) { return x !== item; });
    localPending = localPending.filter(function (x) { return x !== item; });
    if (!item.local) nativeCall('removePending', JSON.stringify([item.id]));
    updateBadge();
  }
  function registerPending(item, quiet) {
    var f = item.s;
    var amt = Math.abs(num(f.amount));
    if (!amt) { if (!quiet) toast('금액을 확인해 주세요'); return false; }
    if (!f.accountId || !accById(f.accountId)) { if (!quiet) toast(f.type === 'income' ? '입금 자산을 골라 주세요' : '자산을 골라 주세요'); return false; }
    if (f.type === 'transfer' && (!f.toAccountId || f.toAccountId === f.accountId)) { if (!quiet) toast('받는 자산을 골라 주세요'); return false; }
    DB.transactions.push({
      id: uid(), type: f.type, amount: f.cancel ? -amt : amt, date: f.date || today(), time: f.time || '',
      accountId: f.accountId, toAccountId: f.type === 'transfer' ? f.toAccountId : '',
      categoryId: f.type === 'transfer' ? '' : (f.categoryId || ''), memo: f.memo || '',
      source: item.source, srcHash: item.p.hash, created: Date.now()
    });
    learnFrom(item, f);
    markSeen(item.p.hash);
    removePendingItem(item);
    save();
    return true;
  }
  function ignorePending(item) {
    markSeen(item.p.hash);
    removePendingItem(item);
    save();
  }
  function updateBadge() {
    var b = $('#pendBadge');
    if (!b) return;
    var n = pendingItems.length;
    b.textContent = n > 99 ? '99+' : (n ? String(n) : '');
    b.style.display = n ? '' : 'none';
  }

  // ================= 시트·대화상자 =================
  var sheets = [];
  function openSheet(opts) {
    var wrap = document.createElement('div');
    wrap.className = 'sheet-wrap' + (opts.full ? ' full' : '') + (opts.dialog ? ' dialog' : '');
    wrap.innerHTML = '<div class="sheet-bg"></div><div class="sheet" role="dialog">' +
      '<div class="sheet-head"><button class="icon-btn" data-close aria-label="닫기">✕</button><h2>' + esc(opts.title || '') + '</h2><div class="sheet-tools"></div></div>' +
      '<div class="sheet-body"></div></div>';
    document.body.appendChild(wrap);
    var api = { el: wrap, body: $('.sheet-body', wrap), tools: $('.sheet-tools', wrap), opts: opts };
    api.close = function () { closeSheet(api); };
    api.setTitle = function (t) { $('h2', wrap).textContent = t; };
    $('.sheet-bg', wrap).onclick = function () { api.close(); };
    $('[data-close]', wrap).onclick = function () { api.close(); };
    sheets.push(api);
    if (opts.render) opts.render(api);
    requestAnimationFrame(function () { wrap.classList.add('open'); });
    return api;
  }
  function closeSheet(api) {
    var i = sheets.indexOf(api);
    if (i < 0) return;
    sheets.splice(i, 1);
    if (api.opts.onClose) { try { api.opts.onClose(); } catch (e) { console.error(e); } }
    api.el.classList.remove('open');
    setTimeout(function () { api.el.remove(); }, 220);
  }
  function closeTopSheet() { if (sheets.length) { sheets[sheets.length - 1].close(); return true; } return false; }
  function confirmBox(msg, okLabel, danger) {
    return new Promise(function (res) {
      var done = false;
      openSheet({
        dialog: true,
        render: function (api) {
          api.body.innerHTML = '<p class="dlg-msg">' + esc(msg).replace(/\n/g, '<br>') + '</p>' +
            '<div class="dlg-btns"><button class="btn" data-no>취소</button><button class="btn ' + (danger ? 'danger' : 'primary') + '" data-yes>' + esc(okLabel || '확인') + '</button></div>';
          $('[data-no]', api.body).onclick = function () { api.close(); };
          $('[data-yes]', api.body).onclick = function () { done = true; res(true); api.close(); };
        },
        onClose: function () { if (!done) res(false); }
      });
    });
  }
  function promptBox(title, value, opts) {
    opts = opts || {};
    return new Promise(function (res) {
      var done = false;
      openSheet({
        dialog: true,
        render: function (api) {
          var field = opts.multiline
            ? '<textarea class="inp" rows="6" placeholder="' + esc(opts.placeholder || '') + '">' + esc(value || '') + '</textarea>'
            : '<input class="inp" value="' + esc(value || '') + '" placeholder="' + esc(opts.placeholder || '') + '"' + (opts.numeric ? ' inputmode="numeric"' : '') + '>';
          api.body.innerHTML = '<p class="dlg-title">' + esc(title) + '</p>' + (opts.hint ? '<p class="hint">' + esc(opts.hint) + '</p>' : '') + field +
            '<div class="dlg-btns"><button class="btn" data-no>취소</button><button class="btn primary" data-yes>' + esc(opts.ok || '확인') + '</button></div>';
          var inp = $('.inp', api.body);
          setTimeout(function () { try { inp.focus(); } catch (e) { /* 무시 */ } }, 250);
          $('[data-no]', api.body).onclick = function () { api.close(); };
          $('[data-yes]', api.body).onclick = function () { done = true; res(inp.value); api.close(); };
        },
        onClose: function () { if (!done) res(null); }
      });
    });
  }
  function choiceBox(title, choices) {
    // choices: [{label, value, danger}]
    return new Promise(function (res) {
      var done = false;
      openSheet({
        dialog: true,
        render: function (api) {
          api.body.innerHTML = (title ? '<p class="dlg-title">' + esc(title) + '</p>' : '') + '<div class="choice-list">' +
            choices.map(function (c, i) { return '<button class="choice' + (c.danger ? ' danger-text' : '') + '" data-i="' + i + '">' + esc(c.label) + '</button>'; }).join('') +
            '</div><div class="dlg-btns"><button class="btn" data-no>닫기</button></div>';
          $$('.choice', api.body).forEach(function (b) {
            b.onclick = function () { done = true; res(choices[+b.getAttribute('data-i')].value); api.close(); };
          });
          $('[data-no]', api.body).onclick = function () { api.close(); };
        },
        onClose: function () { if (!done) res(null); }
      });
    });
  }

  // ================= 화면 전환 =================
  var tab = 'ledger';
  var statsKind = 'expense';
  var statsOpen = {};
  var showHidden = false;
  function setTab(t) {
    tab = t;
    $$('#nav button').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-tab') === t); });
    $('#view').scrollTop = 0;
    window.scrollTo(0, 0);
    render();
  }
  function render() {
    var v = $('#view');
    try {
      if (tab === 'ledger') renderLedger(v);
      else if (tab === 'assets') renderAssets(v);
      else if (tab === 'stats') renderStats(v);
      else renderSettings(v);
    } catch (e) {
      console.error(e);
      v.innerHTML = '<div class="card warn-card">화면을 그리다 오류가 났어요: ' + esc(e.message) + '</div>';
    }
    $('#fab').style.display = tab === 'settings' ? 'none' : '';
    updateBadge();
    sheets.forEach(function (s) { if (s.redraw) { try { s.redraw(); } catch (e) { console.error(e); } } });
  }
  window.onBack = function () {
    if (closeTopSheet()) return true;
    if (tab !== 'ledger') { setTab('ledger'); return true; }
    return false;
  };

  function periodNav(P, withSearch) {
    return '<div class="pnav"><button class="icon-btn" data-act="prevP" aria-label="이전 달">‹</button>' +
      '<div class="pnav-t"><b>' + P.label + '</b><small>' + md(P.start) + ' ~ ' + md(P.end) + '</small></div>' +
      '<button class="icon-btn" data-act="nextP" aria-label="다음 달">›</button>' +
      (withSearch ? '<button class="icon-btn" data-act="search" aria-label="검색">🔍</button>' : '<span class="icon-btn-space"></span>') +
      '</div>';
  }

  // ---------- 내역 ----------
  function txRowHtml(t, perspectiveAcc) {
    var icon, title, sub, cls, sign;
    var abs = Math.abs(t.amount);
    if (t.type === 'transfer') {
      icon = '⇄';
      title = t.memo || '이체';
      sub = accName(t.accountId) + ' → ' + accName(t.toAccountId);
      cls = 'tr';
      sign = '';
      if (perspectiveAcc) {
        if (t.toAccountId === perspectiveAcc) { cls = 'inc'; sign = '+'; } else { cls = 'exp'; sign = '-'; }
      }
    } else {
      icon = catIcon(t.categoryId);
      title = t.memo || catLabel(t.categoryId);
      sub = catLabel(t.categoryId) + ' · ' + accName(t.accountId);
      cls = t.type === 'income' ? 'inc' : 'exp';
      var positive = t.type === 'income' ? t.amount >= 0 : t.amount < 0;
      sign = positive ? '+' : '-';
      if (t.amount < 0) sub += ' · 취소';
    }
    if (t.time) sub += ' · ' + t.time;
    return '<button class="tx" data-act="editTx" data-id="' + t.id + '"><span class="tx-ic">' + icon + '</span>' +
      '<span class="tx-main"><span class="tx-title">' + esc(title) + '</span><span class="tx-sub">' + esc(sub) + '</span></span>' +
      '<span class="tx-amt ' + cls + '">' + sign + won(abs) + '</span></button>';
  }
  function renderLedger(v) {
    var P = viewPeriod();
    var txs = txInRange(P.start, P.end).sort(txSort);
    var inc = 0, exp = 0;
    txs.forEach(function (t) { if (t.type === 'income') inc += t.amount; else if (t.type === 'expense') exp += t.amount; });
    var h = periodNav(P, true);
    h += '<div class="sum3 card"><div><span>수입</span><b class="inc">' + won(inc) + '</b></div><div><span>지출</span><b class="exp">' + won(exp) + '</b></div><div><span>합계</span><b>' + won(inc - exp) + '</b></div></div>';
    if (dataBroken) h += '<div class="card warn-card">저장된 데이터를 읽지 못했어요. <b>설정 → 백업 파일로 복원</b>을 해 주세요. 복원하기 전까지는 저장되지 않아요.</div>';
    if (pendingItems.length) h += '<button class="pending-banner" data-act="openPending">📩 자동 인식된 내역 <b>' + pendingItems.length + '건</b> 확인하기<span>›</span></button>';
    if (!DB.settings.welcomeDone) {
      h += '<div class="card welcome"><h3>👋 처음 오셨네요</h3><ol>' +
        '<li>쓰는 은행·카드를 자산으로 추가해요 <button class="mini" data-act="addAccount">자산 추가</button></li>' +
        '<li>문자·알림 읽기를 허용해요 <button class="mini" data-act="goAuto">자동 인식 설정</button></li>' +
        '<li>결제하면 위에 “자동 인식된 내역”이 생겨요. 확인하고 <b>등록</b>만 누르면 끝!</li></ol>' +
        '<button class="link" data-act="welcomeDone">이 안내 닫기</button></div>';
    }
    if (!txs.length) {
      h += '<div class="empty">이 기간에 내역이 없어요.<br>오른쪽 아래 <b>＋</b> 버튼으로 추가해 보세요.</div>';
    } else {
      var byDay = {}, days = [];
      txs.forEach(function (t) { if (!byDay[t.date]) { byDay[t.date] = []; days.push(t.date); } byDay[t.date].push(t); });
      days.forEach(function (d) {
        var list = byDay[d], net = 0;
        list.forEach(function (t) { if (t.type === 'income') net += t.amount; else if (t.type === 'expense') net -= t.amount; });
        var dd = parseYmd(d);
        h += '<div class="day card"><div class="day-head"><span>' + dd.getDate() + '일 <small class="wd' + dd.getDay() + '">' + WEEK[dd.getDay()] + '요일</small></span>' +
          '<span class="' + (net < 0 ? 'exp' : net > 0 ? 'inc' : '') + '">' + (net > 0 ? '+' : '') + won(net) + '</span></div>' +
          list.map(function (t) { return txRowHtml(t); }).join('') + '</div>';
      });
    }
    v.innerHTML = h;
  }

  // ---------- 자산 ----------
  function renderAssets(v) {
    var bal = computeBalances();
    var assets = 0, debts = 0;
    DB.accounts.forEach(function (a) {
      if (a.hidden) return;
      var b = bal[a.id] || 0;
      if (groupOf(a.group).liability) debts += b; else assets += b;
    });
    var now = new Date(), y = now.getFullYear(), m = now.getMonth() + 1;
    var prev = nextYM(y, m, -1);
    var h = '<div class="card net"><span>순자산</span><b>' + won(assets + debts) + '원</b>' +
      '<div class="net-sub"><span>자산 <b class="inc">' + won(assets) + '</b></span><span>부채 <b class="exp">' + won(debts) + '</b></span></div></div>' +
      '<div class="btn-row"><button class="btn" data-act="addAccount">＋ 자산 추가</button><button class="btn" data-act="transfer">⇄ 이체하기</button></div>';
    var hiddenCount = DB.accounts.filter(function (a) { return a.hidden; }).length;
    GROUPS.forEach(function (g) {
      var list = sortedAccounts(showHidden).filter(function (a) { return a.group === g.id; });
      if (!list.length) return;
      var sub = 0; list.forEach(function (a) { if (!a.hidden) sub += bal[a.id] || 0; });
      h += '<div class="card grp"><div class="grp-head"><span>' + g.icon + ' ' + g.name + '</span><span class="' + (sub < 0 ? 'exp' : '') + '">' + won(sub) + '</span></div>';
      list.forEach(function (a) {
        var b = bal[a.id] || 0;
        h += '<button class="acc' + (a.hidden ? ' hidden-acc' : '') + '" data-act="accDetail" data-id="' + a.id + '"><span class="acc-name">' + esc(a.name) + (a.hidden ? ' <small>(숨김)</small>' : '') + '</span>' +
          '<span class="acc-bal ' + (b < 0 ? 'exp' : '') + '">' + won(b) + '</span></button>';
        if (a.group === 'card' && a.perfTarget > 0) {
          var used = cardUsage(a.id, y, m), last = cardUsage(a.id, prev.y, prev.m);
          var pct = Math.min(100, Math.round(used / a.perfTarget * 100));
          h += '<div class="perf"><div class="perf-t"><span>이번 달 실적 ' + won(used) + ' / ' + won(a.perfTarget) + '</span><span>' +
            (used >= a.perfTarget ? '<b class="ok">달성 ✓</b>' : won(a.perfTarget - used) + ' 남음') + '</span></div>' +
            '<div class="bar"><i style="width:' + pct + '%"></i></div>' +
            '<small class="muted">지난달 ' + won(last) + (last >= a.perfTarget ? ' (달성)' : ' (미달)') + '</small></div>';
        }
      });
      h += '</div>';
    });
    if (hiddenCount) h += '<button class="link center" data-act="toggleHidden">' + (showHidden ? '숨긴 자산 감추기' : '숨긴 자산 ' + hiddenCount + '개 보기') + '</button>';
    v.innerHTML = h;
  }

  // ---------- 통계·예산 ----------
  function renderStats(v) {
    var P = viewPeriod();
    var txs = txInRange(P.start, P.end).filter(function (t) { return t.type === statsKind; });
    var total = 0, groups = {};
    txs.forEach(function (t) {
      total += t.amount;
      var top = catTop(t.categoryId);
      var tid = top ? top.id : '_none';
      var g = groups[tid] || (groups[tid] = { id: tid, sum: 0, subs: {} });
      g.sum += t.amount;
      var c = catById(t.categoryId);
      var sid = c && c.parentId ? c.id : '_self';
      g.subs[sid] = (g.subs[sid] || 0) + t.amount;
    });
    var rows = Object.keys(groups).map(function (k) { return groups[k]; }).sort(function (a, b) { return b.sum - a.sum; });
    var max = rows.length ? Math.max.apply(null, rows.map(function (r) { return Math.abs(r.sum); })) : 1;
    var h = periodNav(P, false);
    h += '<div class="seg wide" data-act-seg="statsKind"><button data-act="statsKind" data-v="expense" class="' + (statsKind === 'expense' ? 'on' : '') + '">지출</button>' +
      '<button data-act="statsKind" data-v="income" class="' + (statsKind === 'income' ? 'on' : '') + '">수입</button></div>';
    h += '<div class="card"><div class="stat-total"><span>' + (statsKind === 'expense' ? '총 지출' : '총 수입') + '</span><b class="' + (statsKind === 'expense' ? 'exp' : 'inc') + '">' + won(total) + '원</b></div>';
    if (!rows.length) h += '<div class="empty small">이 기간에 ' + TYPE_NAME[statsKind] + ' 내역이 없어요</div>';
    rows.forEach(function (r) {
      var top = catById(r.id);
      var name = top ? top.name : '미분류', icon = top ? (top.icon || '📁') : '❔';
      var pct = total ? Math.round(r.sum / total * 100) : 0;
      var open = !!statsOpen[r.id];
      h += '<button class="srow" data-act="toggleCat" data-id="' + r.id + '"><span class="s-ic">' + icon + '</span><span class="s-main"><span class="s-name">' + esc(name) +
        ' <small>' + pct + '%</small></span><span class="bar"><i style="width:' + Math.max(2, Math.round(Math.abs(r.sum) / max * 100)) + '%"></i></span></span><span class="s-amt">' + won(r.sum) + '</span></button>';
      if (open && r.id !== '_none') {
        var subs = Object.keys(r.subs).map(function (k) { return { id: k, sum: r.subs[k] }; }).sort(function (a, b) { return b.sum - a.sum; });
        h += '<div class="subrows">' + subs.map(function (s) {
          var c = catById(s.id);
          return '<div class="subrow"><span>' + esc(s.id === '_self' ? name + ' (소분류 없음)' : (c ? c.name : '?')) + '</span><span>' + won(s.sum) + '</span></div>';
        }).join('') + '</div>';
      }
    });
    h += '</div>';

    if (statsKind === 'expense') {
      var bt = budgetTotal(P.key);
      h += '<div class="card"><div class="card-head"><h3>예산</h3><button class="mini" data-act="budgetEdit">예산 설정</button></div>';
      if (bt > 0) {
        var pctT = Math.round(total / bt * 100);
        h += '<div class="budget"><div class="b-t"><span>전체 ' + won(total) + ' / ' + won(bt) + '</span><b class="' + (total > bt ? 'exp' : '') + '">' +
          (total > bt ? won(total - bt) + ' 초과' : won(bt - total) + ' 남음') + '</b></div>' +
          '<div class="bar big' + (pctT > 100 ? ' over' : pctT > 85 ? ' warn' : '') + '"><i style="width:' + Math.min(100, pctT) + '%"></i></div>' + daysLeftHint(P, bt - total) + '</div>';
      } else {
        h += '<p class="muted">아직 예산이 없어요. <b>예산 설정</b>에서 한 달 예산을 정해 보세요.</p>';
      }
      topCats('expense').forEach(function (c) {
        var b = budgetCat(c.id, P.key);
        if (!(b > 0)) return;
        var used = groups[c.id] ? groups[c.id].sum : 0;
        var p = Math.round(used / b * 100);
        h += '<div class="budget"><div class="b-t"><span>' + (c.icon || '') + ' ' + esc(c.name) + ' ' + won(used) + ' / ' + won(b) + '</span><b class="' + (used > b ? 'exp' : '') + '">' +
          (used > b ? won(used - b) + ' 초과' : won(b - used) + ' 남음') + '</b></div><div class="bar' + (p > 100 ? ' over' : p > 85 ? ' warn' : '') + '"><i style="width:' + Math.min(100, p) + '%"></i></div></div>';
      });
      h += '</div>';
    }

    // 6개월 추이
    var trend = [];
    for (var k = -5; k <= 0; k++) {
      var Pk = viewPeriod(viewOffset + k), s = 0;
      txInRange(Pk.start, Pk.end).forEach(function (t) { if (t.type === statsKind) s += t.amount; });
      trend.push({ label: Pk.m + '월', sum: s });
    }
    var tmax = Math.max.apply(null, trend.map(function (t) { return Math.abs(t.sum); }).concat([1]));
    h += '<div class="card"><h3>최근 6개월 ' + TYPE_NAME[statsKind] + '</h3><div class="trend">' + trend.map(function (t, i) {
      return '<div class="tcol' + (i === 5 ? ' cur' : '') + '"><span class="tv">' + shortWon(t.sum) + '</span><span class="tb"><i style="height:' + Math.round(Math.abs(t.sum) / tmax * 100) + '%"></i></span><span class="tl">' + t.label + '</span></div>';
    }).join('') + '</div></div>';
    v.innerHTML = h;
  }
  function shortWon(n) {
    var a = Math.abs(n);
    if (a >= 100000000) return (n / 100000000).toFixed(1).replace(/\.0$/, '') + '억';
    if (a >= 10000) return Math.round(n / 10000) + '만';
    return won(n);
  }
  function daysLeftHint(P, remain) {
    var t = today();
    if (t < P.start || t > P.end) return '';
    var left = Math.round((parseYmd(P.end) - parseYmd(t)) / 86400000) + 1;
    if (remain <= 0) return '<small class="muted">남은 ' + left + '일</small>';
    return '<small class="muted">남은 ' + left + '일 · 하루 ' + won(Math.floor(remain / left)) + '원 쓸 수 있어요</small>';
  }

  // ---------- 설정 ----------
  function renderSettings(v) {
    var S = DB.settings;
    var smsOk = !!nativeCall('hasSmsPermission');
    var notiOk = !!nativeCall('isNotiAccessEnabled');
    var folder = nativeCall('getBackupFolderName') || '';
    var dayOpts = '';
    for (var i = 1; i <= 28; i++) dayOpts += '<option value="' + i + '"' + (S.monthStartDay == i ? ' selected' : '') + '>매달 ' + i + '일</option>';
    var cur = viewPeriod(0);
    var h = '<h1 class="page-title">설정</h1>';
    h += '<div class="card set"><h3>📅 한 달 기간</h3>' +
      '<label class="set-row"><span>월 시작일</span><select data-set="monthStartDay">' + dayOpts + '</select></label>' +
      '<label class="set-row"><span>시작일이 주말이면</span><select data-set="weekendAdjust">' +
      '<option value="none"' + (S.weekendAdjust === 'none' ? ' selected' : '') + '>그대로</option>' +
      '<option value="before"' + (S.weekendAdjust === 'before' ? ' selected' : '') + '>앞 금요일로 당기기</option>' +
      '<option value="after"' + (S.weekendAdjust === 'after' ? ' selected' : '') + '>다음 월요일로 미루기</option></select></label>' +
      (S.monthStartDay > 1 ? '<label class="set-row"><span>기간 이름</span><select data-set="monthLabel">' +
        '<option value="start"' + (S.monthLabel !== 'end' ? ' selected' : '') + '>시작하는 달 기준</option>' +
        '<option value="end"' + (S.monthLabel === 'end' ? ' selected' : '') + '>끝나는 달 기준</option></select></label>' : '') +
      '<p class="hint">지금 기간: ' + cur.label + ' = ' + md(cur.start) + ' ~ ' + md(cur.end) + '</p></div>';

    h += '<div class="card set"><h3>🗂️ 분류</h3>' +
      '<button class="set-btn" data-act="catManage" data-kind="expense">지출 분류 관리 (대분류·소분류)<span>›</span></button>' +
      '<button class="set-btn" data-act="catManage" data-kind="income">수입 분류 관리<span>›</span></button></div>';

    h += '<div class="card set" id="autoSec"><h3>📩 자동 인식</h3>' +
      '<div class="set-row"><span>문자 읽기<small>카드·은행 문자</small></span>' + (smsOk ? '<b class="ok">켜짐 ✓</b>' : '<button class="mini primary" data-act="smsPerm">허용하기</button>') + '</div>' +
      '<div class="set-row"><span>알림 읽기<small>카카오톡 알림톡·은행 앱·장문 문자</small></span>' + (notiOk ? '<b class="ok">켜짐 ✓</b>' : '<button class="mini primary" data-act="notiPerm">설정 열기</button>') + '</div>' +
      (!notiOk || !smsOk ? '<p class="hint">설정 화면에서 스위치가 회색으로 막혀 있으면, <b>앱 정보 → 오른쪽 위 ⋮ → 제한된 설정 허용</b>을 먼저 눌러 주세요. <button class="link" data-act="appDetails">앱 정보 열기</button></p>' : '') +
      '<button class="set-btn" data-act="importSms">최근 문자 불러오기<span>›</span></button>' +
      '<button class="set-btn" data-act="pasteSms">문자 직접 붙여넣기<span>›</span></button>' +
      '<button class="set-btn" data-act="rules">배운 규칙 보기 (가맹점→분류, 카드→자산)<span>›</span></button></div>';

    h += '<div class="card set"><h3>💾 백업·복원</h3>' +
      '<button class="set-btn" data-act="backupSave">휴대폰에 백업 파일 저장<span>›</span></button>' +
      '<button class="set-btn" data-act="backupMail">이메일로 백업 보내기<span>›</span></button>' +
      '<button class="set-btn" data-act="backupRestore">백업 파일로 복원<span>›</span></button>' +
      '<div class="set-row"><span>자동 백업 폴더<small>' + (folder ? esc(folder) + ' · 마지막 ' + (S.lastAutoBackup || '아직 없음') : '정하면 하루 한 번 자동 저장돼요') + '</small></span><button class="mini" data-act="backupFolder">' + (folder ? '바꾸기' : '폴더 고르기') + '</button></div>' +
      '<button class="set-btn" data-act="csv">엑셀에서 열 수 있게 내보내기 (CSV)<span>›</span></button></div>';

    h += '<div class="card set"><h3>ℹ️ 앱 정보</h3>' +
      '<div class="set-row"><span>버전</span><span class="muted">' + esc(nativeCall('getAppVersion') || '') + '</span></div>' +
      '<div class="set-row"><span>내역 / 자산 / 분류</span><span class="muted">' + DB.transactions.length + ' / ' + DB.accounts.length + ' / ' + DB.categories.length + '</span></div>' +
      '<button class="set-btn danger-text" data-act="wipe">모든 데이터 지우기<span>›</span></button></div>';
    v.innerHTML = h;
    $$('[data-set]', v).forEach(function (sel) {
      sel.onchange = function () {
        var k = sel.getAttribute('data-set');
        DB.settings[k] = k === 'monthStartDay' ? parseInt(sel.value, 10) : sel.value;
        viewOffset = 0;
        save();
        render();
      };
    });
  }

  // ================= 화면 버튼 동작 =================
  var VIEW_ACTS = {
    prevP: function () { viewOffset--; render(); },
    nextP: function () { viewOffset++; render(); },
    search: function () { openSearch(); },
    openPending: function () { openPendingSheet(); },
    editTx: function (t) { var tx = DB.transactions.filter(function (x) { return x.id === t.getAttribute('data-id'); })[0]; if (tx) openTxForm(tx); },
    addAccount: function () { openAccountForm(null); },
    goAuto: function () { setTab('settings'); setTimeout(function () { var el = $('#autoSec'); if (el) el.scrollIntoView({ behavior: 'smooth' }); }, 50); },
    welcomeDone: function () { DB.settings.welcomeDone = true; save(); render(); },
    transfer: function () { openTxForm(null, { type: 'transfer' }); },
    accDetail: function (t) { openAccountDetail(t.getAttribute('data-id')); },
    toggleHidden: function () { showHidden = !showHidden; render(); },
    statsKind: function (t) { statsKind = t.getAttribute('data-v'); render(); },
    toggleCat: function (t) { var id = t.getAttribute('data-id'); statsOpen[id] = !statsOpen[id]; render(); },
    budgetEdit: function () { openBudgetForm(); },
    catManage: function (t) { openCategoryManager(t.getAttribute('data-kind')); },
    smsPerm: function () {
      onceNative('smsPermission', function (d) {
        if (d.granted) { toast('문자 읽기를 켰어요'); importRecent(30, true); }
        else confirmBox('문자 권한이 허용되지 않았어요.\n허용 버튼이 안 보이면 앱 정보 → ⋮ → “제한된 설정 허용”을 누른 뒤, 권한 → SMS를 허용해 주세요.', '앱 정보 열기').then(function (ok) { if (ok) nativeCall('openAppDetails'); });
        render();
      });
      nativeCall('requestSmsPermission');
    },
    notiPerm: function () {
      confirmBox('다음 화면의 목록에서 “가계부”를 켜 주세요.\n\n결제·입출금처럼 금액이 있는 알림만 가계부 안에 담아 두고, 휴대폰 밖으로는 보내지 않아요.', '설정 열기').then(function (ok) {
        if (ok) nativeCall('openNotiAccessSettings');
      });
    },
    appDetails: function () { nativeCall('openAppDetails'); },
    importSms: function () {
      if (!nativeCall('hasSmsPermission')) { toast('먼저 문자 읽기를 허용해 주세요'); return; }
      choiceBox('얼마 동안의 문자를 불러올까요?', [{ label: '최근 7일', value: 7 }, { label: '최근 30일', value: 30 }, { label: '최근 90일', value: 90 }]).then(function (d) {
        if (d) importRecent(d, false);
      });
    },
    pasteSms: function () { pasteMessage(); },
    rules: function () { openRulesSheet(); },
    backupSave: function () {
      onceNative('saveFile', function (d) { toast(d.ok ? '백업 파일을 저장했어요' : (d.msg || '저장을 취소했어요')); });
      nativeCall('saveFile', JSON.stringify(DB), backupName(), 'application/json');
    },
    backupMail: function () {
      nativeCall('shareFile', JSON.stringify(DB), backupName(), 'application/json', '가계부 백업 ' + today());
    },
    backupRestore: function () { restoreFlow(); },
    backupFolder: function () {
      onceNative('backupFolder', function (d) {
        if (d.ok) { toast('자동 백업 폴더를 정했어요'); maybeAutoBackup(true); }
        else if (d.msg) toast(d.msg);
        render();
      });
      nativeCall('chooseBackupFolder');
    },
    csv: function () {
      choiceBox('어느 기간을 내보낼까요?', [{ label: '지금 보는 달', value: 'month' }, { label: '올해', value: 'year' }, { label: '전체', value: 'all' }]).then(function (r) {
        if (r) exportCsv(r);
      });
    },
    wipe: function () {
      promptBox('모든 데이터 지우기', '', { hint: '내역·자산·분류·예산이 모두 지워지고 되돌릴 수 없어요. 계속하려면 “지우기”라고 써 주세요.', ok: '지우기' }).then(function (v) {
        if (v == null) return;
        if (v.trim() !== '지우기') { toast('“지우기”라고 써야 지워져요'); return; }
        DB = defaultDB(); dataBroken = false; save(true); pendingItems = []; localPending = []; loadPending(); setTab('ledger'); toast('모두 지웠어요');
      });
    }
  };
  function backupName() { return 'gagyebu-backup-' + today().replace(/-/g, '') + '.json'; }

  function importRecent(days, quiet) {
    var r = {};
    try { r = JSON.parse(nativeCall('readRecentSms', days) || '{}'); } catch (e) { r = {}; }
    loadPending();
    render();
    if (r.error) { if (!quiet) toast(r.error); return; }
    if (pendingItems.length) { toast('금융 문자 ' + (r.added || 0) + '건을 찾았어요'); openPendingSheet(); }
    else if (!quiet) toast('새로 찾은 금융 문자가 없어요');
  }
  function pasteMessage() {
    promptBox('문자 붙여넣기', '', { multiline: true, placeholder: '카드·은행 문자 내용을 여기에 붙여넣어 주세요', ok: '인식하기' }).then(function (text) {
      if (!text || !text.trim()) return;
      var p = window.FinParser.parse(text, Date.now(), '');
      if (!p.amount) { toast(p.reason || '금액을 찾지 못했어요. 직접 입력해 주세요'); }
      var item = { id: 'local-' + uid(), local: true, source: 'paste', sender: '', body: text, ts: Date.now(), p: p, s: suggestFor(p, text.replace(/\s+/g, ' ')) };
      item.dup = isLikelyRecorded(item);
      localPending.push(item);
      pendingItems.push(item);
      updateBadge();
      openPendingSheet();
    });
  }
  function restoreFlow() {
    onceNative('openFile', function (d) {
      if (!d.ok) { if (d.msg) toast(d.msg); return; }
      var obj = null;
      try { obj = JSON.parse(d.text); } catch (e) { obj = null; }
      if (!validBackup(obj)) { toast('가계부 백업 파일이 아니에요'); return; }
      confirmBox('백업 파일로 복원할까요?\n내역 ' + obj.transactions.length + '건, 자산 ' + obj.accounts.length + '개\n\n지금 휴대폰에 있는 데이터는 이 백업으로 바뀌어요.', '복원하기', true).then(function (ok) {
        if (!ok) return;
        DB = migrate(obj); dataBroken = false; save(true); pendingItems = []; loadPending(); render(); toast('복원했어요');
      });
    });
    nativeCall('openFile');
  }
  function maybeAutoBackup(force) {
    if (!IS_APP || dataBroken) return;
    var folder = nativeCall('getBackupFolderName') || '';
    if (!folder) return;
    var t = today();
    if (!force && (DB.settings.lastAutoBackup === t || !DB.transactions.length)) return;
    var prevLast = DB.settings.lastAutoBackup;
    DB.settings.lastAutoBackup = t;
    var r = nativeCall('autoBackup', JSON.stringify(DB), 'gagyebu-auto-' + t.replace(/-/g, '') + '.json');
    if (r === 'ok') save();
    else { DB.settings.lastAutoBackup = prevLast; if (force) toast('자동 백업 실패: ' + (r || '알 수 없는 오류')); }
  }
  function csvCell(v) { var s = String(v == null ? '' : v); return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }
  function exportCsv(range) {
    var list, name;
    if (range === 'month') { var P = viewPeriod(); list = txInRange(P.start, P.end); name = P.key; }
    else if (range === 'year') { var y = new Date().getFullYear(); list = txInRange(y + '-01-01', y + '-12-31'); name = String(y); }
    else { list = DB.transactions.slice(); name = '전체'; }
    list.sort(function (a, b) { return -txSort(a, b); });
    var rows = [['날짜', '시간', '구분', '대분류', '소분류', '금액', '자산', '받는 자산', '내용']];
    list.forEach(function (t) {
      var c = catById(t.categoryId), top = c ? (c.parentId ? catById(c.parentId) : c) : null, sub = c && c.parentId ? c : null;
      rows.push([t.date, t.time || '', TYPE_NAME[t.type] || t.type, top ? top.name : '', sub ? sub.name : '', t.amount, accName(t.accountId), t.type === 'transfer' ? accName(t.toAccountId) : '', t.memo || '']);
    });
    var csv = '\ufeff' + rows.map(function (r) { return r.map(csvCell).join(','); }).join('\r\n');
    onceNative('saveFile', function (d) { toast(d.ok ? 'CSV 파일을 저장했어요' : (d.msg || '저장을 취소했어요')); });
    nativeCall('saveFile', csv, 'gagyebu-' + name + '.csv', 'text/csv');
  }

  // ================= 내역 입력 =================
  function openTxForm(tx, preset) {
    var isNew = !tx;
    var lastAcc = DB.settings.lastAcc || {};
    var f;
    if (tx) {
      f = Object.assign({}, tx);
      f.cancel = tx.amount < 0;
      f.amount = Math.abs(tx.amount);
    } else {
      var n = new Date();
      f = Object.assign({ type: 'expense', amount: '', cancel: false, date: today(), time: hm(n), accountId: '', toAccountId: '', categoryId: '', memo: '' }, preset || {});
      if (!f.accountId) f.accountId = (accById(lastAcc[f.type]) && lastAcc[f.type]) || (sortedAccounts()[0] || {}).id || '';
    }
    openSheet({
      title: isNew ? '내역 추가' : '내역 수정', full: true,
      render: function (api) {
        function collect() {
          var b = api.body;
          var amt = $('#f-amt', b); if (amt) f.amount = num(amt.value);
          var c = $('#f-cancel', b); f.cancel = c ? c.checked : false;
          var d = $('#f-date', b); if (d) f.date = d.value || today();
          var tm = $('#f-time', b); if (tm) f.time = tm.value;
          var a = $('#f-acc', b); if (a) f.accountId = a.value;
          var to = $('#f-to', b); if (to) f.toAccountId = to.value;
          var m = $('#f-memo', b); if (m) f.memo = m.value;
        }
        function draw() {
          var kind = f.type;
          var accLabel = kind === 'income' ? '입금 자산' : kind === 'transfer' ? '보내는 자산' : '결제 수단 (자산)';
          var h = '<div class="seg wide">' + ['expense', 'income', 'transfer'].map(function (k) {
            return '<button data-act="type" data-v="' + k + '" class="' + (f.type === k ? 'on ' + k : '') + '">' + TYPE_NAME[k] + '</button>';
          }).join('') + '</div>';
          h += '<label class="fld"><span>금액</span><div class="amt-row"><input id="f-amt" class="inp big" inputmode="numeric" placeholder="0" value="' + (f.amount ? won(f.amount) : '') + '"><span class="unit">원</span>' +
            '<button class="icon-btn calc" data-act="calc" aria-label="계산기">🧮</button></div></label>';
          if (kind !== 'transfer') h += '<label class="chk"><input type="checkbox" id="f-cancel"' + (f.cancel ? ' checked' : '') + '> 취소·환불 (' + (kind === 'expense' ? '지출에서 빼요' : '수입에서 빼요') + ')</label>';
          h += '<div class="row2"><label class="fld"><span>날짜</span><input type="date" id="f-date" class="inp" value="' + esc(f.date) + '"></label>' +
            '<label class="fld"><span>시간</span><input type="time" id="f-time" class="inp" value="' + esc(f.time || '') + '"></label></div>';
          h += '<label class="fld"><span>' + accLabel + '</span><select id="f-acc" class="inp">' + accOptions(f.accountId, '자산을 골라 주세요') + '</select></label>';
          if (kind === 'transfer') h += '<label class="fld"><span>받는 자산</span><select id="f-to" class="inp">' + accOptions(f.toAccountId, '받는 자산을 골라 주세요') + '</select></label>';
          if (kind !== 'transfer') {
            var top = catTop(f.categoryId);
            if (top && top.kind !== kind) { top = null; f.categoryId = ''; }
            h += '<div class="fld"><span>분류</span><div class="chips">' + topCats(kind).map(function (c) {
              return '<button class="chip' + (top && top.id === c.id ? ' on' : '') + '" data-act="cat" data-id="' + c.id + '">' + (c.icon || '') + ' ' + esc(c.name) + '</button>';
            }).join('') + '</div>';
            if (top) {
              var subs = subCats(top.id);
              if (subs.length) h += '<div class="chips sub">' + subs.map(function (c) {
                return '<button class="chip small' + (f.categoryId === c.id ? ' on' : '') + '" data-act="sub" data-id="' + c.id + '">' + esc(c.name) + '</button>';
              }).join('') + '</div>';
            }
            h += '</div>';
          }
          h += '<label class="fld"><span>내용</span><input id="f-memo" class="inp" placeholder="예: 점심, 스타벅스" value="' + esc(f.memo || '') + '"></label>';
          h += '<div class="form-btns">' + (isNew ? '' : '<button class="btn danger-ghost" data-act="del">삭제</button><button class="btn" data-act="copy">복사</button>') +
            '<button class="btn primary grow" data-act="save">저장</button></div>';
          api.body.innerHTML = h;
          var amt = $('#f-amt', api.body);
          amt.oninput = function () {
            var d = amt.value.replace(/[^\d]/g, '').replace(/^0+(?=\d)/, '');
            amt.value = d ? Number(d).toLocaleString('ko-KR') : '';
          };
          if (isNew && !f.amount) setTimeout(function () { try { amt.focus(); } catch (e) { /* 무시 */ } }, 280);
        }
        delegate(api.body, {
          type: function (t) { collect(); f.type = t.getAttribute('data-v'); if (isNew && !tx) { var la = DB.settings.lastAcc[f.type]; if (la && accById(la) && !f.accountId) f.accountId = la; } draw(); },
          cat: function (t) { collect(); var id = t.getAttribute('data-id'); var cur = catTop(f.categoryId); f.categoryId = (cur && cur.id === id && f.categoryId === id) ? '' : id; draw(); },
          sub: function (t) { collect(); var id = t.getAttribute('data-id'); f.categoryId = f.categoryId === id ? (catTop(id) || {}).id : id; draw(); },
          calc: function () { collect(); openCalc(f.amount, function (v) { f.amount = Math.abs(Math.round(v)); draw(); }); },
          del: function () {
            confirmBox('이 내역을 삭제할까요?', '삭제', true).then(function (ok) {
              if (!ok) return;
              DB.transactions = DB.transactions.filter(function (x) { return x.id !== tx.id; });
              save(); api.close(); render(); toast('삭제했어요');
            });
          },
          copy: function () {
            collect();
            var copy = Object.assign({}, f, { id: undefined, date: today(), time: hm(new Date()) });
            delete copy.id; delete copy.srcHash; delete copy.source; delete copy.created;
            api.close();
            setTimeout(function () { openTxForm(null, copy); }, 230);
          },
          save: function () {
            collect();
            var amt = Math.abs(num(f.amount));
            if (!amt) { toast('금액을 넣어 주세요'); return; }
            if (!f.accountId || !accById(f.accountId)) { toast('자산을 골라 주세요'); return; }
            if (f.type === 'transfer' && (!f.toAccountId || f.toAccountId === f.accountId)) { toast('받는 자산을 다르게 골라 주세요'); return; }
            var rec = {
              id: tx ? tx.id : uid(), type: f.type, amount: (f.cancel && f.type !== 'transfer') ? -amt : amt,
              date: f.date || today(), time: f.time || '', accountId: f.accountId,
              toAccountId: f.type === 'transfer' ? f.toAccountId : '', categoryId: f.type === 'transfer' ? '' : (f.categoryId || ''),
              memo: (f.memo || '').trim(), source: tx ? (tx.source || 'manual') : 'manual', srcHash: tx ? tx.srcHash : undefined,
              created: tx ? (tx.created || Date.now()) : Date.now()
            };
            if (!rec.srcHash) delete rec.srcHash;
            if (tx) DB.transactions = DB.transactions.map(function (x) { return x.id === tx.id ? rec : x; });
            else DB.transactions.push(rec);
            DB.settings.lastAcc[f.type] = f.accountId;
            save(); api.close(); render(); toast('저장했어요');
          }
        });
        draw();
      }
    });
  }

  // ---------- 계산기 ----------
  function calcEval(expr) {
    var tokens = String(expr).replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').match(/\d+(\.\d+)?|[+\-*/]/g);
    if (!tokens) return NaN;
    var out = [], ops = [], prec = { '+': 1, '-': 1, '*': 2, '/': 2 };
    var expectNum = true;
    for (var i = 0; i < tokens.length; i++) {
      var tk = tokens[i];
      if (/\d/.test(tk)) { out.push(parseFloat(tk)); expectNum = false; }
      else {
        if (expectNum) { if (tk === '-') { out.push(0); } else continue; }
        while (ops.length && prec[ops[ops.length - 1]] >= prec[tk]) out.push(ops.pop());
        ops.push(tk); expectNum = true;
      }
    }
    if (expectNum && ops.length) ops.pop();
    while (ops.length) out.push(ops.pop());
    var st = [];
    for (var j = 0; j < out.length; j++) {
      var x = out[j];
      if (typeof x === 'number') st.push(x);
      else {
        var b = st.pop(), a = st.pop();
        if (a === undefined || b === undefined) return NaN;
        st.push(x === '+' ? a + b : x === '-' ? a - b : x === '*' ? a * b : (b === 0 ? NaN : a / b));
      }
    }
    return st.length === 1 ? st[0] : NaN;
  }
  function openCalc(initial, onDone) {
    var expr = initial ? String(initial) : '';
    openSheet({
      title: '계산기',
      render: function (api) {
        function show() {
          var r = calcEval(expr);
          $('.calc-expr', api.body).textContent = expr.replace(/\*/g, '×').replace(/\//g, '÷').replace(/(\d+)/g, function (m) { return Number(m).toLocaleString('ko-KR'); }) || '0';
          $('.calc-res', api.body).textContent = isFinite(r) ? '= ' + won(r) : '';
        }
        var keys = ['C', '⌫', '÷', '×', '7', '8', '9', '−', '4', '5', '6', '+', '1', '2', '3', '=', '00', '0', '입력'];
        api.body.innerHTML = '<div class="calc-disp"><div class="calc-expr"></div><div class="calc-res"></div></div><div class="calc-keys">' +
          keys.map(function (k) { return '<button class="ck' + (/[÷×−+=]/.test(k) ? ' op' : '') + (k === '입력' ? ' ok' : '') + '" data-k="' + k + '">' + k + '</button>'; }).join('') + '</div>';
        api.body.onclick = function (e) {
          var b = e.target.closest('[data-k]');
          if (!b) return;
          var k = b.getAttribute('data-k');
          if (k === 'C') expr = '';
          else if (k === '⌫') expr = expr.slice(0, -1);
          else if (k === '=') { var r = calcEval(expr); if (isFinite(r)) expr = String(Math.round(r)); }
          else if (k === '입력') { var v = calcEval(expr || '0'); if (!isFinite(v)) { toast('식을 확인해 주세요'); return; } onDone(v); api.close(); return; }
          else {
            var op = { '÷': '/', '×': '*', '−': '-', '+': '+' }[k];
            if (op) { if (/[+\-*/]$/.test(expr)) expr = expr.slice(0, -1); if (expr || op === '-') expr += op; }
            else expr += k;
          }
          show();
        };
        show();
      }
    });
  }

  // ---------- 검색 ----------
  function openSearch() {
    openSheet({
      title: '내역 검색', full: true,
      render: function (api) {
        api.body.innerHTML = '<input class="inp" id="q" placeholder="내용, 분류, 자산, 금액으로 찾기"><div id="qres" class="card list"></div>';
        var q = $('#q', api.body), res = $('#qres', api.body);
        function run() {
          var s = q.value.trim().toLowerCase();
          if (!s) { res.innerHTML = '<div class="empty small">찾을 말을 입력해 주세요</div>'; return; }
          var digits = s.replace(/[^\d]/g, '');
          var list = DB.transactions.filter(function (t) {
            var hay = ((t.memo || '') + ' ' + catLabel(t.categoryId) + ' ' + accName(t.accountId) + ' ' + (t.toAccountId ? accName(t.toAccountId) : '')).toLowerCase();
            return hay.indexOf(s) >= 0 || (digits && String(Math.abs(t.amount)).indexOf(digits) >= 0);
          }).sort(txSort).slice(0, 200);
          res.innerHTML = list.length ? list.map(function (t) { return '<div class="sdate">' + t.date + '</div>' + txRowHtml(t); }).join('') : '<div class="empty small">찾은 내역이 없어요</div>';
        }
        q.oninput = run;
        delegate(res, { editTx: function (t) { var tx = DB.transactions.filter(function (x) { return x.id === t.getAttribute('data-id'); })[0]; if (tx) openTxForm(tx); } });
        run();
        setTimeout(function () { try { q.focus(); } catch (e) { /* 무시 */ } }, 250);
      }
    });
  }

  // ================= 자동 인식 확인 화면 =================
  var pendingSheet = null;
  function openPendingSheet() {
    if (pendingSheet) { renderPendingSheet(pendingSheet); return; }
    pendingSheet = openSheet({
      title: '자동 인식 확인', full: true,
      render: function (api) { renderPendingSheet(api); },
      onClose: function () { pendingSheet = null; render(); }
    });
  }
  function pcardHtml(x) {
    var s = x.s, p = x.p;
    var srcName = x.source === 'sms' ? '문자' : x.source === 'paste' ? '붙여넣기' : '알림';
    var when = new Date(x.ts || Date.now());
    var meta = (x.sender && !/^[\d\s+\-]+$/.test(x.sender) ? esc(x.sender) + ' · ' : '') + (when.getMonth() + 1) + '/' + when.getDate() + ' ' + hm(when) +
      (p.inst ? ' · ' + esc(p.inst) + (p.tail ? ' ' + esc(p.tail) : '') : '');
    var warn = [];
    if (x.dup) warn.push('이미 등록된 것 같아요');
    if (p.trade) warn.push('주식 거래 알림이에요 (주식 기능은 다음 버전)');
    if (!p.amount) warn.push(p.reason || '금액을 찾지 못했어요');
    if (!s.accountId) warn.push('자산을 골라 주세요');
    var h = '<div class="pcard card" data-id="' + esc(x.id) + '">' +
      '<div class="pc-head"><span class="badge">' + srcName + '</span><span class="muted">' + meta + '</span></div>' +
      (warn.length ? '<div class="pc-warn">' + warn.map(esc).join(' · ') + '</div>' : '') +
      '<details class="raw"><summary>원문 보기</summary><pre>' + esc(x.body) + '</pre></details>' +
      '<div class="seg small">' + ['expense', 'income', 'transfer'].map(function (k) {
        return '<button data-act="pType" data-v="' + k + '" class="' + (s.type === k ? 'on ' + k : '') + '">' + TYPE_NAME[k] + '</button>';
      }).join('') + '</div>' +
      '<div class="row2"><input class="inp" data-f="amount" inputmode="numeric" value="' + (s.amount ? won(s.amount) : '') + '" placeholder="금액">' +
      (s.type !== 'transfer' ? '<label class="chk small"><input type="checkbox" data-f="cancel"' + (s.cancel ? ' checked' : '') + '> 취소·환불</label>' : '<span></span>') + '</div>' +
      '<div class="row2"><input class="inp" type="date" data-f="date" value="' + esc(s.date) + '"><input class="inp" type="time" data-f="time" value="' + esc(s.time || '') + '"></div>';
    if (s.type === 'transfer') {
      h += '<div class="row2"><select class="inp" data-f="accountId">' + accOptions(s.accountId, '보내는 자산') + '</select>' +
        '<select class="inp" data-f="toAccountId">' + accOptions(s.toAccountId, '받는 자산') + '</select></div>';
    } else {
      h += '<div class="row2"><select class="inp" data-f="accountId">' + accOptions(s.accountId, s.type === 'income' ? '입금 자산' : '결제 자산') + '</select>' +
        '<select class="inp" data-f="categoryId">' + catOptions(s.type, s.categoryId) + '</select></div>';
    }
    h += '<input class="inp" data-f="memo" value="' + esc(s.memo || '') + '" placeholder="내용">' +
      '<div class="pc-actions"><button class="btn" data-act="pIgnore">무시</button><button class="btn primary grow" data-act="pSave">등록</button></div></div>';
    return h;
  }
  function renderPendingSheet(api) {
    var ready = readyPending();
    api.tools.innerHTML = ready.length > 1 ? '<button class="mini primary" data-all>모두 등록 (' + ready.length + ')</button>' : '';
    var allBtn = $('[data-all]', api.tools);
    if (allBtn) allBtn.onclick = function () {
      confirmBox('자산·분류까지 채워진 ' + ready.length + '건을 한 번에 등록할까요?\n(중복 의심이나 빈 칸이 있는 건 남겨 둬요)', '모두 등록').then(function (ok) {
        if (!ok) return;
        var n = 0;
        ready.slice().forEach(function (x) { if (registerPending(x, true)) n++; });
        toast(n + '건 등록했어요');
        afterPendingChange(api);
      });
    };
    var h = '';
    if (!pendingItems.length) {
      h = '<div class="empty">확인할 내역이 없어요 👍<br><small>카드·은행 문자나 알림이 오면 여기에 모여요.</small></div>';
    } else {
      h = '<p class="hint">내용을 확인하고 <b>등록</b>을 누르세요. 한 번 고른 자산·분류는 다음부터 자동으로 골라져요.</p>' + pendingItems.map(pcardHtml).join('');
    }
    h += '<div class="btn-row"><button class="btn" data-act="pPaste">📋 문자 붙여넣기</button></div>';
    api.body.innerHTML = h;
    api.body.oninput = api.body.onchange = function (e) {
      var el = e.target, f = el.getAttribute && el.getAttribute('data-f');
      if (!f) return;
      var card = el.closest('.pcard'); if (!card) return;
      var x = findPending(card.getAttribute('data-id')); if (!x) return;
      x.touched = true;
      if (f === 'amount') {
        var d = el.value.replace(/[^\d]/g, '');
        if (e.type === 'input') el.value = d ? Number(d).toLocaleString('ko-KR') : '';
        x.s.amount = d ? Number(d) : 0;
      } else if (f === 'cancel') x.s.cancel = el.checked;
      else x.s[f] = el.value;
      if (e.type === 'change' && (f === 'accountId' || f === 'toAccountId')) { refreshCard(card, x); renderPendingTools(api); }
    };
    delegate(api.body, {
      pType: function (t) {
        var card = t.closest('.pcard'), x = findPending(card.getAttribute('data-id')); if (!x) return;
        var nt = t.getAttribute('data-v'), s = x.s;
        if (nt === s.type) return;
        x.touched = true;
        if (nt === 'transfer') {
          if (x.p.type === 'income') { s.side = 'to'; s.toAccountId = s.accountId; s.accountId = ''; }
          else { s.side = 'from'; s.toAccountId = ''; }
          s.cancel = false;
        } else if (s.type === 'transfer') {
          if (s.side === 'to') { s.accountId = s.toAccountId; }
          s.toAccountId = ''; s.side = 'from';
          s.categoryId = dictCategory(x.p.merchant || '', nt);
        } else {
          s.categoryId = dictCategory(x.p.merchant || '', nt);
        }
        s.type = nt;
        refreshCard(card, x);
        renderPendingTools(api);
      },
      pSave: function (t) {
        var x = findPending(t.closest('.pcard').getAttribute('data-id')); if (!x) return;
        if (registerPending(x, false)) { toast('등록했어요'); refreshSuggestions(); afterPendingChange(api); }
      },
      pIgnore: function (t) {
        var x = findPending(t.closest('.pcard').getAttribute('data-id')); if (!x) return;
        ignorePending(x); afterPendingChange(api);
      },
      pPaste: function () { pasteMessage(); }
    });
  }
  function readyPending() {
    return pendingItems.filter(function (x) {
      return !x.dup && x.s.amount && x.s.accountId && (x.s.type === 'transfer' ? !!x.s.toAccountId : !!x.s.categoryId);
    });
  }
  function renderPendingTools(api) {
    // 상단 '모두 등록' 개수만 갱신
    var ready = readyPending();
    var b = $('[data-all]', api.tools);
    if (ready.length > 1) {
      if (!b) { renderPendingSheet(api); return; }
      b.textContent = '모두 등록 (' + ready.length + ')';
    } else if (b) b.remove();
  }
  function refreshCard(card, x) {
    var tmp = document.createElement('div');
    tmp.innerHTML = pcardHtml(x);
    var neu = tmp.firstChild;
    var det = $('details', card);
    if (det && det.open) $('details', neu).open = true;
    card.parentNode.replaceChild(neu, card);
  }
  function afterPendingChange(api) {
    pendingItems.forEach(function (x) { x.dup = isLikelyRecorded(x); });
    renderPendingSheet(api);
    updateBadge();
    render();
  }
  function findPending(id) { return pendingItems.filter(function (x) { return x.id === id; })[0]; }

  // ---------- 배운 규칙 ----------
  function openRulesSheet() {
    openSheet({
      title: '배운 규칙', full: true,
      render: function (api) {
        function draw() {
          var M = DB.rules.merchants, A = DB.rules.accounts;
          var seenLabel = {};
          var mk = Object.keys(M).filter(function (k) { var lb = (M[k].label || k) + '|' + JSON.stringify(M[k]); if (seenLabel[lb]) return false; seenLabel[lb] = 1; return true; });
          var h = '<p class="hint">자동 인식 내역을 등록할 때마다 배워요. 잘못 배운 규칙은 지우면 돼요.</p>';
          h += '<div class="card"><h3>가맹점 → 분류</h3>' + (mk.length ? mk.map(function (k) {
            var r = M[k];
            var target = r.type === 'transfer' ? '이체 → ' + accName(r.otherId) : TYPE_NAME[r.type] + ' · ' + catLabel(r.categoryId);
            return '<div class="rule"><span><b>' + esc(r.label || k) + '</b><small>' + esc(target) + '</small></span><button class="mini" data-act="delM" data-k="' + esc(k) + '">지우기</button></div>';
          }).join('') : '<p class="muted">아직 없어요</p>') + '</div>';
          var ak = Object.keys(A);
          h += '<div class="card"><h3>카드·계좌 → 자산</h3>' + (ak.length ? ak.map(function (k) {
            return '<div class="rule"><span><b>' + esc(k.replace('#', ' 끝자리 ')) + '</b><small>' + esc(accName(A[k])) + '</small></span><button class="mini" data-act="delA" data-k="' + esc(k) + '">지우기</button></div>';
          }).join('') : '<p class="muted">아직 없어요</p>') + '</div>';
          api.body.innerHTML = h;
        }
        delegate(api.body, {
          delM: function (t) {
            var k = t.getAttribute('data-k'), r = DB.rules.merchants[k];
            Object.keys(DB.rules.merchants).forEach(function (x) { if (DB.rules.merchants[x] === r || (r && DB.rules.merchants[x].label === r.label)) delete DB.rules.merchants[x]; });
            save(); draw();
          },
          delA: function (t) { delete DB.rules.accounts[t.getAttribute('data-k')]; save(); draw(); }
        });
        draw();
      }
    });
  }

  // ================= 자산 화면들 =================
  function openAccountDetail(id) {
    var a = accById(id);
    if (!a) return;
    openSheet({
      title: a.name, full: true,
      render: function (api) {
        function draw() {
          a = accById(id);
          if (!a) { api.close(); return; }
          api.setTitle(a.name);
          var bal = computeBalances()[a.id] || 0;
          var list = DB.transactions.filter(function (t) { return t.accountId === a.id || t.toAccountId === a.id; }).sort(txSort);
          var h = '<div class="card net"><span>' + groupOf(a.group).icon + ' ' + groupOf(a.group).name + ' 잔액</span><b class="' + (bal < 0 ? 'exp' : '') + '">' + won(bal) + '원</b>' +
            (a.memo ? '<small class="muted">' + esc(a.memo) + '</small>' : '') + '</div>' +
            '<div class="btn-row"><button class="btn" data-act="edit">✏️ 자산 수정</button><button class="btn" data-act="add">＋ 이 자산으로 기록</button></div>';
          h += '<div class="card list">' + (list.length ? list.slice(0, 300).map(function (t) { return '<div class="sdate">' + t.date + '</div>' + txRowHtml(t, a.id); }).join('') : '<div class="empty small">아직 내역이 없어요</div>') + '</div>';
          api.body.innerHTML = h;
        }
        delegate(api.body, {
          edit: function () { openAccountForm(a, draw); },
          add: function () { openTxForm(null, { accountId: a.id, type: groupOf(a.group).liability ? 'expense' : 'expense' }); },
          editTx: function (t) { var tx = DB.transactions.filter(function (x) { return x.id === t.getAttribute('data-id'); })[0]; if (tx) openTxForm(tx); }
        });
        api.opts.onClose = function () { render(); };
        api.redraw = draw;
        draw();
      }
    });
  }
  function openAccountForm(acc, after) {
    var isNew = !acc;
    var bal = acc ? (computeBalances()[acc.id] || 0) : 0;
    var f = acc ? Object.assign({}, acc, { keys: acc.keys.slice() }) : { name: '', group: 'bank', keys: [], perfTarget: 0, memo: '', hidden: false };
    var liability = function () { return groupOf(f.group).liability; };
    var curInput = acc ? (liability() ? -bal : bal) : 0;
    openSheet({
      title: isNew ? '자산 추가' : '자산 수정', full: true,
      render: function (api) {
        function collect() {
          var b = api.body;
          f.name = $('#a-name', b).value.trim();
          f.group = $('#a-group', b).value;
          curInput = num($('#a-bal', b).value);
          var pt = $('#a-perf', b); f.perfTarget = pt ? num(pt.value) : (f.perfTarget || 0);
          f.keys = $('#a-keys', b).value.split(/[,，]/).map(function (s) { return s.trim(); }).filter(Boolean);
          f.memo = $('#a-memo', b).value.trim();
          var hd = $('#a-hidden', b); f.hidden = hd ? hd.checked : false;
        }
        function draw() {
          var h = '';
          if (isNew) h += '<div class="fld"><span>빠른 선택</span><div class="chips">' + PRESETS.map(function (p, i) {
            return '<button class="chip small" data-act="preset" data-i="' + i + '">' + groupOf(p.group).icon + ' ' + esc(p.name) + '</button>';
          }).join('') + '</div></div>';
          h += '<label class="fld"><span>이름</span><input id="a-name" class="inp" value="' + esc(f.name) + '" placeholder="예: 신한카드 Deep, 월급통장"></label>';
          h += '<label class="fld"><span>종류</span><select id="a-group" class="inp">' + GROUPS.map(function (g) {
            return '<option value="' + g.id + '"' + (f.group === g.id ? ' selected' : '') + '>' + g.icon + ' ' + g.name + '</option>';
          }).join('') + '</select></label>';
          h += '<label class="fld"><span>' + (liability() ? '지금 갚아야 할 금액' : '지금 잔액') + '</span><div class="amt-row"><input id="a-bal" class="inp" inputmode="numeric" value="' + (curInput ? won(curInput) : '') + '" placeholder="0"><span class="unit">원</span></div>' +
            '<small class="hint">' + (liability() ? '카드값처럼 나갈 돈이 있으면 적어 주세요. 자산 화면에는 빨간 마이너스로 보여요.' : '지금 통장·지갑에 있는 돈을 적으면, 앞으로 내역에 따라 자동으로 바뀌어요.') + '</small></label>';
          if (f.group === 'card') h += '<label class="fld"><span>한 달 실적 목표 (선택)</span><div class="amt-row"><input id="a-perf" class="inp" inputmode="numeric" value="' + (f.perfTarget ? won(f.perfTarget) : '') + '" placeholder="예: 300,000"><span class="unit">원</span></div>' +
            '<small class="hint">카드 혜택을 받기 위한 전월 실적 기준이에요. 자산 화면에서 이번 달 사용액과 비교해 보여줘요.</small></label>';
          h += '<label class="fld"><span>자동 인식 단어</span><input id="a-keys" class="inp" value="' + esc(f.keys.join(', ')) + '" placeholder="예: 신한카드, 1234">' +
            '<small class="hint">문자에 나오는 기관 이름이나 카드·계좌 끝자리를 쉼표로 적어요. 같은 카드사 카드가 여러 장이면 끝자리로 구분돼요.</small></label>';
          h += '<label class="fld"><span>메모</span><input id="a-memo" class="inp" value="' + esc(f.memo || '') + '"></label>';
          if (!isNew) h += '<label class="chk"><input type="checkbox" id="a-hidden"' + (f.hidden ? ' checked' : '') + '> 숨기기 (목록과 합계에서 빼요)</label>';
          h += '<div class="form-btns">' + (isNew ? '' : '<button class="btn danger-ghost" data-act="del">삭제</button>') + '<button class="btn primary grow" data-act="save">저장</button></div>';
          api.body.innerHTML = h;
          ['#a-bal', '#a-perf'].forEach(function (sel) {
            var el = $(sel, api.body);
            if (el) el.oninput = function () { var neg = /^-/.test(el.value.trim()); var d = el.value.replace(/[^\d]/g, ''); el.value = d ? (neg ? '-' : '') + Number(d).toLocaleString('ko-KR') : (neg ? '-' : ''); };
          });
          $('#a-group', api.body).onchange = function () { collect(); draw(); };
        }
        delegate(api.body, {
          preset: function (t) {
            collect();
            var p = PRESETS[+t.getAttribute('data-i')];
            f.name = p.name; f.group = p.group; f.keys = p.keys.slice();
            draw();
          },
          del: function () {
            var used = DB.transactions.filter(function (t) { return t.accountId === acc.id || t.toAccountId === acc.id; }).length;
            if (used) { confirmBox('이 자산을 쓴 내역이 ' + used + '건 있어서 지울 수 없어요.\n대신 “숨기기”를 켜면 목록과 합계에서 빠져요.', '확인'); return; }
            confirmBox('“' + acc.name + '” 자산을 삭제할까요?', '삭제', true).then(function (ok) {
              if (!ok) return;
              DB.accounts = DB.accounts.filter(function (a) { return a.id !== acc.id; });
              Object.keys(DB.rules.accounts).forEach(function (k) { if (DB.rules.accounts[k] === acc.id) delete DB.rules.accounts[k]; });
              save(); api.close(); closeTopSheet(); render(); toast('삭제했어요');
            });
          },
          save: function () {
            collect();
            if (!f.name) { toast('이름을 넣어 주세요'); return; }
            var target = liability() ? -Math.abs(curInput) : curInput;
            if (isNew) {
              DB.accounts.push({ id: uid(), name: f.name, group: f.group, initial: target, keys: f.keys, perfTarget: f.perfTarget || 0, hidden: false, order: DB.accounts.length, memo: f.memo });
            } else {
              var a = accById(acc.id);
              var curBal = computeBalances()[a.id] || 0;
              a.initial = (Number(a.initial) || 0) + (target - curBal);
              a.name = f.name; a.group = f.group; a.keys = f.keys; a.perfTarget = f.group === 'card' ? (f.perfTarget || 0) : 0; a.memo = f.memo; a.hidden = !!f.hidden;
            }
            save(); api.close(); render(); toast('저장했어요');
            if (after) after();
            refreshSuggestions();
          }
        });
        draw();
      }
    });
  }

  // ================= 예산 =================
  function openBudgetForm() {
    var P = viewPeriod();
    openSheet({
      title: '예산 설정', full: true,
      render: function (api) {
        var T = DB.budgets.total;
        function cell(id, base, month) {
          return '<div class="bud-row"><input class="inp" inputmode="numeric" data-b="' + id + '" data-w="base" value="' + (base ? won(base) : '') + '" placeholder="매달">' +
            '<input class="inp" inputmode="numeric" data-b="' + id + '" data-w="month" value="' + (month != null && month !== '' ? won(month) : '') + '" placeholder="이번 달만"></div>';
        }
        var h = '<p class="hint"><b>매달</b> 칸은 기본 예산이고, <b>이번 달만</b> 칸은 ' + P.label + '(' + md(P.start) + '~' + md(P.end) + ')에만 다르게 쓰고 싶을 때 적어요. 비우면 기본 예산을 써요.</p>';
        h += '<div class="card"><h3>전체 예산</h3><div class="bud-head"><span>매달</span><span>이번 달만</span></div>' + cell('_total', T.base, T.months[P.key]) + '</div>';
        h += '<div class="card"><h3>분류별 예산</h3><div class="bud-head"><span>매달</span><span>이번 달만</span></div>' + topCats('expense').map(function (c) {
          var b = DB.budgets.cats[c.id] || { base: 0, months: {} };
          return '<div class="bud-name">' + (c.icon || '') + ' ' + esc(c.name) + '</div>' + cell(c.id, b.base, b.months ? b.months[P.key] : '');
        }).join('') + '</div>';
        h += '<div class="form-btns"><button class="btn primary grow" data-act="save">저장</button></div>';
        api.body.innerHTML = h;
        $$('[data-b]', api.body).forEach(function (el) {
          el.oninput = function () { var d = el.value.replace(/[^\d]/g, ''); el.value = d ? Number(d).toLocaleString('ko-KR') : ''; };
        });
        delegate(api.body, {
          save: function () {
            $$('[data-b]', api.body).forEach(function (el) {
              var id = el.getAttribute('data-b'), w = el.getAttribute('data-w');
              var raw = el.value.replace(/[^\d]/g, '');
              var target = id === '_total' ? DB.budgets.total : (DB.budgets.cats[id] = DB.budgets.cats[id] || { base: 0, months: {} });
              target.months = target.months || {};
              if (w === 'base') target.base = raw ? Number(raw) : 0;
              else { if (raw) target.months[P.key] = Number(raw); else delete target.months[P.key]; }
            });
            save(); api.close(); render(); toast('예산을 저장했어요');
          }
        });
      }
    });
  }

  // ================= 분류 관리 =================
  var EMOJIS = ['🍚', '☕', '🛒', '🚌', '🚗', '🏠', '📱', '👕', '🏥', '💊', '📚', '🎬', '✈️', '🎮', '💝', '💳', '🐶', '👶', '💄', '🏋️', '🎁', '💰', '💵', '📈', '🔁', '📦', '📁', '⭐'];
  function openCategoryManager(kind) {
    openSheet({
      title: (kind === 'income' ? '수입' : '지출') + ' 분류 관리', full: true,
      render: function (api) {
        function draw() {
          var h = '<p class="hint">분류를 누르면 이름 바꾸기, 소분류 추가, 대분류↔소분류 옮기기, 순서 바꾸기, 삭제를 할 수 있어요.</p><div class="card">';
          topCats(kind).forEach(function (c) {
            h += '<button class="cat-row" data-act="cat" data-id="' + c.id + '"><span>' + (c.icon || '📁') + ' <b>' + esc(c.name) + '</b></span><span class="muted">' + subCats(c.id).length + '개 ›</span></button>';
            subCats(c.id).forEach(function (s) {
              h += '<button class="cat-row sub" data-act="cat" data-id="' + s.id + '"><span>└ ' + esc(s.name) + '</span><span class="muted">›</span></button>';
            });
          });
          h += '</div><div class="btn-row"><button class="btn" data-act="addTop">＋ 대분류 추가</button></div>';
          api.body.innerHTML = h;
        }
        function usage(ids) { return DB.transactions.filter(function (t) { return ids.indexOf(t.categoryId) >= 0; }).length; }
        function act(c) {
          var isTop = !c.parentId;
          var choices = [{ label: '이름' + (isTop ? '·아이콘' : '') + ' 바꾸기', value: 'rename' }];
          if (isTop) choices.push({ label: '소분류 추가', value: 'addSub' });
          if (isTop) choices.push({ label: '다른 대분류의 소분류로 옮기기', value: 'toSub' });
          else { choices.push({ label: '대분류로 올리기', value: 'toTop' }); choices.push({ label: '다른 대분류로 옮기기', value: 'move' }); }
          choices.push({ label: '▲ 위로', value: 'up' }, { label: '▼ 아래로', value: 'down' }, { label: '삭제', value: 'del', danger: true });
          choiceBox(c.name, choices).then(function (v) {
            if (!v) return;
            if (v === 'rename') return renameCat(c, isTop).then(draw);
            if (v === 'addSub') return promptBox('“' + c.name + '”에 소분류 추가', '', { placeholder: '소분류 이름' }).then(function (n) {
              if (!n || !n.trim()) return;
              DB.categories.push({ id: uid(), kind: kind, name: n.trim(), icon: '', parentId: c.id, order: subCats(c.id).length });
              save(); draw();
            });
            if (v === 'toSub' || v === 'move') {
              var others = topCats(kind).filter(function (t) { return t.id !== c.id && t.id !== c.parentId; });
              if (!others.length) { toast('옮길 수 있는 대분류가 없어요'); return; }
              return choiceBox('어느 대분류 아래로 옮길까요?', others.map(function (t) { return { label: (t.icon || '') + ' ' + t.name, value: t.id }; })).then(function (pid) {
                if (!pid) return;
                var subs = subCats(c.id);
                var go = function () {
                  subs.forEach(function (s) { s.parentId = pid; s.order = 999; });
                  c.parentId = pid; c.order = 998;
                  normalizeOrders(subCats(pid));
                  normalizeOrders(topCats(kind));
                  save(); draw();
                };
                if (subs.length) confirmBox('“' + c.name + '”의 소분류 ' + subs.length + '개도 함께 옮겨져요.', '옮기기').then(function (ok) { if (ok) go(); });
                else go();
              });
            }
            if (v === 'toTop') {
              c.parentId = null; c.icon = c.icon || '📁'; c.order = topCats(kind).length;
              normalizeOrders(topCats(kind)); save(); draw(); return;
            }
            if (v === 'up' || v === 'down') {
              var sibs = c.parentId ? subCats(c.parentId) : topCats(kind);
              normalizeOrders(sibs);
              var i = sibs.indexOf(c), j = v === 'up' ? i - 1 : i + 1;
              if (j < 0 || j >= sibs.length) return;
              var tmp = sibs[i].order; sibs[i].order = sibs[j].order; sibs[j].order = tmp;
              save(); draw(); return;
            }
            if (v === 'del') {
              var ids = [c.id].concat(isTop ? subCats(c.id).map(function (s) { return s.id; }) : []);
              var n = usage(ids);
              var msg = '“' + c.name + '”' + (isTop && ids.length > 1 ? '과 소분류 ' + (ids.length - 1) + '개를' : '를') + ' 삭제할까요?' +
                (n ? '\n이 분류를 쓴 내역 ' + n + '건은 ' + (isTop ? '“미분류”' : '“' + (catById(c.parentId) || {}).name + '”') + '로 바뀌어요.' : '');
              confirmBox(msg, '삭제', true).then(function (ok) {
                if (!ok) return;
                var to = isTop ? '' : c.parentId;
                DB.transactions.forEach(function (t) { if (ids.indexOf(t.categoryId) >= 0) t.categoryId = to; });
                DB.categories = DB.categories.filter(function (x) { return ids.indexOf(x.id) < 0; });
                ids.forEach(function (id) { delete DB.budgets.cats[id]; });
                save(); draw();
              });
            }
          });
        }
        delegate(api.body, {
          cat: function (t) { var c = catById(t.getAttribute('data-id')); if (c) act(c); },
          addTop: function () {
            promptBox('대분류 추가', '', { placeholder: '대분류 이름' }).then(function (n) {
              if (!n || !n.trim()) return;
              DB.categories.push({ id: uid(), kind: kind, name: n.trim(), icon: '📁', parentId: null, order: topCats(kind).length });
              save(); draw();
            });
          }
        });
        api.opts.onClose = function () { render(); };
        draw();
      }
    });
  }
  function renameCat(c, isTop) {
    return new Promise(function (res) {
      var done = false;
      openSheet({
        dialog: true,
        render: function (api) {
          var icon = c.icon || '📁';
          api.body.innerHTML = '<p class="dlg-title">분류 바꾸기</p><input class="inp" id="cn" value="' + esc(c.name) + '">' +
            (isTop ? '<div class="emoji-pick">' + EMOJIS.map(function (e) { return '<button class="em' + (e === icon ? ' on' : '') + '" data-e="' + e + '">' + e + '</button>'; }).join('') + '</div>' : '') +
            '<div class="dlg-btns"><button class="btn" data-no>취소</button><button class="btn primary" data-yes>저장</button></div>';
          $$('.em', api.body).forEach(function (b) {
            b.onclick = function () { icon = b.getAttribute('data-e'); $$('.em', api.body).forEach(function (x) { x.classList.toggle('on', x === b); }); };
          });
          $('[data-no]', api.body).onclick = function () { api.close(); };
          $('[data-yes]', api.body).onclick = function () {
            var n = $('#cn', api.body).value.trim();
            if (!n) { toast('이름을 넣어 주세요'); return; }
            c.name = n; if (isTop) c.icon = icon;
            save(); done = true; res(true); api.close();
          };
        },
        onClose: function () { if (!done) res(false); }
      });
    });
  }

  // ================= 시작 =================
  function init() {
    loadDB();
    delegate($('#view'), VIEW_ACTS);
    $$('#nav button').forEach(function (b) { b.onclick = function () { setTab(b.getAttribute('data-tab')); }; });
    $('#fab').onclick = function () {
      if (tab === 'assets') openTxForm(null, { type: 'transfer' });
      else openTxForm(null);
    };
    onNative('pending', function () {
      var before = pendingItems.length;
      loadPending();
      if (pendingSheet) renderPendingSheet(pendingSheet);
      if (pendingItems.length > before) toast('새 금융 알림 ' + (pendingItems.length - before) + '건이 왔어요');
      if (!sheets.length || pendingSheet) render();
    });
    onNative('resume', function () {
      loadPending();
      if (pendingSheet) renderPendingSheet(pendingSheet);
      render();
      setTimeout(function () { maybeAutoBackup(false); }, 1500);
    });
    onNative('pause', function () { flushSave(); });
    document.addEventListener('visibilitychange', function () { if (document.hidden) flushSave(); });
    window.addEventListener('pagehide', flushSave);
    loadPending();
    render();
    setTimeout(function () { maybeAutoBackup(false); }, 2500);
  }
  try { init(); } catch (e) {
    document.body.innerHTML = '<div style="padding:20px;font-size:15px">앱을 여는 중 오류가 났어요.<br><pre style="white-space:pre-wrap">' + esc(e && e.stack || e) + '</pre></div>';
  }
  window.__app = { get DB() { return DB; }, loadPending: loadPending, render: render };
})();
