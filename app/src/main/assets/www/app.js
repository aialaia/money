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
        { id: 'd4', source: 'sms', sender: '15881688', ts: n - 600e3, body: '[Web발신]\n우리 ' + mdhm(n - 600e3) + '\n*123456\n출금 350,000원\n신한카드\n잔액 1,234,567원' },
        { id: 'd5', source: 'sms', sender: '15449999', ts: n - 500e3, body: '[Web발신]\n[KB]' + mdhm(n - 500e3) + '\n123456**789\n관리비\n출금\n250,000\n잔액734,000' },
        { id: 'd6', source: 'noti', sender: '신한카드', ts: n - 300e3, body: '신한카드\n[신한카드] 홍*동님 다음 결제예정금액 412,000원 안내' }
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
      getAppVersion: function () { return '미리보기'; },
      // ---- 2단계 기능 미리보기용 ----
      saveZip: function (partsJson, name, mime) {
        var ok = false;
        try { ok = download(window.XLSXLite.zipStore(JSON.parse(partsJson)), name, mime); } catch (e) { ok = false; }
        emit('saveFile', { ok: ok, msg: ok ? name : '저장 실패' });
      },
      openDataFile: function () {
        var inp = document.createElement('input');
        inp.type = 'file';
        inp.onchange = function () {
          var f = inp.files && inp.files[0];
          if (!f) return;
          var r = new FileReader();
          r.onload = function () {
            mockUnzip(new Uint8Array(r.result)).then(function (parts) {
              mockResults.data = JSON.stringify(parts ? { ok: true, name: f.name, kind: 'zip', parts: parts } : { ok: true, name: f.name, kind: 'text', text: new TextDecoder().decode(r.result) });
              emit('openData', { ok: true, ready: true });
            });
          };
          r.readAsArrayBuffer(f);
        };
        inp.click();
      },
      takeResult: function (k) { var v = mockResults[k] || ''; delete mockResults[k]; return v; },
      pickOcrImage: function () {
        mockResults.ocr = JSON.stringify(mockOcr(window.__mockOcrSample || window.__mockOcrKind || 'stocks'));
        emit('ocr', { src: 'pick' });
      },
      httpGet: function (id, url) { setTimeout(function () { window.__native('http', JSON.stringify(mockHttp(id, url))); }, 300); },
      updateWidget: function (j) { setL('gb_widget', j); },
      hasWidget: function () { return false; },
      requestPinWidget: function () { return false; },
      takeLaunchTab: function () { return ''; },
      setAlerts: function (j) { setL('gb_alerts', j); },
      notifPermission: function () { return 'granted'; },
      requestNotifPermission: function () { emit('notifPerm', { granted: true }); },
      openNotifSettings: function () { toast('(미리보기) 휴대폰에서는 알림 설정 화면이 열려요'); }
    };
  }
  var mockResults = {};
  // 브라우저 미리보기: .xlsx(zip) 풀기
  function mockUnzip(u8) {
    if (!(u8[0] === 0x50 && u8[1] === 0x4b)) return Promise.resolve(null);
    var dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), eocd = -1;
    for (var i = u8.length - 22; i >= 0; i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) return Promise.resolve(null);
    var n = dv.getUint16(eocd + 10, true), off = dv.getUint32(eocd + 16, true), jobs = [], dec = new TextDecoder();
    for (var k = 0; k < n; k++) {
      var method = dv.getUint16(off + 10, true), csize = dv.getUint32(off + 20, true), nlen = dv.getUint16(off + 28, true);
      var xlen = dv.getUint16(off + 30, true), clen = dv.getUint16(off + 32, true), lho = dv.getUint32(off + 42, true);
      var name = dec.decode(u8.subarray(off + 46, off + 46 + nlen));
      var start = lho + 30 + dv.getUint16(lho + 26, true) + dv.getUint16(lho + 28, true);
      var data = u8.subarray(start, start + csize);
      if (/\.(xml|rels)$/.test(name)) {
        jobs.push((function (nm, d, m) {
          if (m === 0) return Promise.resolve([nm, dec.decode(d)]);
          var ds = new DecompressionStream('deflate-raw');
          return new Response(new Blob([d]).stream().pipeThrough(ds)).text().then(function (t) { return [nm, t]; });
        })(name, data, method));
      }
      off += 46 + nlen + xlen + clen;
    }
    return Promise.all(jobs).then(function (list) { var o = {}; list.forEach(function (p) { o[p[0]] = p[1]; }); return o; }).catch(function () { return null; });
  }
  // 브라우저 미리보기: 캡쳐 글자 인식 흉내
  function mockOcr(kind) {
    var L = function (rows) { var out = [], y = 100; rows.forEach(function (r) { var x = 40; r.forEach(function (t) { out.push({ t: t, x0: x, y0: y, x1: x + t.length * 20, y1: y + 34 }); x += 420; }); y += 60; }); return out; };
    var S = {
      stocks: [['삼성전자', '725,000원'], ['10주', '+25,000원 (3.5%)'], ['애플', '$1,150.20'], ['5주', '-$32.10 (-2.7%)'], ['KODEX 200', '1,056,000원'], ['30주', '+42,000원 (4.1%)']],
      budget: [['12월 예산'], ['전체 예산', '1,500,000원'], ['식비', '120,000 / 400,000원'], ['교통', '예산 100,000원'], ['카페', '50,000원'], ['쇼핑', '200,000원']],
      accounts: [['토스뱅크 통장', '1,234,567원'], ['KB국민 ONE통장', '523,000원'], ['우리은행'], ['1002-***-123456'], ['3,450,000원'], ['총 자산', '5,207,567원']],
      invest: [['미래에셋증권 종합 123-45-678901'], ['원화 예수금', '523,000원'], ['달러 예수금', '$1,250.30']],
      fixed: [['넷플릭스', '13,500원'], ['매월 15일 결제'], ['관리비 매달 25일', '150,000원'], ['통신비', '55,000원'], ['12.20 결제 예정'], ['유튜브 프리미엄', '14,900원']]
    };
    // 미래에셋 '보유상품 상세'·'MY ISA' 화면 (자리까지 흉내, 이름·번호는 가짜)
    var B = function (list) { return list.map(function (a) { return { t: a[0], x0: a[1], y0: a[2], x1: a[3], y1: a[4] }; }); };
    var R = {
      miraeDetail: B([['보유상품 상세', 62, 40, 370, 100], ['주식', 85, 210, 150, 255], ['어보브반도체', 62, 330, 322, 385], ['입금계좌', 62, 537, 235, 590], ['홍길동', 158, 643, 270, 690],
        ['미래에셋증권 010-1234-5678-9', 158, 702, 738, 750], ['매수정보', 62, 850, 235, 900], ['현재가', 62, 955, 175, 995], ['6,800원', 878, 955, 1018, 995], ['보유수량', 62, 1050, 215, 1092], ['3', 998, 1052, 1018, 1090],
        ['매입금액', 62, 1145, 215, 1190], ['12,930원', 855, 1145, 1018, 1190], ['평가금액', 62, 1240, 215, 1285], ['20,400원', 853, 1240, 1018, 1285], ['평가손익', 62, 1335, 215, 1380], ['-18,390원', 835, 1335, 1018, 1380],
        ['수익률', 62, 1430, 175, 1475], ['-47.41%', 860, 1430, 1018, 1475], ['매도', 498, 2070, 582, 2115]]),
      miraeList: B([['MY ISA', 147, 45, 312, 95], ['보유현황', 62, 185, 215, 230], ['거래현황', 265, 185, 418, 230], ['010-1234-5678-9 [ISA(중개형)] 홍길동', 60, 335, 770, 385], ['상품전체', 62, 517, 215, 562], ['+상품매수', 818, 517, 1015, 562],
        ['주식', 85, 718, 145, 758], ['어보브반도체', 62, 800, 322, 850], ['20,400원', 805, 900, 1018, 950], ['▼ -18,390원 (-47.41%)', 648, 975, 1018, 1012], ['현재가', 540, 1078, 648, 1118], ['매수', 745, 1078, 815, 1118], ['매도', 913, 1078, 983, 1118],
        ['주식', 85, 1333, 145, 1373], ['RISE 중국본토대형주CSI100', 62, 1415, 630, 1465], ['39,400원', 805, 1515, 1018, 1565], ['▲ 6,490원 (19.72%)', 698, 1590, 1018, 1628], ['현재가', 540, 1693, 648, 1733], ['매수', 745, 1693, 815, 1733], ['매도', 913, 1693, 983, 1733],
        ['해지가계산', 92, 1900, 283, 1945], ['분산투자', 358, 1900, 512, 1945], ['중개형ISA이전신청조회', 587, 1900, 993, 1945], ['메뉴', 65, 2120, 123, 2160]])
    };
    var lines = R[kind] || L(S[kind] || S.stocks);
    return { ok: true, w: 1080, h: 2400, text: lines.map(function (l) { return l.t; }).join('\n'), lines: lines, thumb: '' };
  }
  // 브라우저 미리보기: 시세·환율 흉내
  function mockHttp(id, url) {
    var body = null;
    var m = url.match(/m\.stock\.naver\.com\/api\/stock\/(\w+)\/basic/);
    var names = { '005930': '삼성전자', '069500': 'KODEX 200', '000660': 'SK하이닉스', '035720': '카카오', '102120': '어보브반도체', '0000Z1': 'RISE 중국본토대형주CSI100' };
    var prices = { '005930': '74,800', '069500': '36,100', '000660': '178,000', '035720': '41,250', '102120': '6,750', '0000Z1': '19,650' };
    if (m && names[m[1]]) body = { stockName: names[m[1]], closePrice: prices[m[1]], fluctuationsRatio: '1.23' };
    else if (/finance\.yahoo\.com\/v8\/finance\/chart\/AAPL/.test(url)) body = { chart: { result: [{ meta: { currency: 'USD', regularMarketPrice: 241.5, chartPreviousClose: 238.1, shortName: 'Apple Inc.' } }] } };
    else if (/open\.er-api\.com/.test(url)) body = { result: 'success', rates: { USD: 0.000724, JPY: 0.1102, EUR: 0.000688, CNY: 0.00521, GBP: 0.000571, VND: 18.4 } };
    else if (/ac\.stock\.naver\.com/.test(url)) {
      var q = decodeURIComponent((url.match(/q=([^&]+)/) || [])[1] || '');
      var all = [{ code: '005930', name: '삼성전자', typeName: '코스피', nationCode: 'KOR' }, { code: '069500', name: 'KODEX 200', typeName: '코스피', nationCode: 'KOR' },
        { code: '000660', name: 'SK하이닉스', typeName: '코스피', nationCode: 'KOR' }, { code: '035720', name: '카카오', typeName: '코스피', nationCode: 'KOR' },
        { code: 'AAPL', name: '애플', typeName: '나스닥', nationCode: 'USA', reutersCode: 'AAPL.O' },
        { code: '102120', name: '어보브반도체', typeName: '코스닥', nationCode: 'KOR' }, { code: '0000Z1', name: 'RISE 중국본토대형주CSI100', typeName: '코스피', nationCode: 'KOR' }];
      body = { items: all.filter(function (x) { return x.name.indexOf(q) >= 0 || x.code === q.toUpperCase(); }) };
    }
    return body ? { id: id, ok: true, status: 200, body: JSON.stringify(body) } : { id: id, ok: false, status: 0, error: '미리보기에서는 인터넷 정보를 받을 수 없어요' };
  }
  function nativeCall(name) {
    var args = Array.prototype.slice.call(arguments, 1);
    try { if (typeof Native[name] === 'function') return Native[name].apply(Native, args); } catch (e) { console.error(name, e); }
    return undefined;
  }

  // ================= 데이터 =================
  var VERSION = 2;
  var GROUPS = [
    { id: 'cash', name: '현금', icon: '💵', liability: false },
    { id: 'bank', name: '은행', icon: '🏦', liability: false },
    { id: 'saving', name: '저축·적금', icon: '🐷', liability: false },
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
  var TYPE_NAME = { expense: '지출', income: '수입', transfer: '이체', trade: '주식 거래' };
  var AL = window.AcctLib;
  /** 은행·카드사·증권사 이름 목록 */
  function instList(kind) {
    var seen = {}, out = [];
    ((window.FinParser && window.FinParser.INSTS) || []).forEach(function (x) {
      if (seen[x.name] || (kind && x.kind !== kind)) return;
      seen[x.name] = 1; out.push(x.name);
    });
    return out;
  }
  function instKindOfName(n) { var x = ((window.FinParser && window.FinParser.INSTS) || []).filter(function (i) { return i.name === n; })[0]; return x ? x.kind : ''; }
  function instKindFor(group) { return group === 'card' ? 'card' : group === 'invest' ? 'invest' : 'bank'; }
  /** 이름·자동 인식 단어로 은행·카드사 짐작 */
  function guessInst(text, group) {
    if (!window.FinParser || !text) return '';
    var list = window.FinParser.findInsts(String(text)), want = instKindFor(group);
    var hit = list.filter(function (x) { return x.kind === want; })[0] || (group === 'cash' ? null : list[0]);
    return hit ? hit.name : '';
  }

  // 지출 분류: 너무 세세하지 않게 10개 (필요하면 분류 관리에서 소분류를 더할 수 있어요)
  var SIMPLE_CATS = [['🍚', '식비'], ['☕', '카페'], ['🛒', '마트'], ['🏥', '의료'], ['🚌', '교통'],
    ['🏠', '주거'], ['🛍️', '쇼핑'], ['💝', '경조사'], ['🎿', '여가'], ['📦', '기타']];
  // 예전(1·2단계) 기본 분류 → 새 분류. 소분류 이름을 먼저 보고, 없으면 대분류 이름으로 옮겨요
  var OLD_SUB_TO_SIMPLE = {
    '식사': '식비', '배달': '식비', '카페·간식': '카페', '편의점': '마트', '마트': '마트', '생활용품': '쇼핑',
    '대중교통': '교통', '택시': '교통', '주유': '교통', '주차·통행료': '교통',
    '월세·관리비': '주거', '공과금': '주거', '통신비': '주거', '의류': '쇼핑', '온라인쇼핑': '쇼핑',
    '병원': '의료', '약국': '의료', '보험': '의료', '도서': '기타', '강의': '기타',
    '영화·공연': '여가', '여행': '여가', '취미': '여가', '구독서비스': '여가', '이자·수수료': '기타'
  };
  var OLD_TOP_TO_SIMPLE = {
    '식비': '식비', '생활': '마트', '교통': '교통', '주거·통신': '주거', '쇼핑': '쇼핑', '의료·건강': '의료',
    '교육': '기타', '문화·여가': '여가', '경조사·선물': '경조사', '금융': '기타', '기타': '기타'
  };
  function defaultCategories() {
    var E = SIMPLE_CATS.map(function (x) { return [x[0], x[1], []]; });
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
      accounts: [{ id: uid(), name: '현금', group: 'cash', initial: 0, keys: [], perfTarget: 0, hidden: false, order: 0, memo: '', currency: 'KRW', inst: '', num: '' }],
      categories: defaultCategories(),
      transactions: [],
      budgets: { total: { base: 0, months: {} }, cats: {} },
      rules: { merchants: {}, accounts: {} },
      seen: [],
      currencies: [],
      stocks: [],
      fixed: [],
      memos: []
    };
  }
  function migrate(d) {
    var base = defaultDB();
    if (!d || typeof d !== 'object') { base.settings.catSimple = true; return base; }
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
    if (!Array.isArray(d.currencies)) d.currencies = [];
    if (!Array.isArray(d.stocks)) d.stocks = [];
    if (!Array.isArray(d.fixed)) d.fixed = [];
    if (!Array.isArray(d.memos)) d.memos = [];
    if (d.settings.ledgerView === 'list') d.settings.ledgerView = 'daily';
    d.accounts.forEach(function (a) {
      a.keys = Array.isArray(a.keys) ? a.keys : [];
      a.initial = Number(a.initial) || 0;
      a.perfTarget = Number(a.perfTarget) || 0;
      if (!a.group) a.group = 'etc';
      if (!a.currency) a.currency = 'KRW';
      // 3단계: 은행·카드사, 계좌·카드 번호, 카드 결제 설정
      if (a.inst == null) a.inst = guessInst(a.name + ' ' + a.keys.join(' '), a.group);
      if (a.num == null) {
        var nk = a.keys.filter(function (k) { return /^[\d*\-\s]{3,}$/.test(String(k).trim()); });
        a.num = nk.join(', ');
        a.keys = a.keys.filter(function (k) { return nk.indexOf(k) < 0; });
      }
      if (a.group === 'card' && !a.cardKind) a.cardKind = /체크/.test(a.name + ' ' + a.keys.join(' ')) ? 'check' : 'credit';
      a.payDay = parseInt(a.payDay, 10) || 0;
    });
    d.currencies.forEach(function (c) { c.rate = Number(c.rate) || 0; });
    d.stocks.forEach(function (st) { st.qty = Number(st.qty) || 0; st.avg = Number(st.avg) || 0; st.price = Number(st.price) || 0; if (!st.cur) st.cur = 'KRW'; });
    d.fixed.forEach(function (f) { f.amount = Number(f.amount) || 0; f.day = parseInt(f.day, 10) || 0; if (f.active == null) f.active = true; });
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
      syncWidget();
      try { scheduleAlerts(); } catch (e) { console.error(e); }
    };
    if (now) run(); else saveTimer = setTimeout(run, 250);
  }
  function flushSave() { if (saveTimer) save(true); }
  function loadDB() {
    var s = nativeCall('loadData') || '';
    if (!s) { DB = defaultDB(); DB.settings.catSimple = true; save(true); return; }
    try { DB = migrate(JSON.parse(s)); ensureSimpleCats(); ensurePayDay(); return; } catch (e) { /* 아래에서 처리 */ }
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
  /** 지출 분류를 식비·카페·마트·의료·교통·주거·쇼핑·경조사·여가·기타 로 정리해요. 옮긴 분류 개수를 돌려줘요 */
  function simplifyCategories() {
    var exp = DB.categories.filter(function (c) { return c.kind === 'expense'; });
    var byId = {};
    exp.forEach(function (c) { byId[c.id] = c; });
    var target = {};
    SIMPLE_CATS.forEach(function (x, i) {
      var t = exp.filter(function (c) { return !c.parentId && c.name === x[1]; })[0];
      if (!t) { t = { id: uid(), kind: 'expense', name: x[1], icon: x[0], parentId: null, order: i }; DB.categories.push(t); }
      target[x[1]] = t;
    });
    var map = {};
    exp.forEach(function (c) {
      if (!c.parentId && target[c.name] === c) return;
      var name = c.parentId ? OLD_SUB_TO_SIMPLE[c.name] : OLD_TOP_TO_SIMPLE[c.name];
      if (!name && c.parentId) {
        var parent = byId[c.parentId];
        if (parent) name = OLD_TOP_TO_SIMPLE[parent.name] || (target[parent.name] ? parent.name : '');
      }
      if (name && target[name]) map[c.id] = target[name].id;
    });
    var moved = Object.keys(map).length;
    DB.transactions.forEach(function (t) { if (map[t.categoryId]) t.categoryId = map[t.categoryId]; });
    DB.fixed.forEach(function (f) { if (map[f.categoryId]) f.categoryId = map[f.categoryId]; });
    Object.keys(DB.rules.merchants).forEach(function (k) { var r = DB.rules.merchants[k]; if (r && map[r.categoryId]) r.categoryId = map[r.categoryId]; });
    Object.keys(DB.budgets.cats).forEach(function (id) {
      if (!map[id]) return;
      var ob = DB.budgets.cats[id], nb = DB.budgets.cats[map[id]] || (DB.budgets.cats[map[id]] = { base: 0, months: {} });
      nb.months = nb.months || {};
      nb.base = (Number(nb.base) || 0) + (Number(ob.base) || 0);
      Object.keys(ob.months || {}).forEach(function (k) { nb.months[k] = (Number(nb.months[k]) || 0) + (Number(ob.months[k]) || 0); });
      delete DB.budgets.cats[id];
    });
    DB.categories = DB.categories.filter(function (c) { return !map[c.id]; });
    SIMPLE_CATS.forEach(function (x, i) { var t = target[x[1]]; t.icon = x[0]; t.order = i; t.parentId = null; });
    DB.categories.forEach(function (c) { if (c.kind === 'expense' && !c.parentId && !SIMPLE_CATS.some(function (x) { return target[x[1]] === c; })) c.order = 100 + (c.order || 0); });
    normalizeOrders(DB.categories.filter(function (c) { return c.kind === 'expense' && !c.parentId; }));
    DB.settings.catSimple = true;
    return moved;
  }
  /** 월 시작일을 바꿔 썼다면: 달력은 1일부터, 생활비·예산은 그 날(월급날) 기준으로 옮겨요 */
  function ensurePayDay() {
    var S = DB.settings;
    if (S.payDay != null) return;
    var msd = parseInt(S.monthStartDay, 10) || 1;
    S.payDay = msd > 1 ? msd : 0;
    if (msd > 1) {
      S.payWeekend = S.weekendAdjust && S.weekendAdjust !== 'none' ? S.weekendAdjust : 'before';
      S.monthStartDay = 1; S.weekendAdjust = 'none'; S.monthLabel = 'start';
      setTimeout(function () { toast('달력은 1일부터, 생활비·예산은 월급날(' + S.payDay + '일) 기준으로 바꿨어요'); }, 1200);
    }
    save(true);
  }
  /** 예전 데이터면 한 번만 새 분류로 정리해요 */
  function ensureSimpleCats() {
    if (!DB || DB.settings.catSimple) return;
    var n = simplifyCategories();
    save(true);
    if (n) setTimeout(function () { toast('분류를 식비·카페·마트… 10가지로 간단하게 정리했어요'); }, 700);
  }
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
  function accName(id) { var a = accById(id); return a ? a.name : '(지운 자산)'; }
  function sortedAccounts(includeHidden) {
    var gi = {}; GROUPS.forEach(function (g, i) { gi[g.id] = i; });
    return DB.accounts.filter(function (a) { return includeHidden || !a.hidden; }).sort(function (a, b) {
      return (gi[a.group] - gi[b.group]) || ((a.order || 0) - (b.order || 0)) || a.name.localeCompare(b.name);
    });
  }
  /** 자산마다 잔액 (자산의 통화로). 외화 자산은 그 통화 금액(famt)으로 계산해요 */
  function computeBalances() {
    var b = {}, cur = {};
    DB.accounts.forEach(function (a) { b[a.id] = Number(a.initial) || 0; cur[a.id] = a.currency || 'KRW'; });
    function amtFor(accId, t) {
      var c = cur[accId] || 'KRW', amt = Number(t.amount) || 0;
      if (c !== 'KRW') {
        if (t.cur === c && t.famt) return amt < 0 ? -Math.abs(t.famt) : Math.abs(t.famt);
        var r = curRate(c);
        return r ? amt / r : 0;
      }
      return amt;
    }
    DB.transactions.forEach(function (t) {
      if (t.type === 'expense') b[t.accountId] = (b[t.accountId] || 0) - amtFor(t.accountId, t);
      else if (t.type === 'income') b[t.accountId] = (b[t.accountId] || 0) + amtFor(t.accountId, t);
      else if (t.type === 'trade') { if (t.accountId && !t.viaFx) b[t.accountId] = (b[t.accountId] || 0) + (t.side === 'sell' ? 1 : -1) * amtFor(t.accountId, t); }
      else if (t.type === 'transfer') {
        b[t.accountId] = (b[t.accountId] || 0) - amtFor(t.accountId, t);
        b[t.toAccountId] = (b[t.toAccountId] || 0) + amtFor(t.toAccountId, t);
      }
    });
    Object.keys(b).forEach(function (k) { if (cur[k] && cur[k] !== 'KRW') b[k] = Math.round(b[k] * 100) / 100; });
    return b;
  }
  /** 자산 잔액을 원화로 (외화 자산은 환율을 곱해요. 환율을 모르면 0) */
  /** 증권 계좌에 따로 들고 있는 외화 예수금 (예: 달러) → [{cur, amt}] */
  function fxCash(a) {
    var o = a && a.fx && typeof a.fx === 'object' ? a.fx : {};
    return Object.keys(o).filter(function (k) { return Number(o[k]); }).map(function (k) { return { cur: k, amt: Number(o[k]) }; });
  }
  function fxCashKrw(a) { return fxCash(a).reduce(function (s, x) { return s + x.amt * curRate(x.cur); }, 0); }
  function fxNoRate(a) { return fxCash(a).some(function (x) { return !curRate(x.cur); }); }
  /** 자산 잔액을 원화로 (외화 자산은 환율을 곱하고, 외화 예수금도 더해요. 환율을 모르면 0) */
  function accKrw(a, bal) { var c = a.currency || 'KRW'; return (c === 'KRW' ? bal : bal * curRate(c)) + fxCashKrw(a); }
  function cardUsage(accId, y, m) {
    var start = y + '-' + pad(m) + '-01', end = y + '-' + pad(m) + '-31';
    var s = 0;
    DB.transactions.forEach(function (t) {
      if (t.type === 'expense' && (t.accountId === accId || t.cardId === accId) && t.date >= start && t.date <= end) s += t.amount;
    });
    return s;
  }
  /** 이름 + 번호 끝자리 (같은 은행 계좌 구별용) */
  function accDisp(a) { var n = AL.shortNum(a.num), pa = parentOf(a); return (pa ? pa.name + ' › ' : '') + a.name + (n ? ' (끝 ' + n + ')' : ''); }
  /** 은행 안 구역: 통장 → 적금·예금 → 증권 → 카드 → 대출 (주머니는 통장 구역) */
  var CAT_RANK = { acct: 0, save: 1, invest: 2, card: 3, etc: 4, loan: 5 };
  var CAT_NAME = { acct: '통장', save: '적금·예금·청약', invest: '증권·투자', card: '카드', etc: '기타', loan: '대출' };
  function catOf(a) { var b = hostOf(a) || a; return { bank: 'acct', cash: 'acct', saving: 'save', invest: 'invest', card: 'card', loan: 'loan' }[b.group] || 'etc'; }
  function bucketName(bk) { return bk.inst || groupOf(bk.group).name; }
  function bucketIcon(bk) { return bk.inst ? ({ bank: '🏦', invest: '📈', card: '💳' }[bk.kind] || '🏦') : groupOf(bk.group).icon; }
  /** 은행(증권사·카드사)별 묶음. 순서는 직접 바꾼 순서 > 종류 순서 */
  function instBuckets(list) {
    var buckets = [], map = {}, manual = !!DB.settings.manualOrder, IO = DB.settings.instOrder || [];
    list.forEach(function (a, i) {
      var base = hostOf(a) || a, k = base.inst ? 'i:' + base.inst : 'g:' + base.group, bk = map[k];
      if (!bk) { bk = map[k] = { key: k, inst: base.inst || '', group: base.group, kind: base.inst ? (instKindOfName(base.inst) || instKindFor(base.group)) : '', first: i, items: [] }; buckets.push(bk); }
      bk.items.push(a);
    });
    var KR = { bank: 0, invest: 1, card: 2 };
    var rank = function (bk) { return bk.inst ? (KR[bk.kind] != null ? KR[bk.kind] : 0) : bk.group === 'cash' ? 3 : bk.group === 'loan' ? 5 : 4; };
    var io = function (bk) { var i = IO.indexOf(bk.key); return i < 0 ? 999 : i; };
    buckets.sort(function (x, y) { return io(x) - io(y) || rank(x) - rank(y) || x.first - y.first; });
    var gIdx = function (g) { for (var i = 0; i < GROUPS.length; i++) if (GROUPS[i].id === g) return i; return 9; };
    buckets.forEach(function (bk) {
      bk.items.sort(function (x, y) {
        return CAT_RANK[catOf(x)] - CAT_RANK[catOf(y)] || (manual ? (x.order || 0) - (y.order || 0) : AL.typeRank(accType(x)) - AL.typeRank(accType(y)) || gIdx(x.group) - gIdx(y.group) || (x.order || 0) - (y.order || 0));
      });
      bk.items = nestPockets(bk.items);
    });
    return buckets;
  }
  /** 계좌 고르는 목록의 한 줄: 월급통장 · 입출금 (끝 1234), 주머니는 └ 여행 · 나눠모으기 */
  function accOptLabel(a, nested) {
    var ty = accType(a), n = AL.shortNum(a.num), pa = parentOf(a);
    var showTy = ty && normKey(a.name).indexOf(normKey(ty)) < 0;
    return (nested ? '　└ ' : pa ? pa.name + ' › ' : '') + (a.group === 'card' ? '💳 ' : '') + a.name + (showTy ? ' · ' + ty : a.group === 'card' ? ' · ' + (a.cardKind === 'check' ? '체크' : '신용') : '') + (n ? ' (끝 ' + n + ')' : '');
  }
  function accOptionsBy(sel, emptyLabel, fn) {
    var h = emptyLabel ? '<option value="">' + esc(emptyLabel) + '</option>' : '';
    var list = sortedAccounts(true).filter(function (a) { return (!a.hidden || a.id === sel) && (!fn || fn(a)); });
    instBuckets(list).forEach(function (bk) {
      var inB = {}; bk.items.forEach(function (x) { inB[x.id] = 1; });
      h += '<optgroup label="' + esc(bucketIcon(bk) + ' ' + bucketName(bk)) + '">' + bk.items.map(function (a) {
        var pa = hostOf(a);
        return '<option value="' + a.id + '"' + (a.id === sel ? ' selected' : '') + '>' + esc(accOptLabel(a, !!(pa && inB[pa.id]))) + '</option>';
      }).join('') + '</optgroup>';
    });
    return h;
  }
  /** 통장 안 주머니(토스 나눠모으기·카카오뱅크 세이프박스 등)면 그 통장 (한 단계만) */
  function parentOf(a) { var p = a && a.parentId ? accById(a.parentId) : null; return p && !p.parentId && p.id !== a.id ? p : null; }
  /** 이 카드가 돈이 빠지는 통장 (신용카드 결제 계좌 · 체크카드 연결 계좌) */
  function cardHost(a) {
    if (!a || a.group !== 'card' || !a.payAccountId) return null;
    var h = accById(a.payAccountId);
    return h && h.id !== a.id && h.group !== 'card' && !groupOf(h.group).liability && !h.hidden ? (parentOf(h) || h) : null;
  }
  /** 목록에서 붙여 보여 줄 곳: 주머니는 그 통장, 카드는 돈 빠지는 통장 */
  function hostOf(a) { return parentOf(a) || cardHost(a); }
  function cardsOf(a) { return DB.accounts.filter(function (x) { return !x.hidden && cardHost(x) && cardHost(x).id === a.id; }); }
  /** 통장 줄: 이 통장에서 빠지는 카드 (가장 가까운 결제일·금액) */
  function linkedCardsLine(a) {
    var cs = cardsOf(a);
    if (!cs.length) return '';
    var t0 = today(), t1 = ymd(addDays(parseYmd(t0), 45)), next = null;
    cs.forEach(function (c) {
      cardBills(c, t0, t1).forEach(function (b) { if (!b.paid && b.amount > 0 && (!next || b.date < next.date)) next = { date: b.date, amount: b.amount, n: 1 }; else if (next && b.date === next.date && !b.paid) { next.amount += b.amount; next.n++; } });
    });
    return '💳 카드 ' + cs.length + '개 연결' + (next ? ' · ' + md(next.date) + ' ' + won(next.amount) + '원 빠져요' : '');
  }
  function pocketsOf(a, withHidden) { return DB.accounts.filter(function (x) { return x.parentId === a.id && x.id !== a.id && (withHidden || !x.hidden); }); }
  /** 목록에서 주머니를 그 통장 바로 아래로 */
  function nestPockets(list) {
    var ids = {}, kids = {}, top = [], out = [], manual = !!DB.settings.manualOrder;
    list.forEach(function (a) { ids[a.id] = 1; });
    list.forEach(function (a) { var pa = hostOf(a); if (pa && ids[pa.id]) (kids[pa.id] = kids[pa.id] || []).push(a); else top.push(a); });
    top.forEach(function (a) {
      out.push(a);
      // 주머니 먼저, 그다음 그 통장에서 빠지는 카드
      (kids[a.id] || []).sort(function (x, y) {
        return (x.group === 'card' ? 1 : 0) - (y.group === 'card' ? 1 : 0) || (manual ? 0 : AL.typeRank(accType(x)) - AL.typeRank(accType(y))) || (x.order || 0) - (y.order || 0);
      }).forEach(function (k) { out.push(k); });
    });
    return out;
  }
  /** 계좌 종류 (직접 고른 것, 없으면 이름으로 짐작): 입출금·주택청약·청년도약계좌·전세자금대출… */
  function accType(a) { return (a && (a.atype || AL.guessAccType(a.name, a.group))) || ''; }
  function isLoan(a) { return !!a && a.group === 'loan'; }
  function loanOf(a) { return Object.assign({ rate: 0, repay: 'interest', day: 0, payAcc: '', monthly: 0, maturity: '', limit: 0, paid: '', since: '', remind: true }, (a && a.loan) || {}); }
  /** 이번 달 낼 이자·원금 (대략) */
  function loanPlanOf(a, bal, due) {
    var b = bal != null ? bal : (computeBalances()[a.id] || 0), L = loanOf(a);
    L.paidNow = !!L.paid && L.paid >= ymOf(today());
    return AL.loanPlan(L, Math.max(0, -b), today(), due);
  }
  /** 앞으로 n번 이자일에 낼 돈 (일수가 달라서 달마다 달라요) */
  function loanNext(a, bal, n) {
    var L = loanOf(a), out = [];
    if (!(L.day > 0)) return out;
    var first = loanPlanOf(a, bal), d = parseYmd(first.due);
    for (var k = 0; k < n; k++) {
      var nx = nextYM(d.getFullYear(), d.getMonth() + 1, k);
      out.push(k ? loanPlanOf(a, bal, AL.loanDue(L, nx.y, nx.m)) : first);
    }
    return out;
  }
  var REPAY_NAME = { interest: '매달 이자만 (만기에 원금 한 번에)', annuity: '원리금 균등 (매달 같은 금액)', equal: '원금 균등 (원금을 똑같이 나눠서)' };
  function rateText(r) { return String(Math.round((Number(r) || 0) * 1000) / 1000) + '%'; }
  function ymOf(date) { return String(date || today()).slice(0, 7); }
  /** 조건에 맞는 자산만 고르기 */
  function accOptionsWhere(sel, emptyLabel, fn) { return accOptionsBy(sel, emptyLabel, fn); }
  function accOptions(sel, emptyLabel) { return accOptionsBy(sel, emptyLabel); }
  function catOptions(kind, sel) {
    var h = '<option value="">미분류</option>';
    topCats(kind).forEach(function (t) {
      var subs = subCats(t.id), label = (t.icon ? t.icon + ' ' : '') + esc(t.name);
      // 소분류가 없으면 '🍚 식비' 한 줄만, 있을 때만 그 아래에 '└ 소분류'를 붙여요
      h += '<option value="' + t.id + '"' + (t.id === sel ? ' selected' : '') + '>' + label + '</option>' +
        subs.map(function (s) { return '<option value="' + s.id + '"' + (s.id === sel ? ' selected' : '') + '>　└ ' + esc(s.name) + '</option>'; }).join('');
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

  // ================= 예산 계산 =================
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
  // 가맹점·내용 → 분류 (앞에 있는 규칙이 먼저예요)
  var DICT = [
    [/CGV|메가박스|롯데시네마|씨네|영화|공연|뮤지컬|인터파크|티켓링크|예스24\s*티켓|티켓/i, '여가'],
    [/GS25|지에스25|CU\b|씨유|세븐일레븐|7-?ELEVEN|이마트24|미니스톱|편의점|이마트|홈플러스|롯데마트|코스트코|트레이더스|하나로마트|농협\s*하나로|노브랜드|식자재|마트|컬리|오아시스|슈퍼/i, '마트'],
    [/스타벅스|STARBUCKS|커피|카페|투썸|이디야|메가\s*MGC|메가커피|컴포즈|빽다방|폴바셋|할리스|파스쿠찌|탐앤탐스|더벤티|블루보틀|베이커리|파리바게|뚜레쥬르|던킨|배스킨|설빙|공차|디저트|빵/i, '카페'],
    [/점심|저녁|아침|식사|외식|회식|밥값|배달의민족|배민|요기요|쿠팡이츠|땡겨요|맥도날드|버거킹|롯데리아|KFC|맘스터치|노브랜드버거|서브웨이|식당|음식점|김밥|분식|치킨|피자|국밥|한식|중식|일식|양식|고기|갈비|삼겹|칼국수|냉면|돈까스|돈가스|버거|샐러드|도시락|반점|횟집|족발|보쌈|술집|포차|주점/i, '식비'],
    [/병원|의원|치과|한의원|내과|외과|소아과|안과|피부과|이비인후과|정형|산부인과|검진|약국|보험|생명|화재|손해|메디|클리닉/, '의료'],
    [/주유|SK에너지|GS칼텍스|S-?OIL|에쓰오일|오일뱅크|알뜰주유|셀프주유|충전소|엔진오일|카센터|정비|스피드메이트|타이어|세차|오토|택시|카카오\s*T|카카오모빌리티|우티|타다|버스|지하철|티머니|캐시비|코레일|KTX|SRT|철도|교통카드|주차|하이패스|통행료|도로공사|쏘카|그린카/i, '교통'],
    [/관리비|월세|전세|대출\s*이자|주택|아파트|한국전력|한전|도시가스|가스|수도|전기요금|인터넷|SKT|SK텔레콤|SK브로드밴드|KT\b|케이티|LG\s*U|유플러스|LG헬로|알뜰폰|통신요금|휴대폰/i, '주거'],
    [/축의금|부의금|조의금|경조|화환|꽃집|플라워/, '경조사'],
    [/넷플릭스|NETFLIX|유튜브|YOUTUBE|티빙|웨이브|왓챠|디즈니|멜론|지니뮤직|스포티파이|쿠팡와우|네이버플러스|호텔|숙박|모텔|펜션|야놀자|여기어때|에어비앤비|항공|대한항공|아시아나|제주항공|진에어|티웨이|에어부산|리조트|콘도|스키|리프트|시즌권|렌탈샵|다이빙|스쿠버|수영장|배드민턴|골프|스크린골프|테니스|볼링|당구|헬스|피트니스|필라테스|요가|클라이밍|캠핑|노래방|코인노래|PC방|피씨방|방탈출|놀이공원|에버랜드|롯데월드|워터파크|체육관|스포츠/i, '여가'],
    [/쿠팡|11번가|G마켓|지마켓|옥션|SSG|신세계|롯데온|무신사|에이블리|지그재그|29CM|W컨셉|스마트스토어|네이버페이|알리익스프레스|테무|유니클로|자라|ZARA|탑텐|스파오|H&M|의류|아울렛|백화점|다이소|올리브영|아트박스|교보문고|영풍문고|알라딘|예스24|YES24|서점|APPLE\.COM|구글플레이|GOOGLE/i, '쇼핑']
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
  /** 그 자산의 번호들 (번호 칸 + 예전 '자동 인식 단어'에 적은 숫자) */
  function accNums(a) {
    return AL.splitNums(a.num).concat((a.keys || []).filter(function (k) { return /^[\d*\-\s]{3,}$/.test(String(k).trim()); }));
  }
  /**
   * 문자·알림·캡쳐에서 본 정보로 자산 찾기
   * @param q {inst 기관, kind card|bank|invest, tail 끝자리, acct 계좌번호, text 글 전체}
   * @return {id, sure} sure=false 이면 같은 은행 계좌가 여러 개라 확실하지 않아요
   */
  function matchAccountInfo(q) {
    q = q || {};
    var R = DB.rules.accounts, inst = q.inst || '', seen = [q.acct, q.tail].filter(Boolean);
    var text = normKey(q.text || ''), scored = [];
    DB.accounts.forEach(function (a) {
      if (a.hidden) return;
      var s = 0, instHit = false, ns = 0, conflict = false;
      if (inst) {
        if (a.inst === inst || (a.keys || []).indexOf(inst) >= 0) { s += 5; instHit = true; }
        else if (normKey(a.name).indexOf(normKey(inst)) >= 0) { s += 3; instHit = true; }
      }
      var nums = accNums(a);
      seen.forEach(function (sv) { nums.forEach(function (n) { var v = AL.numScore(sv, n); if (v < 0) conflict = true; else if (v > ns) ns = v; }); });
      if (ns >= 2) s += 4 + Math.min(ns, 6);
      else if (conflict) s -= 8;
      // 글에 계좌 별명(예: 생활비통장)이 보이면
      if (text) {
        var nm = normKey(a.name);
        if (nm.length >= 2 && nm !== normKey(a.inst || '') && nm !== normKey(inst) && text.indexOf(nm) >= 0) s += 3;
      }
      if (!instHit && ns < 2 && s < 3) return;
      if (q.kind === 'card' && a.group !== 'card') s -= 2;
      else if (q.kind && q.kind !== 'card' && a.group === 'card') s -= 2;
      // 같은 은행 대출은 '대출·이자' 글이 있을 때만 (보통 출금이 대출로 가지 않게)
      if (a.group === 'loan' && ns < 2 && !LOAN_WORD.test(q.text || '')) s -= 3;
      // 통장 안 주머니는 문자에 그 이름이 있을 때만
      if (a.parentId && ns < 2 && !(text && normKey(a.name).length >= 2 && text.indexOf(normKey(a.name)) >= 0)) s -= 4;
      if (s > 0) scored.push({ a: a, s: s, ns: ns });
    });
    // 직접 골라서 배운 것 (번호가 다르다고 나오지 않을 때만)
    var key = inst + (q.tail ? '#' + q.tail : '');
    var ra = inst && R[key] ? accById(R[key]) : null;
    if (ra && !ra.hidden) {
      var rn = accNums(ra);
      var bad = seen.some(function (sv) { return rn.some(function (n) { return AL.numScore(sv, n) < 0; }) && !rn.some(function (n) { return AL.numScore(sv, n) >= 2; }); });
      if (!bad) return { id: ra.id, sure: true };
    }
    scored.sort(function (x, y) { return y.s - x.s; });
    if (!scored.length) return { id: inst && R[inst] && accById(R[inst]) ? R[inst] : '', sure: false };
    var top = scored[0], second = scored[1];
    return { id: top.a.id, sure: !second || top.s > second.s, num: top.ns >= 2 };
  }
  function matchAccount(inst, tail, extra) {
    return matchAccountInfo(Object.assign({ inst: inst, tail: tail }, extra || {})).id;
  }
  /** 카드값 출금 문자: 어느 계좌에서 어느 카드로 */
  function cardPayTarget(p, own) {
    var ownA = accById(own), card = '', bank = own;
    var credit = function (a) { return !a.hidden && a.group === 'card' && a.cardKind !== 'check'; };
    if (ownA && ownA.group === 'card') { card = own; bank = accById(ownA.payAccountId) ? ownA.payAccountId : ''; }
    else if (p.cardInst) {
      var cands = DB.accounts.filter(function (a) { return credit(a) && (a.inst === p.cardInst || (a.keys || []).indexOf(p.cardInst) >= 0 || normKey(a.name).indexOf(normKey(p.cardInst)) >= 0); });
      var linked = cands.filter(function (a) { return own && a.payAccountId === own; });
      card = (linked[0] || cands[0] || {}).id || '';
    }
    if (!card && own) {
      var l2 = DB.accounts.filter(function (a) { return credit(a) && a.payAccountId === own; });
      if (l2.length === 1) card = l2[0].id;
    }
    return { card: card, bank: bank };
  }
  /** 카드사 결제 예정 안내 → 어느 카드, 언제, 얼마 */
  function billSuggest(p) {
    var card = p.cardInst ? matchAccountInfo({ inst: p.cardInst, kind: 'card', tail: p.tail }).id : '';
    var a = accById(card), due = p.date;
    if (!due && a && a.payDay) { var nc = AL.nextCycles(a, today(), 1)[0]; if (nc) due = nc.pay; }
    return { type: 'bill', amount: p.amount || 0, cancel: false, date: due || '', time: '', accountId: a && a.group === 'card' ? card : '', toAccountId: '', categoryId: '', memo: '', side: 'from' };
  }
  function suggestFor(p, flatText) {
    var s = {
      type: p.type === 'income' ? 'income' : 'expense', amount: p.amount || 0, cancel: !!p.cancel,
      date: p.date || today(), time: p.time || '', accountId: '', toAccountId: '', categoryId: '',
      memo: p.merchant || '', side: 'from', months: p.months > 1 ? p.months : 1
    };
    if (p.bill) return billSuggest(p);
    var mi = matchAccountInfo({ inst: p.inst, kind: p.instKind, tail: p.tail, acct: p.acct, text: flatText });
    var own = mi.id;
    s.accountId = own;
    s.unsure = !!own && !mi.sure;
    // 통장 ↔ 주머니(세이프박스·나눠모으기·저금통)로 옮긴 돈 → 이체
    if (p.pocket) {
      var pf = pocketFor(p, own, flatText);
      if (pf) {
        var ppa = parentOf(pf.a), inn = p.pocket.dir !== 'out';
        return { type: 'transfer', amount: p.amount || 0, cancel: false, date: s.date, time: s.time, accountId: inn ? ppa.id : pf.a.id, toAccountId: inn ? pf.a.id : ppa.id,
          categoryId: '', memo: pf.a.name + (inn ? ' 채우기' : ' 꺼내기'), side: 'from', months: 1, unsure: !pf.sure };
      }
    }
    // 대출 이자·원리금 출금 → 이자(지출) + 원금(대출 갚기)으로 나눠요
    var ln = loanForSms(p, own, flatText);
    if (ln) {
      var la = ln.a, sp = loanSplit(la, p.amount), ownA0 = accById(own);
      var from = ownA0 && ownA0.id !== la.id && !groupOf(ownA0.group).liability ? own : (accById(loanOf(la).payAcc) ? loanOf(la).payAcc : (own === la.id ? la.id : ''));
      return { type: 'loan', loanId: la.id, amount: p.amount || 0, interest: sp.interest, principal: sp.principal, date: s.date, time: s.time, accountId: from, memo: la.name + ' 이자', unsure: !ln.sure, cancel: false };
    }
    // 카드값이 빠져나간 문자 → 지출이 아니라 계좌에서 카드로 이체 (지출을 두 번 세지 않게)
    if (p.cardPay) {
      var cp = cardPayTarget(p, own);
      if (cp.card) {
        s.type = 'transfer'; s.accountId = cp.bank; s.toAccountId = cp.card; s.side = 'from'; s.categoryId = '';
        s.memo = accName(cp.card) + ' 카드값';
        return s;
      }
    }
    var ownA = accById(own);
    if (ownA && ownA.group !== 'card' && p.type !== 'income' && /체크\s*카드|체크\s*출금/.test(flatText || '')) {
      var chk = DB.accounts.filter(function (a) { return !a.hidden && a.group === 'card' && a.cardKind === 'check' && a.payAccountId === own; });
      if (chk.length === 1) s.accountId = chk[0].id;
    }
    var rule = findMerchantRule(p.merchant);
    var other, cpx = !rule ? ownCounterpart(p, own, flatText) : null;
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
    } else if (cpx && (cpx.id || cpx.mine)) {
      // 내 다른 계좌(번호·은행)나 내 이름이 보이면 수입·지출이 아니라 이체
      other = cpx.id && cpx.id !== own ? cpx.id : '';
      s.type = 'transfer'; s.categoryId = '';
      if (p.type === 'income') { s.accountId = other; s.toAccountId = own; s.side = 'to'; }
      else s.toAccountId = other;
      s.memo = cpx.mine ? '내 계좌끼리 이체' : (p.merchant || '이체');
      s.ownTr = true;
    }
    if (s.type !== 'transfer' && !s.categoryId) {
      s.categoryId = dictCategory(p.merchant || '', s.type);
      if (!s.categoryId && s.type === 'income') s.categoryId = dictCategory(flatText || '', 'income');
    }
    if (p.fcur && p.famt) {
      s.cur = p.fcur; s.famt = p.famt; s.rate = curRate(p.fcur);
      if (!s.amount && s.rate) s.amount = Math.round(p.famt * s.rate);
    }
    return s;
  }
  /** 내 이름 (더보기에서 적어요): 알림에 이 이름이 받는 사람·보낸 사람으로 나오면 내 계좌끼리 이체 */
  function myNames() { return String(DB.settings.myNames || '').split(/[,\s]+/).map(function (x) { return x.trim(); }).filter(function (x) { return x.length >= 2; }); }
  function mentionsMyName(p, text) {
    var names = myNames(), t = String(text || '');
    if (!names.length) return false;
    var m = normKey(p.merchant || '');
    return names.some(function (n) {
      var k = normKey(n);
      if (m && (m === k || m.indexOf(k) >= 0) && m.length <= k.length + 4) {
        // 맨 앞의 'OOO님'은 은행이 나를 부르는 말이라 빼요 (예: [KB국민] 홍길동님 12/19 입금…)
        var re = new RegExp(n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'), mm, other = false;
        while ((mm = re.exec(t))) { if (!(mm.index < 20 && /^\s*님(\s|$)/.test(t.slice(mm.index + n.length)))) { other = true; break; } }
        return other;
      }
      return false;
    });
  }
  /** 알림에 나온 상대 계좌가 내 자산인지: 계좌번호 > 은행 이름 > 내 이름 */
  function ownCounterpart(p, own, text) {
    if (p.cardPay || p.bill || p.trade || p.pocket || !(p.amount > 0)) return null;
    var t = String(text || ''), ownA = accById(own), nums = t.match(/\d{2,6}-[\d*]{2,6}-[\d*]{1,8}(-[\d*]{1,8})?/g) || [];
    var cands = DB.accounts.filter(function (a) { return !a.hidden && a.id !== own && a.group !== 'card' && !groupOf(a.group).liability; });
    for (var i = 0; i < nums.length; i++) {
      if (ownA && accNums(ownA).some(function (n) { return AL.numScore(nums[i], n) >= 2; })) continue;
      var hit = cands.filter(function (a) { return accNums(a).some(function (n) { return AL.numScore(nums[i], n) >= 2; }); });
      if (hit.length === 1) return { id: hit[0].id, mine: true };
    }
    var mine = mentionsMyName(p, t);
    if (p.counterInst) {
      var same = cands.filter(function (a) { return a.inst === p.counterInst && !parentOf(a); });
      if (same.length === 1) return { id: same[0].id, mine: mine };
      var m = matchAccount(p.counterInst, '');
      if (m && m !== own && accById(m) && accById(m).group !== 'card') return { id: m, mine: mine };
    }
    return mine ? { id: '', mine: true } : null;
  }
  /** 같은 이체의 출금 알림과 입금 알림(내 두 계좌)을 하나로 묶어요 */
  var noPairIds = {};
  function pairSide(x) {
    if (!x || x.local || x.touched || noPairIds[x.id] || !x.s || !x.p || !(x.p.amount > 0)) return null;
    var p = x.p, s = x.s;
    if (p.cardPay || p.bill || p.trade || p.pocket || p.cancel || s.type === 'loan' || s.type === 'bill') return null;
    var dir = p.type === 'income' ? 'in' : 'out';
    var acc = s.type === 'transfer' ? (dir === 'in' ? s.toAccountId : s.accountId) : s.accountId;
    var a = accById(acc);
    if (!a || a.group === 'card' || groupOf(a.group).liability) return null;
    return { dir: dir, acc: acc };
  }
  function pairOwnTransfers(items) {
    var twinIds = {};
    items.forEach(function (x) { if (x.twin) twinIds[x.twin.id] = 1; });
    items = items.filter(function (x) { return !twinIds[x.id]; });
    items.forEach(function (o) {
      if (o.twin) return;
      var so = pairSide(o);
      if (!so || so.dir !== 'out') return;
      var match = items.filter(function (i) {
        if (i === o || i.twin || twinIds[i.id]) return false;
        var si = pairSide(i);
        return si && si.dir === 'in' && si.acc !== so.acc && i.p.amount === o.p.amount && Math.abs((i.ts || 0) - (o.ts || 0)) <= 15 * 60 * 1000;
      })[0];
      if (!match) return;
      var si = pairSide(match);
      o.twin = match; twinIds[match.id] = 1;
      o.s = Object.assign({}, o.s, { type: 'transfer', accountId: so.acc, toAccountId: si.acc, categoryId: '', side: 'from', memo: '내 계좌끼리 이체', unsure: false, ownTr: true });
    });
    return items.filter(function (x) { return !twinIds[x.id]; });
  }
  function learnFrom(item, f) {
    var p = item.p;
    var sideAcc = f.type === 'transfer' ? (f.side === 'to' ? f.toAccountId : f.accountId) : f.accountId;
    if (p.inst && sideAcc) DB.rules.accounts[p.inst + (p.tail ? '#' + p.tail : '')] = sideAcc;
    // 번호·은행을 배워 둬요: 다음부터 같은 번호는 이 자산으로 (자산 수정에서 볼 수 있어요)
    var la = accById(sideAcc), seenNo = p.acct || p.tail;
    if (la) {
      if (!la.inst && p.inst && instKindFor(la.group) === (p.instKind === 'invest' ? 'invest' : p.instKind === 'card' ? 'card' : 'bank')) la.inst = p.inst;
      if (seenNo && AL.maskOf(seenNo).replace(/\*/g, '').length >= 2 && AL.splitNums(la.num).length < 6 &&
          !accNums(la).some(function (n) { return AL.numScore(seenNo, n) >= 2; })) {
        la.num = (la.num ? la.num + ', ' : '') + seenNo;
      }
    }
    if (p.cardPay) return;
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
  var ratesTried = false;
  function loadPending() {
    var arr = [];
    try { arr = JSON.parse(nativeCall('getPending') || '[]'); } catch (e) { arr = []; }
    if (!Array.isArray(arr)) arr = [];
    var seen = {}; DB.seen.forEach(function (h) { seen[h] = 1; });
    DB.transactions.forEach(function (t) { if (t.srcHash) seen[t.srcHash] = 1; });
    var old = {}; pendingItems.forEach(function (x) { old[x.id] = x; });
    var remove = [], items = [], dirty = false, needRates = false;
    arr.sort(function (a, b) { return (a.ts || 0) - (b.ts || 0); });
    arr.forEach(function (it) {
      if (old[it.id]) { items.push(old[it.id]); return; }
      var label = it.sender || '';
      var p = window.FinParser.parse(it.body, it.ts, label);
      if (seen[p.hash]) { remove.push(it.id); return; }
      if (p.ignore) { remove.push(it.id); markSeen(p.hash); dirty = true; return; }
      // 주머니로 옮긴 알림인데 그런 주머니가 없으면 담지 않아요
      if (p.pocket && !p.pocketTx && !hasPocketFor(p)) { remove.push(it.id); markSeen(p.hash); dirty = true; return; }
      var twin = items.filter(function (x) {
        return p.amount > 0 && x.p.amount === p.amount && x.p.date === p.date && x.p.time && x.p.time === p.time &&
          x.p.type === p.type && (x.p.merchant === p.merchant || (x.p.inst && x.p.inst === p.inst));
      })[0];
      if (twin) { remove.push(it.id); return; }
      if (p.fcur && ensureCurrency(p.fcur) && !curRate(p.fcur)) { needRates = true; dirty = true; }
      var flat = String(it.body || '').replace(/\s+/g, ' ');
      items.push({ id: it.id, source: it.source || 'sms', sender: label, body: it.body, ts: it.ts, p: p, s: suggestFor(p, flat) });
    });
    items = pairOwnTransfers(items);
    if (remove.length) nativeCall('removePending', JSON.stringify(remove));
    if (dirty) save();
    if (needRates && !ratesTried) { ratesTried = true; fetchRates(true); }
    var oldFx = {};
    localPending.forEach(function (x) { if (x.source === 'fixed') oldFx[x.id] = x; });
    localPending.forEach(function (x) { if (x.source === 'loan') oldFx[x.id] = x; });
    localPending = localPending.filter(function (x) { return x.source !== 'fixed' && x.source !== 'loan'; })
      .concat(fixedSuggestions().map(function (x) { return oldFx[x.id] || x; }))
      .concat(loanSuggestions().map(function (x) { return oldFx[x.id] || x; }));
    pendingItems = items.concat(localPending);
    pendingItems.forEach(function (x) { x.dup = isLikelyRecorded(x); });
    updateBadge();
  }
  function refreshSuggestions() {
    pendingItems.forEach(function (x) {
      if (x.touched) return;
      var keep = x.twin && x.s && x.s.type === 'transfer' ? { accountId: x.s.accountId, toAccountId: x.s.toAccountId } : null;
      x.s = suggestFor(x.p, String(x.body || '').replace(/\s+/g, ' '));
      if (keep && accById(keep.accountId) && accById(keep.toAccountId)) x.s = Object.assign(x.s, keep, { type: 'transfer', categoryId: '', side: 'from', memo: '내 계좌끼리 이체', unsure: false, ownTr: true });
      x.dup = isLikelyRecorded(x);
    });
    if (pendingSheet) renderPendingSheet(pendingSheet);
  }
  function isLikelyRecorded(x) {
    if (x.s && x.s.type === 'bill') return false;
    if (x.s && x.s.type === 'loan') {
      var la = accById(x.s.loanId);
      if (x.source !== 'loan' && la && la.loan && la.loan.paid && la.loan.paid >= ymOf(x.s.date)) return true;
    }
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
    pendingItems = pendingItems.filter(function (x) { return x !== item && x !== item.twin; });
    localPending = localPending.filter(function (x) { return x !== item; });
    var ids = item.local ? [] : [item.id];
    if (item.twin) { markSeen(item.twin.p.hash); if (!item.twin.local) ids.push(item.twin.id); }
    if (ids.length) nativeCall('removePending', JSON.stringify(ids));
    updateBadge();
  }
  function markFixedDone(item) {
    if (!item.fixedId) return;
    var fx = DB.fixed.filter(function (x) { return x.id === item.fixedId; })[0];
    if (fx) fx.last = item.ym;
  }
  /** 결제 예정 안내 → 카드에 '다음 결제 금액'으로 저장 (내역은 아니에요) */
  function saveBill(item, quiet) {
    var f = item.s, a = accById(f.accountId);
    if (!a || a.group !== 'card') { if (!quiet) toast('어느 카드인지 골라 주세요'); return false; }
    if (!(num(f.amount) > 0)) { if (!quiet) toast('금액을 확인해 주세요'); return false; }
    var due = f.date || ((AL.nextCycles(a, today(), 1)[0] || {}).pay) || '';
    if (!due) { if (!quiet) toast('결제일을 넣어 주세요'); return false; }
    a.bill = { amount: Math.round(num(f.amount)), due: due, at: today() };
    markSeen(item.p.hash);
    removePendingItem(item);
    save();
    return true;
  }
  /** 체크카드를 고르면: 돈은 연결 계좌에서 빠지고, 카드는 실적용으로 적어 둬요 */
  function checkCardSplit(type, accId) {
    var a = accById(accId);
    if (type !== 'transfer' && a && a.group === 'card' && a.cardKind === 'check' && accById(a.payAccountId)) return { accountId: a.payAccountId, cardId: a.id };
    return { accountId: accId, cardId: '' };
  }
  /** 문자에 찍힌 잔액: 처음 쓰는 계좌면 그 잔액으로 맞춰요 */
  function applySmsBalance(t, quiet) {
    var ba = accById(t.balAcc);
    if (!ba || groupOf(ba.group).liability || (ba.currency || 'KRW') !== 'KRW' || Number(ba.initial)) return;
    var others = DB.transactions.some(function (x) { return x !== t && (x.accountId === ba.id || x.toAccountId === ba.id); });
    if (others) return;
    var cb = computeBalances()[ba.id] || 0;
    ba.initial = (Number(ba.initial) || 0) + (t.bal - cb);
    if (!quiet) setTimeout(function () { toast('문자에 찍힌 잔액으로 ‘' + ba.name + '’ 잔액을 맞췄어요'); }, 900);
  }
  /** 문자로 들어온 출금이 고정 지출(관리비·이자 등)과 같으면 이번 달 낸 걸로 표시해요 (예정 출금에서 두 번 세지 않게) */
  function linkFixed(rec) {
    if (rec.fixedId || rec.amount <= 0 || (rec.type !== 'expense' && rec.type !== 'transfer')) return;
    var d = parseYmd(rec.date), ym = d.getFullYear() + '-' + pad(d.getMonth() + 1);
    var f = DB.fixed.filter(function (x) {
      if (!x.active || x.last === ym || x.amount !== rec.amount || (x.type || 'expense') !== rec.type) return false;
      if (x.accountId && x.accountId !== rec.accountId && x.accountId !== rec.cardId) return false;
      var due = parseYmd(fixedDue(x, d.getFullYear(), d.getMonth() + 1));
      return Math.abs(due - d) <= 7 * 864e5;
    })[0];
    if (!f) return;
    rec.fixedId = f.id;
    f.last = ym;
    localPending = localPending.filter(function (x) { return x.fixedId !== f.id; });
  }
  function registerPending(item, quiet) {
    var f = item.s;
    if (f.type === 'bill') return saveBill(item, quiet);
    if (f.type === 'loan') return registerLoan(item, quiet);
    if (f.cur && f.famt && !num(f.amount) && f.rate) f.amount = Math.round(f.famt * f.rate);
    var amt = Math.abs(num(f.amount));
    if (!amt) { if (!quiet) toast('금액을 확인해 주세요'); return false; }
    if (!f.accountId || !accById(f.accountId)) { if (!quiet) toast(f.type === 'income' ? '입금 자산을 골라 주세요' : '자산을 골라 주세요'); return false; }
    if (f.type === 'transfer' && (!f.toAccountId || f.toAccountId === f.accountId)) { if (!quiet) toast('받는 자산을 골라 주세요'); return false; }
    var cs = checkCardSplit(f.type, f.accountId);
    var rec = {
      id: uid(), type: f.type, amount: f.cancel ? -amt : amt, date: f.date || today(), time: f.time || '',
      accountId: cs.accountId, toAccountId: f.type === 'transfer' ? f.toAccountId : '',
      categoryId: f.type === 'transfer' ? '' : (f.categoryId || ''), memo: f.memo || '',
      source: item.source, srcHash: item.p.hash, created: Date.now()
    };
    if (cs.cardId) rec.cardId = cs.cardId;
    if (f.type === 'expense' && f.months > 1 && !f.cancel) rec.months = f.months;
    if (item.p.balance != null && item.source !== 'fixed') {
      rec.bal = item.p.balance;
      rec.balAcc = f.type === 'transfer' ? (f.side === 'to' ? f.toAccountId : f.accountId) : cs.accountId;
    }
    DB.transactions.push(rec);
    if (item.fixedId) rec.fixedId = item.fixedId;
    else linkFixed(rec);
    if (rec.bal != null) applySmsBalance(rec, quiet);
    if (f.cur && f.cur !== 'KRW' && f.famt) {
      var last = DB.transactions[DB.transactions.length - 1];
      last.cur = f.cur; last.famt = Math.abs(f.famt); last.rate = Math.round(amt / Math.abs(f.famt) * 10000) / 10000;
    }
    markFixedDone(item);
    if (item.source !== 'fixed') learnFrom(item, f);
    markSeen(item.p.hash);
    removePendingItem(item);
    save();
    return true;
  }
  function registerLoan(item, quiet) {
    var f = item.s, la = accById(f.loanId);
    if (!la || !isLoan(la)) { if (!quiet) toast('어느 대출인지 골라 주세요'); return false; }
    var it = Math.round(num(f.interest)), pr = Math.round(num(f.principal));
    if (!(it > 0) && !(pr > 0)) { if (!quiet) toast('금액을 확인해 주세요'); return false; }
    if ((pr > 0 || accType(la) !== '마이너스통장') && (!f.accountId || f.accountId === la.id)) { if (!quiet) toast((pr > 0 ? '원금' : '이자') + '이 빠진 통장을 골라 주세요'); return false; }
    recordLoanPayment(la, { date: f.date, time: f.time, interest: it, principal: pr, from: f.accountId, source: item.source, srcHash: item.p.hash, bal: item.source !== 'loan' ? item.p.balance : null, quiet: quiet });
    if (item.source !== 'loan' && item.source !== 'fixed' && item.p.inst && f.accountId && f.accountId !== la.id) DB.rules.accounts[item.p.inst + (item.p.tail ? '#' + item.p.tail : '')] = f.accountId;
    markSeen(item.p.hash);
    removePendingItem(item);
    save();
    return true;
  }
  function ignorePending(item) {
    if (item.source === 'loan') { var la = accById(item.loanId); if (la) { la.loan = Object.assign({}, la.loan || {}); if (!la.loan.paid || la.loan.paid < item.ym) la.loan.paid = item.ym; } }
    markFixedDone(item);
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
    var tm = $('.tb-mail');
    if (tm) {
      var ti = $('.tbadge', tm);
      if (n) { if (!ti) { ti = document.createElement('i'); ti.className = 'tbadge'; tm.appendChild(ti); } ti.textContent = n > 99 ? '99+' : String(n); }
      else if (ti) ti.remove();
    }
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
    var calMode = tab === 'ledger' && lview() === 'cal';
    var quick = $('#quick'), fab = $('#fab');
    if (quick) {
      quick.style.display = tab === 'ledger' && !calMode ? '' : 'none';
      var qi = $('#qInput');
      if (qi) qi.placeholder = lview() === 'memo' ? '메모를 적고 ＋' : '커피 4,000원';
    }
    if (fab) fab.style.display = calMode ? '' : 'none';
    document.body.classList.toggle('has-quick', tab === 'ledger' && !calMode);
    document.body.classList.toggle('has-fab', calMode);
    updateBadge();
    var sb = $('#nav button[data-tab="settings"]');
    if (sb) sb.classList.toggle('dot', !!(DB.settings.update && DB.settings.update.tag));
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
    if (perspectiveAcc && t.cardId === perspectiveAcc && t.accountId !== perspectiveAcc) perspectiveAcc = null;
    var icon, title, sub, cls, sign;
    var abs = Math.abs(t.amount);
    if (t.type === 'trade') {
      icon = t.side === 'sell' ? '💰' : '📈';
      title = (t.name || t.code || '주식') + (t.side === 'sell' ? ' 매도' : ' 매수');
      sub = numStr(t.qty, 4) + '주 × ' + fmtCur(t.price, t.cur || 'KRW') + ' · ' + (t.accountId ? accName(t.accountId) : '계좌 미지정') +
        (t.side === 'sell' && t.pl ? ' · 손익 ' + (t.pl > 0 ? '+' : '') + fmtCur(t.pl, t.cur || 'KRW') : '');
      cls = 'tr'; sign = t.side === 'sell' ? '+' : '-';
      return '<button class="tx" data-act="editTx" data-id="' + t.id + '"><span class="tx-ic">' + icon + '</span>' +
        '<span class="tx-main"><span class="tx-title">' + esc(title) + '</span><span class="tx-sub">' + esc(sub) + '</span></span>' +
        '<span class="tx-amt ' + cls + '">' + sign + (t.cur && t.cur !== 'KRW' ? fmtCur(t.famt || 0, t.cur) : won(abs)) + '</span></button>';
    }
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
      sub = catLabel(t.categoryId) + ' · ' + (t.cardId && accById(t.cardId) ? accName(t.cardId) + ' (' + accName(t.accountId) + ')' : accName(t.accountId));
      if (t.months > 1) sub += ' · ' + t.months + '개월';
      cls = t.type === 'income' ? 'inc' : 'exp';
      var positive = t.type === 'income' ? t.amount >= 0 : t.amount < 0;
      sign = positive ? '+' : '-';
      if (t.amount < 0) sub += ' · 취소';
    }
    if (t.cur && t.famt) sub += ' · ' + fmtCur(t.amount < 0 ? -Math.abs(t.famt) : t.famt, t.cur);
    return '<button class="tx" data-act="editTx" data-id="' + t.id + '"><span class="tx-ic">' + icon + '</span>' +
      '<span class="tx-main"><span class="tx-title">' + esc(title) + '</span><span class="tx-sub">' + esc(sub) + '</span></span>' +
      '<span class="tx-amt ' + cls + '">' + sign + won(abs) + '</span></button>';
  }
  // ================= 가계부 화면 (일일·달력·월별·결산·메모) =================
  var IC = {
    left: '<svg viewBox="0 0 24 24" class="ic"><path d="M15 5l-7 7 7 7"/></svg>',
    right: '<svg viewBox="0 0 24 24" class="ic"><path d="M9 5l7 7-7 7"/></svg>',
    mail: '<svg viewBox="0 0 24 24" class="ic"><rect x="3" y="5.5" width="18" height="13" rx="2.5"/><path d="M4 7.5l8 5.5 8-5.5"/></svg>',
    search: '<svg viewBox="0 0 24 24" class="ic"><circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5 5"/></svg>',
    plus: '<svg viewBox="0 0 24 24" class="ic"><path d="M12 5v14M5 12h14"/></svg>'
  };
  var LVIEWS = [['daily', '일일'], ['cal', '달력'], ['month', '월별'], ['close', '결산'], ['memo', '메모']];
  function lview() {
    var v = DB.settings.ledgerView;
    if (v === 'list') v = 'daily';
    return LVIEWS.some(function (x) { return x[0] === v; }) ? v : 'daily';
  }
  var yearOffset = 0;
  /** 화면 맨 위 줄: ‹ 2026년 12월 ›  …  아이콘들 */
  function topbar(title, sub, o) {
    o = o || {};
    return '<header class="topbar">' +
      (o.prev ? '<button class="icon-btn" data-act="' + o.prev + '" aria-label="이전">' + IC.left + '</button>' : '<span class="tb-pad"></span>') +
      '<div class="tb-t' + (o.pick ? ' tb-pick' : '') + '"><b>' + esc(title) + '</b>' + (sub ? '<small>' + esc(sub) + '</small>' : '') +
      (o.pick ? '<input type="date" class="day-pick" value="' + esc(o.pick) + '" aria-label="날짜 고르기">' : '') + '</div>' +
      (o.next ? '<button class="icon-btn" data-act="' + o.next + '" aria-label="다음">' + IC.right + '</button>' : '') +
      '<span class="tb-sp"></span>' + (o.tools || '') + '</header>';
  }
  function sumRowHtml(inc, exp) {
    return '<div class="sumrow"><div><span>수입</span><b class="inc">' + won(inc) + '</b></div><div><span>지출</span><b class="exp">' + won(exp) + '</b></div><div><span>합계</span><b>' + won(inc - exp) + '</b></div></div>';
  }
  function sumOf(list) {
    var s = { inc: 0, exp: 0 };
    list.forEach(function (t) { if (t.type === 'income') s.inc += t.amount; else if (t.type === 'expense') s.exp += t.amount; });
    return s;
  }
  function emptyHtml(icon, msg, sub) {
    return '<div class="empty"><div class="empty-ic">' + icon + '</div>' + msg + (sub ? '<br><small>' + sub + '</small>' : '') + '</div>';
  }

  /** 그 날짜가 들어 있는 기간(달)으로 맞춰요 */
  function offsetFor(date) {
    var c = currentYM(), d = parseYmd(date);
    var guess = (d.getFullYear() * 12 + d.getMonth() + 1) - (c.y * 12 + c.m);
    for (var k = guess - 1; k <= guess + 1; k++) { var Pk = viewPeriod(k); if (date >= Pk.start && date <= Pk.end) return k; }
    return guess;
  }
  function dayTitle(d) { var dd = parseYmd(d); return (dd.getMonth() + 1) + '월 ' + dd.getDate() + '일 (' + WEEK[dd.getDay()] + ')'; }
  function renderLedger(v) {
    var mode = lview();
    if (mode === 'daily') { if (!calSel) calSel = today(); viewOffset = offsetFor(calSel); }
    var P = viewPeriod();
    var Y = currentYM().y + yearOffset;
    var n = pendingItems.length;
    var tools = '<button class="icon-btn tb-mail" data-act="openPending" aria-label="자동 인식된 내역">' + IC.mail + (n ? '<i class="tbadge">' + (n > 99 ? '99+' : n) + '</i>' : '') + '</button>' +
      '<button class="icon-btn" data-act="search" aria-label="검색">' + IC.search + '</button>';
    var title = mode === 'month' ? Y + '년' : mode === 'memo' ? '메모' : mode === 'daily' ? dayTitle(calSel) : P.label;
    var sub = mode === 'month' || mode === 'memo' ? '' : mode === 'daily' ? parseYmd(calSel).getFullYear() + '년' + (calSel === today() ? ' · 오늘' : '') :
      (DB.settings.monthStartDay > 1 ? md(P.start) + ' ~ ' + md(P.end) : '');
    var nav = mode === 'memo' ? {} : mode === 'month' ? { prev: 'prevY', next: 'nextY' } : mode === 'daily' ? { prev: 'prevD', next: 'nextD', pick: calSel } : { prev: 'prevP', next: 'nextP' };
    if (mode === 'daily' && calSel !== today()) tools = '<button class="mini today-btn" data-act="goToday">오늘</button>' + tools;
    nav.tools = tools;
    var h = '<div class="sticky">' + topbar(title, sub, nav) +
      '<nav class="subtabs">' + LVIEWS.map(function (x) { return '<button data-act="lview" data-v="' + x[0] + '" class="' + (mode === x[0] ? 'on' : '') + '">' + x[1] + '</button>'; }).join('') + '</nav>';
    var txs = txInRange(P.start, P.end).sort(txSort);
    if (mode === 'month') { var ys = yearSum(Y); h += sumRowHtml(ys.inc, ys.exp); }
    else if (mode === 'daily') { var sd = sumOf(txs.filter(function (t) { return t.date === calSel; })); h += sumRowHtml(sd.inc, sd.exp); }
    else if (mode !== 'memo' && mode !== 'cal') { var s = sumOf(txs); h += sumRowHtml(s.inc, s.exp); }
    h += '</div><div class="content' + (mode === 'cal' ? ' flush' : '') + '">';
    if (dataBroken) h += '<div class="card warn-card">저장된 데이터를 읽지 못했어요. <b>더보기 → 백업 파일로 복원</b>을 해 주세요. 복원하기 전까지는 저장되지 않아요.</div>';
    if (mode !== 'memo' && mode !== 'month') h += shortBannerHtml();
    if (n && mode !== 'memo' && mode !== 'cal') h += '<button class="pending-banner" data-act="openPending">📩 자동 인식된 내역 <b>' + n + '건</b> 확인하기<span>›</span></button>';
    if (!DB.settings.welcomeDone && mode === 'daily') {
      h += '<div class="card welcome"><h3>👋 처음 오셨네요</h3><ol>' +
        '<li>쓰는 은행·카드를 자산으로 추가해요 <button class="mini" data-act="addAccount">자산 추가</button></li>' +
        '<li>문자·알림 읽기를 허용해요 <button class="mini" data-act="goAuto">자동 인식 설정</button></li>' +
        '<li>결제하면 위의 ✉️에 “자동 인식된 내역”이 쌓여요. 확인하고 <b>등록</b>만 누르면 끝!</li>' +
        '<li>직접 쓸 때는 아래 칸에 <b>커피 4,000원</b>처럼 적고 ＋를 눌러요</li></ol>' +
        '<button class="link" data-act="welcomeDone">이 안내 닫기</button></div>';
    }
    if (mode === 'daily') h += livingLineHtml();
    if (mode === 'daily') h += dailyHtml(txs);
    else if (mode === 'cal') h += calendarHtml(P, txs);
    else if (mode === 'month') h += monthlyHtml(Y);
    else if (mode === 'close') h += closeHtml(P, txs);
    else h += memoHtml();
    v.innerHTML = h + '</div>';
  }

  // ---------- 일일 ----------
  function dailyHtml(txs) {
    var list = txs.filter(function (t) { return t.date === calSel; });
    var fx = fixedDueMap(calSel, calSel)[calSel];
    var h = fx ? '<p class="hint">📌 고정 지출 예정: ' + esc(fx.join(', ')) + '</p>' : '';
    if (!list.length) return h + emptyHtml('📒', '이 날은 내역이 없어요.', '아래 칸에 “커피 4,000원”처럼 적고 ＋를 눌러 보세요');
    return h + '<div class="card list day-list">' + list.map(function (t) { return txRowHtml(t); }).join('') + '</div>';
  }

  // ---------- 달력 ----------
  var calSel = null;
  /** 달력 칸에 들어갈 짧은 금액: 4,500 / 1.2만 / 120만 / 1.5억 */
  function calWon(n) {
    var a = Math.abs(Math.round(n));
    if (a >= 100000000) return (Math.floor(a / 10000000) / 10) + '억';
    if (a >= 1000000) return Math.floor(a / 10000) + '만';
    if (a >= 10000) return (Math.floor(a / 1000) / 10) + '만';
    return won(a);
  }
  /** 기간 안에서 아직 안 낸 고정 지출 예정일 → [이름] */
  function fixedDueMap(start, end) {
    var t0 = today(), out = {};
    var ps = parseYmd(start), pe = parseYmd(end);
    for (var ym = { y: ps.getFullYear(), m: ps.getMonth() + 1 }; ym.y * 12 + ym.m <= pe.getFullYear() * 12 + pe.getMonth() + 1; ym = nextYM(ym.y, ym.m, 1)) {
      DB.fixed.forEach(function (f) {
        if (!f.active || !f.day || f.type === 'income') return;
        var due = fixedDue(f, ym.y, ym.m);
        if (due < start || due > end || due < t0 || f.last === ym.y + '-' + pad(ym.m)) return;
        (out[due] = out[due] || []).push(f.name);
      });
    }
    DB.accounts.forEach(function (a) {
      if (a.hidden) return;
      cardBills(a, start > t0 ? start : t0, end).forEach(function (b) {
        if (b.paid || b.date < start || b.date > end) return;
        (out[b.date] = out[b.date] || []).push(a.name + ' 카드값 ' + won(b.amount) + '원');
      });
    });
    return out;
  }
  /** 그날 쓴 분류 이모티콘 (금액이 큰 순서로 4개까지) */
  function calIcons(sm) {
    if (!sm || !sm.icons) return '';
    var list = Object.keys(sm.icons).sort(function (a, b) { return sm.icons[b] - sm.icons[a]; });
    if (!list.length) return '';
    return '<span class="cal-ics">' + list.slice(0, 4).join('') + (list.length > 4 ? '<small>+' + (list.length - 4) + '</small>' : '') + '</span>';
  }
  var CAL_EMPTY_IC = '<svg viewBox="0 0 24 24" class="ic"><rect x="4" y="5" width="16" height="15" rx="2.5"/><path d="M8 3v4M16 3v4M4 10h16M8 13.5h8M8 16.5h5"/></svg>';
  function calendarHtml(P, txs) {
    var t0 = today(), byDay = {};
    if (!calSel || calSel < P.start || calSel > P.end) calSel = (t0 >= P.start && t0 <= P.end) ? t0 : P.start;
    txs.forEach(function (t) {
      var d = byDay[t.date] || (byDay[t.date] = { inc: 0, exp: 0, icons: {} });
      if (t.type === 'income') d.inc += t.amount; else if (t.type === 'expense') d.exp += t.amount;
      if (t.type === 'income' || t.type === 'expense') { var ic = catIcon(t.categoryId); d.icons[ic] = (d.icons[ic] || 0) + Math.abs(t.amount); }
    });
    var fixedOn = fixedDueMap(P.start, P.end);
    var tot = sumOf(txs);
    // 이번 달 합계
    var h = '<div class="cal-sum"><div><span>' + (t0 >= P.start && t0 <= P.end ? '이번 달 합계' : P.m + '월 합계') + '</span><b>' + won(tot.inc - tot.exp) + '</b></div>' +
      '<div class="cal-sum-r"><span class="inc">' + won(tot.inc) + '</span><span class="exp">' + won(tot.exp) + '</span></div></div>' +
      (DB.settings.livingGoal > 0 ? '<div class="cal-living">' + livingLineHtml() + '</div>' : '');
    // 달력 (첫 요일: 월요일 기본, 더보기에서 일요일로 바꿀 수 있어요)
    var w0 = DB.settings.weekStart === 'sun' ? 0 : 1;
    var names = [];
    for (var i = 0; i < 7; i++) names.push(WEEK[(w0 + i) % 7]);
    var ps = parseYmd(P.start), pe = parseYmd(P.end);
    var gs = addDays(ps, -((ps.getDay() - w0 + 7) % 7)), ge = addDays(pe, 6 - ((pe.getDay() - w0 + 7) % 7));
    h += '<div class="calx"><div class="calx-head">' + names.map(function (n) { return '<span>' + n + '</span>'; }).join('') + '</div><div class="calx-grid">';
    for (var d = gs; d <= ge; d = addDays(d, 1)) {
      var k = ymd(d);
      if (k < P.start || k > P.end) { h += '<span class="cx-d empty"></span>'; continue; }
      var sm = byDay[k];
      var label = ((k === P.start && d.getDate() !== 1) || (d.getDate() === 1 && k !== P.start)) ? (d.getMonth() + 1) + '.' + d.getDate() : String(d.getDate());
      h += '<button class="cx-d' + (k === calSel ? ' sel' : '') + (k === t0 ? ' today' : '') + '" data-act="calDay" data-d="' + k + '">' +
        '<span class="cx-n">' + label + '</span>' + (fixedOn[k] ? '<span class="cx-f">📌</span>' : '') + calIcons(sm) +
        (sm && sm.exp ? '<span class="cx-e">' + calWon(sm.exp) + '</span>' : '') +
        (sm && sm.inc ? '<span class="cx-i">+' + calWon(sm.inc) + '</span>' : '') + '</button>';
    }
    h += '</div></div>';
    // 고른 날 내역
    // 이체·주식 거래는 달력에서 빼요 (일일 화면에는 있어요)
    var dd = parseYmd(calSel), dayAll = txs.filter(function (t) { return t.date === calSel; }), list = dayAll.filter(function (t) { return t.type === 'income' || t.type === 'expense'; }), ds = sumOf(list);
    var hiddenN = dayAll.length - list.length;
    h += '<div class="cx-day"><div class="cx-day-h"><b>' + (dd.getMonth() + 1) + '월 ' + dd.getDate() + '일 (' + WEEK[dd.getDay()] + ')</b><span>' +
      (ds.inc ? '<span class="inc">+' + won(ds.inc) + '</span>' : '') + (ds.exp ? '<span class="exp">-' + won(ds.exp) + '</span>' : '') + '</span></div>';
    if (fixedOn[calSel]) h += '<p class="cx-note">📌 고정 지출 예정: ' + esc(fixedOn[calSel].join(', ')) + '</p>';
    h += list.length ? '<div class="cx-list">' + list.map(function (t) { return txRowHtml(t); }).join('') + '</div>'
      : '<div class="cx-empty">' + CAL_EMPTY_IC + '<p>이 날은 ' + (hiddenN ? '수입·지출이' : '내역이') + ' 없어요.<br>＋ 버튼을 눌러 추가해 보세요.</p></div>';
    if (hiddenN) h += '<button class="link cx-hidden" data-act="calDayAll" data-d="' + calSel + '">⇄ 이체·주식 ' + hiddenN + '건은 달력에서 빼 뒀어요 · 보기 ›</button>';
    return h + '</div>';
  }
  function openDaySheet(d) {
    calSel = d;
    var dd = parseYmd(d);
    openSheet({
      title: (dd.getMonth() + 1) + '월 ' + dd.getDate() + '일 ' + WEEK[dd.getDay()] + '요일',
      render: function (api) {
        function draw() {
          var list = DB.transactions.filter(function (t) { return t.date === d; }).sort(txSort);
          var s = sumOf(list), fx = fixedDueMap(d, d)[d];
          var h = '<div class="sumrow in-sheet"><div><span>수입</span><b class="inc">' + won(s.inc) + '</b></div><div><span>지출</span><b class="exp">' + won(s.exp) + '</b></div><div><span>합계</span><b>' + won(s.inc - s.exp) + '</b></div></div>';
          h += list.length ? '<div class="card list">' + list.map(function (t) { return txRowHtml(t); }).join('') + '</div>' : '<div class="empty small">이 날 내역이 없어요</div>';
          if (fx) h += '<p class="hint">📌 고정 지출 예정: ' + esc(fx.join(', ')) + '</p>';
          h += '<button class="btn primary wide" data-act="add">＋ ' + (dd.getMonth() + 1) + '월 ' + dd.getDate() + '일에 내역 추가</button>';
          api.body.innerHTML = h;
        }
        delegate(api.body, {
          editTx: function (t) { var tx = DB.transactions.filter(function (x) { return x.id === t.getAttribute('data-id'); })[0]; if (tx) openTxForm(tx); },
          add: function () { openTxForm(null, d === today() ? {} : { date: d, time: '' }); }
        });
        api.redraw = draw;
        draw();
      }
    });
  }

  // ---------- 월별 ----------
  function yearMonths(Y) {
    var cur = currentYM(), out = [];
    for (var m = 12; m >= 1; m--) {
      if (Y > cur.y || (Y === cur.y && m > cur.m)) continue;
      var Pm = getPeriod(Y, m), s = sumOf(txInRange(Pm.start, Pm.end));
      out.push({ m: m, P: Pm, inc: s.inc, exp: s.exp });
    }
    return out;
  }
  function yearSum(Y) { var s = { inc: 0, exp: 0 }; yearMonths(Y).forEach(function (r) { s.inc += r.inc; s.exp += r.exp; }); return s; }
  function monthlyHtml(Y) {
    var rows = yearMonths(Y);
    if (!rows.length) return emptyHtml('🗓️', '아직 오지 않은 해예요.');
    var maxExp = Math.max.apply(null, rows.map(function (r) { return r.exp; }).concat([1]));
    return '<div class="card list mlist"><div class="mrow head"><span class="m-l">월</span><span class="m-c">수입</span><span class="m-c">지출</span><span class="m-c">합계</span></div>' +
      rows.map(function (r) {
        return '<button class="mrow" data-act="monthSheet" data-y="' + Y + '" data-m="' + r.m + '"><span class="m-l"><b>' + r.m + '월</b><small>' + md(r.P.start) + '~' + md(r.P.end) + '</small></span>' +
          '<span class="m-c inc">' + won(r.inc) + '</span><span class="m-c exp">' + won(r.exp) + '<i class="m-bar" style="width:' + Math.round(r.exp / maxExp * 100) + '%"></i></span><span class="m-c"><b>' + won(r.inc - r.exp) + '</b></span></button>';
      }).join('') + '</div><p class="hint center-t">달을 누르면 그 달 수입·지출·이체를 모아 보여 줘요</p>';
  }
  /** 내역의 큰 분류 (없으면 '_none') */
  function catKeyOf(t) { var top = catTop(t.categoryId); return top ? top.id : '_none'; }
  /** 통계: 분류 하나의 내역 (기간 P) */
  function openCatSheet(catId, kind, P) {
    var c = catById(catId), name = c ? c.name : '미분류', icon = c ? (c.icon || '📁') : '❔';
    openSheet({
      title: icon + ' ' + name, full: true,
      render: function (api) {
        function draw() {
          var list = txInRange(P.start, P.end).filter(function (t) { return t.type === kind && catKeyOf(t) === catId; }).sort(txSort);
          var tot = 0, subs = {};
          list.forEach(function (t) { tot += t.amount; var sc = catById(t.categoryId), k = sc && sc.parentId ? sc.id : '_self'; subs[k] = (subs[k] || 0) + t.amount; });
          var sk = Object.keys(subs).sort(function (a, b) { return subs[b] - subs[a]; });
          var h = '<p class="hint">' + esc(P.label || '') + ' · ' + md(P.start) + ' ~ ' + md(P.end) + '</p>' +
            '<div class="card"><div class="stat-total"><span>' + (kind === 'expense' ? '지출' : '수입') + ' ' + list.length + '건</span><b class="' + (kind === 'expense' ? 'exp' : 'inc') + '">' + won(tot) + '원</b></div>' +
            (sk.length > 1 || (sk.length === 1 && sk[0] !== '_self') ? sk.map(function (k) { var x = catById(k); return '<div class="crow"><span>' + esc(k === '_self' ? name + ' (소분류 없음)' : (x ? x.name : '?')) + '</span><b>' + won(subs[k]) + '</b></div>'; }).join('') : '') + '</div>';
          var lastD = '';
          h += list.length ? '<div class="card list">' + list.map(function (t) {
            var head = t.date !== lastD ? '<div class="sdate">' + dayTitle(t.date) + '</div>' : '';
            lastD = t.date;
            return head + txRowHtml(t);
          }).join('') + '</div>' : '<div class="empty small">이 기간에 내역이 없어요</div>';
          api.body.innerHTML = h;
        }
        delegate(api.body, {
          editTx: function (t) { var tx = DB.transactions.filter(function (x) { return x.id === t.getAttribute('data-id'); })[0]; if (tx) openTxForm(tx); }
        });
        api.redraw = draw;
        api.opts.onClose = function () { render(); };
        draw();
      }
    });
  }
  /** 한 달 몰아보기: 수입 / 지출 / 이체 / 주식 */
  function openMonthSheet(Y, m) {
    var P = getPeriod(Y, m), tab = 'expense', catSel = '';
    openSheet({
      title: Y + '년 ' + m + '월', full: true,
      render: function (api) {
        function draw() {
          var all = txInRange(P.start, P.end).sort(txSort), S = sumOf(all);
          var by = { income: [], expense: [], transfer: [], trade: [] };
          all.forEach(function (t) { if (by[t.type]) by[t.type].push(t); });
          var trSum = 0; by.transfer.forEach(function (t) { trSum += Math.abs(t.amount); });
          var h = '<p class="hint">' + md(P.start) + ' ~ ' + md(P.end) + '</p>' +
            '<div class="sumrow in-sheet"><div><span>수입</span><b class="inc">' + won(S.inc) + '</b></div><div><span>지출</span><b class="exp">' + won(S.exp) + '</b></div><div><span>합계</span><b>' + won(S.inc - S.exp) + '</b></div></div>';
          var tabs = [['expense', '지출'], ['income', '수입'], ['transfer', '이체'], ['trade', '주식']].filter(function (x) { return x[0] !== 'trade' || by.trade.length; });
          h += '<div class="seg small month-tabs">' + tabs.map(function (x) { return '<button data-act="tab" data-v="' + x[0] + '" class="' + (tab === x[0] ? 'on' : '') + '">' + x[1] + ' ' + by[x[0]].length + '</button>'; }).join('') + '</div>';
          var list = by[tab] || [];
          if (tab === 'expense' || tab === 'income') {
            // 분류별 합계 (누르면 그 분류 내역만)
            var cs = {}, cn = {}, tot = 0;
            list.forEach(function (t) { var k = catKeyOf(t); cs[k] = (cs[k] || 0) + t.amount; cn[k] = (cn[k] || 0) + 1; tot += t.amount; });
            var keys = Object.keys(cs).sort(function (a, b) { return cs[b] - cs[a]; });
            if (catSel && !cs[catSel]) catSel = '';
            if (keys.length) h += '<div class="card mcat">' + keys.map(function (k) {
              var c = catById(k), pct = tot ? Math.round(cs[k] / tot * 100) : 0;
              return '<button class="crow mcat-row' + (catSel === k ? ' on' : '') + '" data-act="cat" data-id="' + k + '"><span>' + (c ? esc((c.icon ? c.icon + ' ' : '') + c.name) : '❔ 미분류') +
                ' <small class="muted">' + pct + '% · ' + cn[k] + '건</small></span><b class="' + (tab === 'income' ? 'inc' : 'exp') + '">' + won(cs[k]) + ' <small class="muted">' + (catSel === k ? '✓' : '›') + '</small></b></button>';
            }).join('') + '</div>';
            if (catSel) {
              var sc = catById(catSel);
              list = list.filter(function (t) { return catKeyOf(t) === catSel; });
              h += '<div class="cat-filter"><span>' + (sc ? esc((sc.icon ? sc.icon + ' ' : '') + sc.name) : '❔ 미분류') + ' 내역만 보는 중 · ' + list.length + '건</span><button class="link" data-act="cat" data-id="">전체 보기 ✕</button></div>';
            } else if (keys.length > 1) h += '<p class="hint">분류를 누르면 그 분류 내역만 모아 보여요</p>';
          } else if (tab === 'transfer' && list.length) h += '<p class="hint">이체 합계 ' + won(trSum) + '원 · 내 계좌끼리 옮긴 돈이라 수입·지출에는 안 들어가요</p>';
          // 날짜별 내역
          var lastD = '';
          h += list.length ? '<div class="card list">' + list.map(function (t) {
            var head = t.date !== lastD ? '<div class="sdate">' + dayTitle(t.date) + '</div>' : '';
            lastD = t.date;
            return head + txRowHtml(t);
          }).join('') + '</div>' : '<div class="empty small">이 달에는 ' + ({ income: '수입', expense: '지출', transfer: '이체', trade: '주식 거래' }[tab]) + ' 내역이 없어요</div>';
          h += '<button class="btn wide" data-act="cal">📅 ' + m + '월 달력으로 보기</button>';
          api.body.innerHTML = h;
        }
        delegate(api.body, {
          tab: function (t) { tab = t.getAttribute('data-v'); catSel = ''; draw(); },
          cat: function (t) {
            var k = t.getAttribute('data-id');
            catSel = catSel === k ? '' : k;
            draw();
            var fl = $('.cat-filter', api.body) || $('.mcat', api.body);
            if (catSel && fl && fl.scrollIntoView) fl.scrollIntoView({ block: 'start', behavior: 'smooth' });
          },
          editTx: function (t) { var tx = DB.transactions.filter(function (x) { return x.id === t.getAttribute('data-id'); })[0]; if (tx) openTxForm(tx); },
          cal: function () {
            api.close();
            var c = currentYM();
            viewOffset = Y * 12 + m - (c.y * 12 + c.m);
            var Pm = viewPeriod(), t0 = today();
            calSel = t0 >= Pm.start && t0 <= Pm.end ? t0 : Pm.start;
            DB.settings.ledgerView = 'cal'; save(); render();
          }
        });
        api.redraw = draw;
        api.opts.onClose = function () { render(); };
        draw();
      }
    });
  }

  // ---------- 결산 ----------
  function closeHtml(P, txs) {
    var exp = 0, inc = 0, groups = {}, byGroup = { cashbank: 0, card: 0, other: 0 }, trOut = 0;
    txs.forEach(function (t) {
      var a = accById(t.accountId), g = a ? a.group : 'etc';
      if (t.type === 'expense') {
        exp += t.amount;
        var top = catTop(t.categoryId), id = top ? top.id : '_none';
        groups[id] = (groups[id] || 0) + t.amount;
        if (g === 'cash' || g === 'bank') byGroup.cashbank += t.amount; else if (g === 'card') byGroup.card += t.amount; else byGroup.other += t.amount;
      } else if (t.type === 'income') inc += t.amount;
      else if (t.type === 'transfer' && (g === 'cash' || g === 'bank')) trOut += t.amount;
    });
    var Pp = viewPeriod(viewOffset - 1), prevExp = sumOf(txInRange(Pp.start, Pp.end)).exp;
    var capExp = exp;
    // 생활비·예산은 월급 주기로 다시 계산해요
    var B = lifePeriod();
    exp = 0; groups = {};
    txInRange(B.start, B.end).forEach(function (t) {
      if (t.type !== 'expense') return;
      exp += t.amount;
      var top = catTop(t.categoryId), id = top ? top.id : '_none';
      groups[id] = (groups[id] || 0) + t.amount;
    });
    var L = livingStats(B), left = daysLeftIn(B);
    var h = '<section class="sec"><div class="sec-h"><b>🧺 생활비</b><button class="mini" data-act="livingEdit">' + (L.goal ? '설정 ›' : '목표 정하기 ›') + '</button></div>' +
      '<p class="muted small-p">' + md(B.start) + ' ~ ' + md(B.end) + (B.pay ? ' · 월급날(' + DB.settings.payDay + '일) 기준' : '') + '</p>';
    if (L.goal > 0) {
      var lp = Math.round(L.used / L.goal * 100);
      h += '<div class="budget"><div class="b-t"><span>생활비 ' + won(L.used) + ' / ' + won(L.goal) + '</span><b class="' + (L.remain < 0 ? 'exp' : '') + '">' +
        (L.remain < 0 ? won(-L.remain) + ' 넘음' : won(L.remain) + ' 남음') + '</b></div>' +
        '<div class="bar big' + (lp > 100 ? ' over' : lp > 85 ? ' warn' : '') + '"><i style="width:' + Math.min(100, lp) + '%"></i></div>' +
        (left ? '<small class="muted">남은 ' + left + '일' + (L.remain > 0 ? ' · 하루 ' + won(Math.floor(L.remain / left)) + '원 쓸 수 있어요' : '') + '</small>' : '') + '</div>';
    } else {
      h += '<p class="muted">한 달 생활비 목표를 정하면, 주거·고정 지출·저축은 빼고 쓸 수 있는 돈이 얼마 남았는지 보여 줘요.</p>';
    }
    var exNames = livingExcludeIds().map(function (id) { var c = catById(id); return c ? c.name : ''; }).filter(Boolean);
    var outs = [];
    if (L.outCat) outs.push(esc(exNames.join('·') || '뺀 분류') + ' ' + won(L.outCat));
    if (L.outFixed) outs.push('고정 지출 ' + won(L.outFixed));
    if (L.saved) outs.push('저축 ' + won(L.saved));
    if (outs.length) h += '<p class="muted small-p">생활비에서 뺀 것: ' + outs.join(' · ') + '</p>';
    h += '</section>';
    // 예산
    var bt = budgetTotal(B.key);
    h += '<section class="sec"><div class="sec-h"><b>💰 예산</b><button class="mini" data-act="budgetEdit">예산설정 ›</button></div>' +
      (B.pay ? '<p class="muted small-p">' + md(B.start) + ' ~ ' + md(B.end) + ' · 월급날 기준</p>' : '');
    if (bt > 0) {
      var pctT = Math.round(exp / bt * 100);
      h += '<div class="budget"><div class="b-t"><span>전체 ' + won(exp) + ' / ' + won(bt) + '</span><b class="' + (exp > bt ? 'exp' : '') + '">' +
        (exp > bt ? won(exp - bt) + ' 초과' : won(bt - exp) + ' 남음') + '</b></div>' +
        '<div class="bar big' + (pctT > 100 ? ' over' : pctT > 85 ? ' warn' : '') + '"><i style="width:' + Math.min(100, pctT) + '%"></i></div>' + daysLeftHint(B, bt - exp) + '</div>';
    } else {
      h += '<p class="muted">아직 예산이 없어요. <b>예산설정</b>에서 한 달 예산을 정해 보세요.</p>';
    }
    var fOcc = fixedInPeriod(B, ['expense', 'transfer']), fS = fixedSums(fOcc), fxT = fS.exp;
    if (fxT > 0 && bt > 0) h += '<p class="muted small-p">그중 고정 지출 ' + won(fxT) + '원 (예산의 ' + Math.round(fxT / bt * 100) + '%)</p>';
    topCats('expense').forEach(function (c) {
      var b = budgetCat(c.id, B.key);
      if (!(b > 0)) return;
      var used = groups[c.id] || 0, p = Math.round(used / b * 100);
      h += '<div class="budget"><div class="b-t"><span>' + (c.icon || '') + ' ' + esc(c.name) + ' ' + won(used) + ' / ' + won(b) + '</span><b class="' + (used > b ? 'exp' : '') + '">' +
        (used > b ? won(used - b) + ' 초과' : won(b - used) + ' 남음') + '</b></div><div class="bar' + (p > 100 ? ' over' : p > 85 ? ' warn' : '') + '"><i style="width:' + Math.min(100, p) + '%"></i></div></div>';
    });
    h += '</section>';
    // 고정 지출
    var fl = DB.fixed.filter(function (f) { return f.active && f.type !== 'income'; });
    var pdOn = payDayOn();
    h += '<section class="sec"><div class="sec-h"><b>📌 고정 지출</b><button class="mini" data-act="openFixed">' + (fl.length ? '관리 ›' : '추가하기 ›') + '</button></div>';
    if (!fl.length) h += '<p class="muted">월세·관리비·통신비·구독료처럼 매달 나가는 돈을 넣어 두면, 결제일에 내역으로 올려 줘요.</p>';
    else {
      var t0f = today(), dT = parseYmd(t0f);
      h += '<p class="muted small-p">' + (pdOn ? '월급 주기 ' : '') + md(B.start) + ' ~ ' + md(B.end) + (pdOn ? '' : ' · 월급날을 정하면 다음 월급 전까지로 계산해요') + '</p>';
      h += fOcc.slice(0, 10).map(function (o) {
        var f = o.f, gap = Math.round((parseYmd(o.due) - dT) / 864e5);
        var st = o.done ? '<b class="ok">✓</b>' : o.due === t0f ? '<b class="exp">오늘</b>' : gap > 0 ? '<span class="muted">' + gap + '일 뒤</span>' : '<span class="muted">확인 필요</span>';
        return '<div class="crow"><span>' + (+o.due.slice(5, 7)) + '/' + (+o.due.slice(8)) + ' · ' + esc(f.name) + (f.type === 'transfer' ? ' <small class="muted">저축</small>' : '') + '</span><span>' + won(f.amount) + ' ' + st + '</span></div>';
      }).join('') + (fOcc.length > 10 ? '<div class="crow"><span class="muted">외 ' + (fOcc.length - 10) + '개</span><span></span></div>' : '') +
        '<div class="crow total"><b>' + (pdOn ? '이번 주기 고정 지출' : '이번 달 고정 지출') + '</b><b>' + won(fxT) + '원</b></div>' +
        (fS.left && B.end >= t0f ? '<div class="crow"><span>' + (pdOn ? '다음 월급 전까지 남은 것' : '이번 달 남은 것') + '</span><b class="exp">' + won(fS.left) + '원</b></div>' : '') +
        (fS.save ? '<div class="crow"><span>저축·적금</span><b>' + won(fS.save) + '원</b></div>' : '');
    }
    h += '</section>';
    // 자산 흐름
    var cards = sortedAccounts().filter(function (a) { return a.group === 'card' && a.perfTarget > 0; });
    h += '<section class="sec"><div class="sec-h"><b>🏦 자산</b><small class="muted">' + P.start.slice(2).replace(/-/g, '.') + ' ~ ' + P.end.slice(2).replace(/-/g, '.') + '</small></div><div class="ctable">' +
      '<div class="crow"><span>전월대비 지출 (당월/전월)</span><b>' + (prevExp ? Math.round(capExp / prevExp * 100) + '%' : '-') + '</b></div>' +
      '<div class="crow"><span>수입</span><b class="inc">' + won(inc) + '원</b></div>' +
      '<div class="crow"><span>지출 (현금, 은행)</span><b>' + won(byGroup.cashbank) + '원</b></div>' +
      '<div class="crow"><span>지출 (카드)</span><b>' + won(byGroup.card) + '원</b></div>' +
      (byGroup.other ? '<div class="crow"><span>지출 (그 밖의 자산)</span><b>' + won(byGroup.other) + '원</b></div>' : '') +
      '<div class="crow"><span>이체 (현금, 은행 →)</span><b>' + won(trOut) + '원</b></div>' +
      cards.map(function (a) {
        var used = cardUsage(a.id, P.y, P.m);
        return '<div class="crow"><span>💳 ' + esc(a.name) + ' 실적 (' + P.m + '월)</span><b class="' + (used >= a.perfTarget ? 'ok' : '') + '">' + won(used) + ' / ' + won(a.perfTarget) + '</b></div>';
      }).join('') + '</div>' +
      '<button class="btn wide xl-btn" data-act="closeXlsx">📗 이 달 엑셀 파일로 내보내기</button></section>';
    return h;
  }

  // ---------- 메모 ----------
  function memoHtml() {
    var list = (DB.memos || []).slice().sort(function (a, b) { return (b.created || 0) - (a.created || 0); });
    if (!list.length) return emptyHtml('📝', '메모가 없어요.', '아래 칸에 적고 ＋를 누르면 메모가 돼요');
    return '<div class="memo-list">' + list.map(function (m) {
      return '<button class="memo" data-act="memoEdit" data-id="' + m.id + '"><small>' + esc(m.date) + '</small><span>' + esc(m.text).replace(/\n/g, '<br>') + '</span></button>';
    }).join('') + '</div>';
  }
  function addMemo(text) {
    DB.memos.push({ id: uid(), date: today(), text: text, created: Date.now() });
    save(); render(); toast('메모를 적었어요');
  }
  function openMemoForm(m) {
    openSheet({
      dialog: true,
      render: function (api) {
        api.body.innerHTML = '<p class="dlg-title">' + (m ? '메모 고치기' : '새 메모') + '</p><textarea class="inp" rows="7" id="mm">' + esc(m ? m.text : '') + '</textarea>' +
          '<div class="dlg-btns">' + (m ? '<button class="btn danger-ghost" data-del>삭제</button>' : '') + '<button class="btn" data-no>닫기</button><button class="btn primary" data-yes>저장</button></div>';
        var ta = $('#mm', api.body);
        setTimeout(function () { try { ta.focus(); } catch (e) { /* 무시 */ } }, 250);
        $('[data-no]', api.body).onclick = function () { api.close(); };
        $('[data-yes]', api.body).onclick = function () {
          var t = ta.value.trim();
          if (!t) { toast('내용을 적어 주세요'); return; }
          if (m) { m.text = t; save(); render(); } else addMemo(t);
          api.close();
        };
        var del = $('[data-del]', api.body);
        if (del) del.onclick = function () { DB.memos = DB.memos.filter(function (x) { return x.id !== m.id; }); save(); render(); api.close(); toast('지웠어요'); };
      }
    });
  }

  // ---------- 아래 빠른 입력: "커피 4,000원" ----------
  /** "6만5천원", "1억 2천만", "3만 5000", "4.5만", "12,000원" → 숫자 */
  var KAMT_RE = /((?:\d[\d,]*(?:\.\d+)?\s*(?:억|천만|백만|만|천|백)\s*)+(?:\d[\d,]*)?|\d[\d,]*(?:\.\d+)?)\s*원?/g;
  function koreanAmount(str) {
    var units = { '억': 100000000, '천만': 10000000, '백만': 1000000, '만': 10000, '천': 1000, '백': 100 };
    var total = 0, m, re = /(\d[\d,]*(?:\.\d+)?)\s*(억|천만|백만|만|천|백)?/g;
    while ((m = re.exec(str))) total += parseFloat(m[1].replace(/,/g, '')) * (units[m[2]] || 1);
    return Math.round(total);
  }
  function parseQuick(text) {
    var s = String(text || '').trim(), amount = 0, memo = s, m, last = null;
    KAMT_RE.lastIndex = 0;
    while ((m = KAMT_RE.exec(s))) last = m;
    if (last) {
      amount = koreanAmount(last[1]);
      memo = (s.slice(0, last.index) + ' ' + s.slice(last.index + last[0].length)).replace(/\s+/g, ' ').trim();
    }
    return { amount: amount, memo: memo };
  }
  function quickAdd() {
    var inp = $('#qInput'), text = inp ? inp.value.trim() : '';
    if (tab === 'ledger' && lview() === 'memo') {
      if (text) { addMemo(text); inp.value = ''; } else openMemoForm(null);
      return;
    }
    var preset = {};
    if (text) {
      var q = parseQuick(text);
      preset.memo = q.memo;
      if (q.amount) preset.amount = q.amount;
      var rule = findMerchantRule(q.memo);
      if (rule && (rule.type === 'expense' || rule.type === 'income')) {
        preset.type = rule.type;
        if (rule.categoryId && catById(rule.categoryId)) preset.categoryId = rule.categoryId;
      } else if (/급여|월급|상여|보너스|용돈|이자|배당|환급|캐시백|입금/.test(q.memo)) {
        preset.type = 'income';
        preset.categoryId = dictCategory(q.memo, 'income');
      } else preset.categoryId = dictCategory(q.memo, 'expense');
    }
    if (lview() === 'daily' && calSel && calSel !== today()) { preset.date = calSel; preset.time = ''; }
    if (inp) { inp.value = ''; inp.blur(); }
    openTxForm(null, preset);
  }

  // ---------- 자산 ----------
  /** 자산 목록 오른쪽 잔액: 외화 자산은 ≈원, 외화 예수금이 있으면 원화·달러를 따로 */
  function accBalHtml(a, b) {
    var foreign = a.currency && a.currency !== 'KRW', fxs = fxCash(a);
    if (foreign && !fxs.length) return fmtCur(b, a.currency) + '<small class="acc-sub">≈ ' + (curRate(a.currency) ? won(accKrw(a, b)) + '원' : '환율 없음') + '</small>';
    if (!fxs.length) return won(b);
    return won(accKrw(a, b)) + '<small class="acc-sub">' + (foreign ? fmtCur(b, a.currency) : '원화 ' + won(b)) + '</small>' +
      fxs.map(function (x) { return '<small class="acc-sub">' + fmtCur(x.amt, x.cur) + (curRate(x.cur) ? ' ≈ ' + won(x.amt * curRate(x.cur)) : ' (환율 없음)') + '</small>'; }).join('');
  }
  function renderAssets(v) {
    var bal = computeBalances();
    var assets = 0, debts = 0, loans = 0, noRate = false;
    DB.accounts.forEach(function (a) {
      if (a.hidden) return;
      var b = accKrw(a, bal[a.id] || 0);
      if ((a.currency && a.currency !== 'KRW' && !curRate(a.currency)) || fxNoRate(a)) noRate = true;
      if (isLoan(a)) loans += b;
      else if (groupOf(a.group).liability) debts += b; else assets += b;
    });
    var SS = stocksSummary();
    // 대출은 순자산에서 빼고 따로 보여요 ('대출까지 합쳐 보기'로 바꿀 수 있어요)
    var withL = !!DB.settings.netWithLoans, net = assets + debts + SS.evalK + (withL ? loans : 0);
    var now = new Date(), y = now.getFullYear(), m = now.getMonth() + 1;
    var prev = nextYM(y, m, -1);
    var h = '<div class="sticky">' + topbar('자산', '', { tools: '<button class="icon-btn" data-act="transfer" aria-label="이체하기">⇄</button><button class="icon-btn" data-act="addAccount" aria-label="자산 추가">' + IC.plus + '</button>' }) + '</div><div class="content">';
    h += '<div class="card net"><span>순자산' + (loans ? ' <small class="muted">' + (withL ? '대출 포함' : '대출 빼고') + '</small>' : '') + '</span><b class="' + (net < 0 ? 'exp' : '') + '">' + won(net) + '원</b>' +
      '<div class="net-sub"><span>자산 <b class="inc">' + won(assets) + '</b></span>' + (SS.n ? '<span>주식 <b class="inc">' + won(SS.evalK) + '</b></span>' : '') +
      (debts || !loans ? '<span>' + (loans ? '카드값' : '부채') + ' <b class="exp">' + won(debts) + '</b></span>' : '') + '</div>' +
      (loans ? '<div class="net-loan"><span>🧾 대출 <b class="exp">' + won(loans) + '</b>' + (withL ? '' : ' <small>따로 봐요</small>') + '</span>' +
        '<button class="link" data-act="netLoans">' + (withL ? '대출 빼고 보기' : '대출까지 합쳐 보기') + '</button></div>' : '') +
      (noRate ? '<small class="muted">환율이 없는 외화 자산은 합계에서 빠졌어요 (더보기 → 보조 화폐)</small>' : '') + '</div>' +
      '<div class="btn-row"><button class="btn" data-act="addAccount">＋ 자산 추가</button><button class="btn" data-act="addLoan">🧾 대출 추가</button><button class="btn" data-act="transfer">⇄ 이체</button></div>';
    h += '<button class="card stock-card" data-act="openStocks"><span class="sc-t"><b>📈 보유 주식</b><span class="muted">' + (SS.n ? SS.n + '종목 ›' : '추가하기 ›') + '</span></span>' +
      (SS.n ? '<span class="sc-v"><b>' + won(SS.evalK) + '원</b><span class="' + plCls(SS.plK) + '">' + (SS.plK > 0 ? '+' : '') + won(SS.plK) + ' (' + pctText(SS.pct) + ')</span></span>' +
        '<small class="muted">' + (DB.settings.stockRefreshedAt ? '현재가 ' + esc(DB.settings.stockRefreshedAt) : '현재가를 받으려면 눌러서 🔄 현재가 받기') + '</small>'
        : '<small class="muted">종목·수량·평균 단가를 넣으면 현재가와 수익률을 보여줘요</small>') + '</button>';
    var hiddenCount = DB.accounts.filter(function (a) { return a.hidden; }).length;
    h += forecastCardHtml();
    var view = DB.settings.assetView === 'group' ? 'group' : 'inst';
    h += '<div class="seg small view-seg"><button data-act="assetView" data-v="inst" class="' + (view === 'inst' ? 'on' : '') + '">🏦 은행별</button><button data-act="assetView" data-v="group" class="' + (view === 'group' ? 'on' : '') + '">🗂️ 종류별</button></div>';
    h += '<div class="view-tools"><button class="link" data-act="openOrder">↕️ 순서 바꾸기 · 🗑 삭제</button></div>';
    if (view === 'inst') h += assetsByInstHtml(bal);
    else GROUPS.forEach(function (g) {
      var gi = {};
      var list = sortedAccounts(showHidden).filter(function (a) { return a.group === g.id; });
      if (!list.length) return;
      // 같은 은행 계좌끼리 붙여서, 그 안에서는 종류 순서로
      list.forEach(function (a, i) { var k = a.inst || ('~' + a.id); if (gi[k] == null) gi[k] = i; });
      list.sort(function (x, y) { return gi[x.inst || ('~' + x.id)] - gi[y.inst || ('~' + y.id)] || (DB.settings.manualOrder ? (x.order || 0) - (y.order || 0) : AL.typeRank(accType(x)) - AL.typeRank(accType(y))); });
      list = nestPockets(list);
      var inG = {}; list.forEach(function (x) { inG[x.id] = 1; });
      var cnt = {}; list.forEach(function (a) { if (a.inst) cnt[a.inst] = (cnt[a.inst] || 0) + 1; });
      var sub = 0; list.forEach(function (a) { if (!a.hidden) sub += accKrw(a, bal[a.id] || 0); });
      h += '<div class="card grp"><div class="grp-head"><span>' + g.icon + ' ' + g.name + '</span><span class="' + (sub < 0 ? 'exp' : '') + '">' + won(sub) + '</span></div>';
      var lastInst = null;
      list.forEach(function (a) {
        if (a.inst && cnt[a.inst] > 1 && lastInst !== a.inst) h += '<div class="inst-h">' + esc(a.inst) + ' · ' + cnt[a.inst] + '개</div>';
        lastInst = a.inst || null;
        var pa = hostOf(a);
        h += accRowHtml(a, bal[a.id] || 0, { bal: bal, showInst: a.inst && cnt[a.inst] < 2, indent: a.inst && cnt[a.inst] > 1, nested: !!(pa && inG[pa.id]) });
      });
      h += '</div>';
    });
    if (hiddenCount) h += '<button class="link center" data-act="toggleHidden">' + (showHidden ? '숨긴 자산 감추기' : '숨긴 자산 ' + hiddenCount + '개 보기') + '</button>';
    v.innerHTML = h + '</div>';
  }

  /** 자산 목록 한 줄 */
  function accRowHtml(a, b, o) {
    o = o || {};
    var now = new Date(), y = now.getFullYear(), m = now.getMonth() + 1, prev = nextYM(y, m, -1);
    var stS = a.group === 'invest' ? stocksSummary(a.id) : null, sn = AL.shortNum(a.num), ty = accType(a);
    var showTy = ty && normKey(a.name).indexOf(normKey(ty)) < 0, pa = parentOf(a), pks = pa ? [] : pocketsOf(a);
    var subLine = [o.showInst && a.inst && normKey(a.inst) !== normKey(a.name) ? esc(a.inst) : '', pa && !o.nested ? '‘' + esc(pa.name) + '’ 안' : '', sn ? '끝 ' + esc(sn) : ''].filter(Boolean).join(' ');
    var pkLine = '';
    if (pks.length) {
      var bm = o.bal || computeBalances(), tot = accKrw(a, b);
      pks.forEach(function (x) { tot += accKrw(x, bm[x.id] || 0); });
      pkLine = '<small class="acc-sub">주머니 ' + pks.length + '개 포함 <b>' + won(tot) + '원</b></small>';
    }
    var lc = a.group !== 'card' && !pa ? linkedCardsLine(a) : '';
    if (lc) pkLine += '<small class="acc-sub linked-cards">' + esc(lc) + '</small>';
    var h = '<button class="acc' + (a.hidden ? ' hidden-acc' : '') + (o.indent ? ' in-inst' : '') + (o.nested ? ' pocket' + (a.group === 'card' ? ' linked-card' : '') : '') + '" data-act="accDetail" data-id="' + a.id + '"><span class="acc-name">' + (o.nested ? '<i class="pk">└</i>' : '') + (a.group === 'card' ? '💳 ' : '') + esc(a.name) + (a.hidden ? ' <small>(숨김)</small>' : '') +
      (showTy || subLine ? '<small class="acc-sub">' + (showTy ? '<i class="acc-type g-' + a.group + '">' + esc(ty) + '</i>' : '') + subLine + '</small>' : '') +
      (a.group === 'card' ? '<small class="acc-sub">' + cardLineHtml(a) + '</small>' : '') +
      (isLoan(a) ? '<small class="acc-sub">' + loanLineHtml(a, b) + '</small>' : '') + pkLine +
      (stS && stS.n ? '<small class="acc-sub">주식 ' + won(stS.evalK) + ' <i class="' + plCls(stS.plK) + '">' + pctText(stS.pct) + '</i></small>' : '') + '</span>' +
      '<span class="acc-bal ' + (b < 0 ? 'exp' : '') + '">' + accBalHtml(a, b) + '</span></button>';
    if (a.group === 'card' && a.perfTarget > 0) {
      var used = cardUsage(a.id, y, m), last = cardUsage(a.id, prev.y, prev.m);
      var pct = Math.min(100, Math.round(used / a.perfTarget * 100));
      h += '<div class="perf"><div class="perf-t"><span>이번 달 실적 ' + won(used) + ' / ' + won(a.perfTarget) + '</span><span>' +
        (used >= a.perfTarget ? '<b class="ok">달성 ✓</b>' : won(a.perfTarget - used) + ' 남음') + '</span></div>' +
        '<div class="bar"><i style="width:' + pct + '%"></i></div>' +
        '<small class="muted">지난달 ' + won(last) + (last >= a.perfTarget ? ' (달성)' : ' (미달)') + '</small></div>';
    }
    return h;
  }
  /** 은행별 보기: 은행(증권사·카드사)마다 한 묶음, 그 안에서 입출금 → 예금·적금 → 청약·도약 → 대출 순서 */
  function assetsByInstHtml(bal) {
    var h = '';
    instBuckets(sortedAccounts(showHidden)).forEach(function (bk) {
      var inL = {}; bk.items.forEach(function (x) { inL[x.id] = 1; });
      var plus = 0, minus = 0, lmin = 0, withL = !!DB.settings.netWithLoans;
      bk.items.forEach(function (a) { if (a.hidden) return; var v = accKrw(a, bal[a.id] || 0); if (isLoan(a)) lmin += v; else if (groupOf(a.group).liability) minus += v; else plus += v; });
      var only = !plus && !minus;   // 대출만 있는 은행은 대출 금액 그대로
      var tot = plus + minus + (withL || only ? lmin : 0);
      var editable = bk.inst && bk.kind === 'bank' && bk.items.some(function (a) { return a.group === 'bank' || a.group === 'saving'; });
      h += '<div class="card grp"><div class="grp-head"><span>' + bucketIcon(bk) + ' ' + esc(bucketName(bk)) + (bk.items.length > 1 ? ' <small>' + bk.items.length + '개</small>' : '') +
        (editable ? ' <button class="mini grp-edit" data-act="instEdit" data-inst="' + esc(bk.inst) + '">✏️ 한 번에 정리</button>' : '') + '</span>' +
        '<span class="' + (tot < 0 ? 'exp' : '') + '">' + won(tot) + '</span></div>';
      if (plus && minus) h += '<div class="grp-split"><span>자산 ' + won(plus) + '</span><span class="exp">카드값 ' + won(minus) + '</span></div>';
      if (lmin && !only) h += '<div class="grp-split"><span>' + (withL ? '대출 포함 합계' : '합계에서 대출은 빼고 봐요') + '</span><span class="exp">대출 ' + won(lmin) + '</span></div>';
      var cats = {}; bk.items.forEach(function (a) { cats[catOf(a)] = 1; });
      var multi = Object.keys(cats).length > 1, lastCat = '';
      bk.items.forEach(function (a) {
        var c = catOf(a), pa = hostOf(a);
        if (multi && c !== lastCat) h += '<div class="inst-h">' + CAT_NAME[c] + '</div>';
        lastCat = c;
        h += accRowHtml(a, bal[a.id] || 0, { bal: bal, nested: !!(pa && inL[pa.id]) });
      });
      h += '</div>';
    });
    return h;
  }
  /** 통장 상세: 이 통장에서 빠지는 카드와 다음 결제 */
  function linkedCardsHtml(a) {
    var t0 = today(), t1 = ymd(addDays(parseYmd(t0), 45)), sum = 0;
    var rows = cardsOf(a).map(function (c) {
      var b = c.cardKind === 'check' ? null : cardBills(c, t0, t1).filter(function (x) { return !x.paid; })[0];
      if (b) sum += b.amount;
      return '<button class="kv kv-btn" data-act="openPocket" data-id="' + c.id + '"><span>💳 ' + esc(c.name) + ' <small class="muted">' + (c.cardKind === 'check' ? '체크 · 쓰면 바로 빠져요' : '신용 · 매달 ' + (c.payDay || '?') + '일') + '</small></span>' +
        '<b>' + (b ? md(b.date) + ' ' + won(b.amount) + '원' + (b.open ? ' <small class="muted">지금까지</small>' : '') : (c.cardKind === 'check' ? '' : '-')) + ' ›</b></button>';
    });
    var bal = computeBalances()[a.id] || 0;
    return '<div class="card pk-card"><div class="kv"><span>💳 이 통장에서 빠지는 카드</span><b></b></div>' + rows.join('') +
      (sum ? '<div class="kv total"><span>다가오는 카드값 합계</span><b class="' + (sum > bal ? 'exp' : '') + '">' + won(sum) + '원</b></div>' + (sum > bal ? '<small class="hint exp">지금 잔액 ' + won(bal) + '원으로는 ' + won(sum - bal) + '원 모자라요</small>' : '') : '') + '</div>';
  }
  /** 통장 상세: 안에 있는 주머니와 전체 합계 */
  function pocketsCardHtml(a) {
    var bm = computeBalances(), own = bm[a.id] || 0, sum = accKrw(a, own);
    var rows = pocketsOf(a).sort(function (x, y) { return AL.typeRank(accType(x)) - AL.typeRank(accType(y)); }).map(function (x) {
      var v = bm[x.id] || 0, ty = accType(x);
      sum += accKrw(x, v);
      return '<button class="kv kv-btn" data-act="openPocket" data-id="' + x.id + '"><span>└ ' + esc(x.name) + (ty && normKey(x.name).indexOf(normKey(ty)) < 0 ? ' <i class="acc-type g-' + x.group + '">' + esc(ty) + '</i>' : '') + '</span><b>' + accBalHtml(x, v) + ' ›</b></button>';
    });
    return '<div class="card pk-card"><div class="kv"><span>통장에 바로 있는 돈</span><b>' + won(own) + '</b></div>' + rows.join('') +
      '<div class="kv total"><span>주머니까지 합친 전체</span><b>' + won(sum) + '원</b></div></div>';
  }
  /** 대출 한 줄 설명: 연 4.5% · 매달 15일 · 이자 약 123,000원 */
  function loanLineHtml(a, b) {
    var L = loanOf(a), pl = loanPlanOf(a, b), parts = [];
    if (L.rate) parts.push('연 ' + rateText(L.rate));
    if (L.day) parts.push('매달 ' + (L.day >= 31 ? '말일' : L.day + '일'));
    if (pl.total > 0) parts.push((pl.principal > 0 ? '원리금 ' : '이자 ') + (pl.exact ? '' : '약 ') + won(pl.total) + '원');
    if (L.paid && L.paid >= ymOf(today())) parts.push('이번 달 냄 ✓');
    return parts.length ? esc(parts.join(' · ')) : '이자율·이자일을 넣으면 매달 낼 돈을 알려 줘요';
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
    var h = '<div class="sticky">' + topbar(P.label, DB.settings.monthStartDay > 1 ? md(P.start) + ' ~ ' + md(P.end) : '', { prev: 'prevP', next: 'nextP' }) + '</div><div class="content">';
    h += '<div class="seg wide" data-act-seg="statsKind"><button data-act="statsKind" data-v="expense" class="' + (statsKind === 'expense' ? 'on' : '') + '">지출</button>' +
      '<button data-act="statsKind" data-v="income" class="' + (statsKind === 'income' ? 'on' : '') + '">수입</button></div>';
    h += '<div class="card"><div class="stat-total"><span>' + (statsKind === 'expense' ? '총 지출' : '총 수입') + '</span><b class="' + (statsKind === 'expense' ? 'exp' : 'inc') + '">' + won(total) + '원</b></div>';
    if (!rows.length) h += '<div class="empty small">이 기간에 ' + TYPE_NAME[statsKind] + ' 내역이 없어요</div>';
    rows.forEach(function (r) {
      var top = catById(r.id);
      var name = top ? top.name : '미분류', icon = top ? (top.icon || '📁') : '❔';
      var pct = total ? Math.round(r.sum / total * 100) : 0;
      h += '<button class="srow" data-act="catSheet" data-id="' + r.id + '"><span class="s-ic">' + icon + '</span><span class="s-main"><span class="s-name">' + esc(name) +
        ' <small>' + pct + '%</small></span><span class="bar"><i style="width:' + Math.max(2, Math.round(Math.abs(r.sum) / max * 100)) + '%"></i></span></span><span class="s-amt">' + won(r.sum) + ' <small class="muted">›</small></span></button>';
    });
    if (rows.length) h += '<p class="hint center-t">분류를 누르면 그 분류 내역을 모아 보여 줘요</p>';
    h += '</div>';

    h += '<button class="card link-card" data-act="goClose"><span>💰 예산·📌 고정 지출은 <b>가계부 → 결산</b>에서 볼 수 있어요</span><span>›</span></button>';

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
    v.innerHTML = h + '</div>';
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
    var h = '<div class="sticky">' + topbar('더보기') + '</div><div class="content">';
    if (S.update && S.update.tag) {
      h += '<button class="card upd-card" data-act="getUpdate"><b>🆕 새 버전 ' + esc(S.update.tag) + '이 나왔어요</b><small>눌러서 받은 뒤 설치하면 돼요. 덮어 설치하면 가계부 내용은 그대로 남아요.</small></button>';
    }
    h += '<div class="card set"><h3>📅 한 달 기간</h3>' +
      '<div class="set-row"><span>👤 내 이름<small>' + (myNames().length ? esc(myNames().join(', ')) + ' · 알림에 이 이름이 받는·보낸 사람으로 나오면 내 계좌끼리 이체로 적어요' : '적어 두면 내 이름으로 보내고 받은 돈을 수입·지출이 아닌 이체로 적어요') + '</small></span><button class="mini' + (myNames().length ? '' : ' primary') + '" data-act="myNameEdit">' + (myNames().length ? '바꾸기' : '적기') + '</button></div>' +
      '<div class="set-row"><span>💰 월급날<small>' + (payDayOn() ? esc(payDayText()) + ' · 고정 지출·생활비·예산을 다음 월급 전까지로 계산해요' : '정하면 고정 지출·생활비·예산을 월급 주기로 계산해요') + '</small></span><button class="mini' + (payDayOn() ? '' : ' primary') + '" data-act="payDayEdit">' + (payDayOn() ? '바꾸기' : '정하기') + '</button></div>' +
      '<div class="set-row"><span>🧺 생활비 목표<small>' + (S.livingGoal > 0 ? '목표 ' + won(S.livingGoal) + '원 · 주거·고정 지출·저축은 빼고' : '아껴 쓸 수 있는 돈의 한 달 목표') + '</small></span><button class="mini" data-act="livingEdit">설정</button></div>' +
      '<label class="set-row"><span>달력·내역 월 시작일<small>보통은 1일 그대로 두세요</small></span><select data-set="monthStartDay">' + dayOpts + '</select></label>' +
      '<label class="set-row"><span>달력 첫 요일</span><select data-set="weekStart"><option value="mon"' + (S.weekStart !== 'sun' ? ' selected' : '') + '>월요일</option><option value="sun"' + (S.weekStart === 'sun' ? ' selected' : '') + '>일요일</option></select></label>' +
      '<label class="set-row"><span>시작일이 주말이면</span><select data-set="weekendAdjust">' +
      '<option value="none"' + (S.weekendAdjust === 'none' ? ' selected' : '') + '>그대로</option>' +
      '<option value="before"' + (S.weekendAdjust === 'before' ? ' selected' : '') + '>앞 금요일로 당기기</option>' +
      '<option value="after"' + (S.weekendAdjust === 'after' ? ' selected' : '') + '>다음 월요일로 미루기</option></select></label>' +
      (S.monthStartDay > 1 ? '<label class="set-row"><span>기간 이름</span><select data-set="monthLabel">' +
        '<option value="start"' + (S.monthLabel !== 'end' ? ' selected' : '') + '>시작하는 달 기준</option>' +
        '<option value="end"' + (S.monthLabel === 'end' ? ' selected' : '') + '>끝나는 달 기준</option></select></label>' : '') +
      '<p class="hint">지금 기간: ' + cur.label + ' = ' + md(cur.start) + ' ~ ' + md(cur.end) + '</p></div>';

    var np = nativeCall('notifPermission') || '';
    var dOpts = [1, 2, 3, 5].map(function (d) { return '<option value="' + d + '"' + ((parseInt(S.alertDays, 10) || 2) === d ? ' selected' : '') + '>' + d + '일 전</option>'; }).join('');
    h += '<div class="card set"><h3>🔔 잔액 부족 알림</h3>' +
      '<label class="set-row"><span>미리 알려 주기<small>관리비·이자·적금·카드값이 빠질 때 통장 잔액이 모자랄 것 같으면 알려 줘요</small></span><select data-set="alertOn"><option value="on">켜기</option><option value="off"' + (S.alertOn === 'off' ? ' selected' : '') + '>끄기</option></select></label>' +
      (S.alertOn !== 'off' ? '<label class="set-row"><span>언제</span><select data-set="alertDays">' + dOpts + '</select></label>' : '') +
      (S.alertOn !== 'off' && np === 'denied' ? '<div class="set-row"><span>휴대폰 알림이 꺼져 있어요<small>앱 안에서만 경고가 보여요</small></span><button class="mini primary" data-act="notifPerm">알림 허용</button></div>' : '') +
      '<button class="set-btn" data-act="forecast">앞으로 빠져나갈 돈 보기<span>›</span></button>' +
      '<p class="hint">카드는 자산 → 카드에서 <b>결제일·결제 계좌</b>를, 관리비·이자는 <b>고정 지출</b>에서 <b>결제 자산</b>을 정해 두면 계산해요.</p></div>';

    h += '<div class="card set"><h3>📷 캡쳐 사진으로 불러오기</h3>' +
      '<p class="hint">은행·증권·가계부 앱 화면을 캡쳐해서 고르면, 휴대폰 안에서 글자를 읽어 넣어 줘요. 넣기 전에 확인·수정할 수 있어요.</p>' +
      '<div class="grid2"><button class="btn" data-act="ocr" data-kind="budget">💰 예산</button><button class="btn" data-act="ocr" data-kind="stocks">📈 주식</button>' +
      '<button class="btn" data-act="ocr" data-kind="accounts">🏦 계좌 잔액</button><button class="btn" data-act="ocr" data-kind="fixed">📌 고정 지출</button></div>' +
      '<p class="hint">갤러리에서 캡쳐 사진을 <b>공유 → 가계부</b>로 보내도 돼요.</p></div>';

    var wOn = !!nativeCall('hasWidget');
    h += '<div class="card set"><h3>🏠 홈 화면 위젯</h3>' +
      '<div class="set-row"><span>카드 실적 위젯<small>' + (wOn ? '홈 화면에 있어요 ✓' : '카드별 이번 달 실적과 남은 금액을 홈 화면에 보여줘요') + '</small></span><button class="mini' + (wOn ? '' : ' primary') + '" data-act="widget">' + (wOn ? '하나 더' : '위젯 추가') + '</button></div>' +
      '<p class="hint">자산 → 카드에서 ‘한 달 실적 목표’를 넣은 카드가 보여요.</p></div>';

    h += '<div class="card set"><h3>💱 보조 화폐 (외화)</h3>' +
      '<button class="set-btn" data-act="currencies">통화와 환율 관리<span>' + (DB.currencies.length ? esc(DB.currencies.map(function (c) { return c.code; }).join(', ')) + ' ' : '') + '›</span></button></div>';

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
      '</div>';

    var LI = S.lastImport;
    h += '<div class="card set"><h3>📗 엑셀</h3>' +
      '<button class="set-btn" data-act="xlsx">엑셀(.xlsx)로 내보내기<span>›</span></button>' +
      '<button class="set-btn" data-act="import">엑셀·CSV에서 내역 가져오기<span>›</span></button>' +
      (LI && LI.n && DB.transactions.some(function (t) { return t.imp === LI.id; }) ? '<button class="set-btn" data-act="undoImport">마지막 가져오기 되돌리기<span class="muted">' + esc(LI.at) + ' · ' + LI.n + '건 ›</span></button>' : '') +
      '<button class="set-btn" data-act="csv">CSV로 내보내기<span>›</span></button></div>';

    h += '<div class="card set"><h3>ℹ️ 앱 정보</h3>' +
      '<div class="set-row"><span>버전</span><span class="muted">' + esc(nativeCall('getAppVersion') || '') + (IS_APP ? ' <button class="mini" data-act="checkUpd">새 버전 확인</button>' : '') + '</span></div>' +
      '<div class="set-row"><span>내역 / 자산 / 분류</span><span class="muted">' + DB.transactions.length + ' / ' + DB.accounts.length + ' / ' + DB.categories.length + '</span></div>' +
      '<button class="set-btn danger-text" data-act="wipe">모든 데이터 지우기<span>›</span></button></div>';
    v.innerHTML = h + '</div>';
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
    forecast: function () { openForecastSheet(); },
    notifPerm: function () { nativeCall('requestNotifPermission'); },
    getUpdate: function () { openUpdate(); },
    checkUpd: function () { toast('확인하는 중…'); checkUpdate(true).then(function (u) { toast(u ? '새 버전 ' + u.tag + '이 있어요' : (u === null && DB.settings.updChecked ? '지금 쓰는 버전이 최신이에요' : '인터넷 연결을 확인해 주세요')); }); },
    prevP: function () { viewOffset--; render(); },
    lview: function (t) { DB.settings.ledgerView = t.getAttribute('data-v'); save(); $('#view').scrollTop = 0; window.scrollTo(0, 0); render(); },
    calDay: function (t) { calSel = t.getAttribute('data-d'); render(); },
    prevD: function () { calSel = ymd(addDays(parseYmd(calSel || today()), -1)); render(); },
    nextD: function () { calSel = ymd(addDays(parseYmd(calSel || today()), 1)); render(); },
    goToday: function () { calSel = today(); render(); },
    prevY: function () { yearOffset--; render(); },
    nextY: function () { yearOffset++; render(); },
    calDayAll: function (t) { openDaySheet(t.getAttribute('data-d')); },
    monthSheet: function (t) { openMonthSheet(+t.getAttribute('data-y'), +t.getAttribute('data-m')); },
    goMonth: function (t) {
      var c = currentYM();
      viewOffset = (+t.getAttribute('data-y')) * 12 + (+t.getAttribute('data-m')) - (c.y * 12 + c.m);
      var Pm = viewPeriod(), t0 = today();
      calSel = t0 >= Pm.start && t0 <= Pm.end ? t0 : Pm.start;
      DB.settings.ledgerView = 'cal'; save(); window.scrollTo(0, 0); render();
    },
    goClose: function () { DB.settings.ledgerView = 'close'; save(); setTab('ledger'); },
    closeXlsx: function () { if (typeof Native.saveZip !== 'function') { toast('앱을 새 버전으로 업데이트해 주세요'); return; } exportXlsx('month'); },
    memoEdit: function (t) { var m = (DB.memos || []).filter(function (x) { return x.id === t.getAttribute('data-id'); })[0]; if (m) openMemoForm(m); },
    calAdd: function () { openTxForm(null, calSel === today() ? {} : { date: calSel, time: '' }); },
    nextP: function () { viewOffset++; render(); },
    search: function () { openSearch(); },
    openPending: function () { openPendingSheet(); },
    editTx: function (t) { var tx = DB.transactions.filter(function (x) { return x.id === t.getAttribute('data-id'); })[0]; if (tx) openTxForm(tx); },
    addAccount: function () { openAccountForm(null); },
    addLoan: function () { openAccountForm(null, null, { group: 'loan' }); },
    openOrder: function () { openOrderSheet(); },
    instEdit: function (t) { openInstSheet(t.getAttribute('data-inst')); },
    netLoans: function () { DB.settings.netWithLoans = !DB.settings.netWithLoans; save(); render(); },
    assetView: function (t) { DB.settings.assetView = t.getAttribute('data-v') === 'group' ? 'group' : 'inst'; save(); render(); },
    goAuto: function () { setTab('settings'); setTimeout(function () { var el = $('#autoSec'); if (el) el.scrollIntoView({ behavior: 'smooth' }); }, 50); },
    welcomeDone: function () { DB.settings.welcomeDone = true; save(); render(); },
    transfer: function () { openTxForm(null, { type: 'transfer' }); },
    accDetail: function (t) { openAccountDetail(t.getAttribute('data-id')); },
    toggleHidden: function () { showHidden = !showHidden; render(); },
    statsKind: function (t) { statsKind = t.getAttribute('data-v'); render(); },
    toggleCat: function (t) { var id = t.getAttribute('data-id'); statsOpen[id] = !statsOpen[id]; render(); },
    catSheet: function (t) { openCatSheet(t.getAttribute('data-id'), statsKind, viewPeriod()); },
    budgetEdit: function () { openBudgetForm(); },
    livingEdit: function () { openLivingForm(); },
    payDayEdit: function () { openPayDayForm(); },
    myNameEdit: function () {
      promptBox('👤 내 이름', String(DB.settings.myNames || ''), { hint: '은행 알림에 받는 사람·보낸 사람으로 나오는 내 이름을 적어요. 여러 개면 쉼표로 (예: 홍길동, 홍길동B). 내 계좌끼리 옮긴 돈을 수입·지출이 아니라 이체로 적어요.', placeholder: '예: 홍길동', ok: '저장' }).then(function (v) {
        if (v == null) return;
        DB.settings.myNames = String(v).trim(); save(); refreshSuggestions(); render(); toast(myNames().length ? '내 이름을 저장했어요' : '내 이름을 지웠어요');
      });
    },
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
    xlsx: function () {
      if (typeof Native.saveZip !== 'function') { toast('앱을 새 버전으로 업데이트해 주세요'); return; }
      choiceBox('어느 기간의 내역을 내보낼까요?\n(자산·예산·주식·고정 지출 시트도 함께 들어가요)', [{ label: '지금 보는 달', value: 'month' }, { label: '올해', value: 'year' }, { label: '전체', value: 'all' }]).then(function (r) {
        if (r) exportXlsx(r);
      });
    },
    import: function () { importFlow(); },
    undoImport: function () {
      var LI = DB.settings.lastImport;
      if (!LI) return;
      var n = DB.transactions.filter(function (t) { return t.imp === LI.id; }).length;
      confirmBox('마지막으로 가져온 내역 ' + n + '건을 지울까요?\n(그때 새로 만든 자산·분류는 남아 있어요)', '지우기', true).then(function (ok) {
        if (!ok) return;
        DB.transactions = DB.transactions.filter(function (t) { return t.imp !== LI.id; });
        DB.settings.lastImport = null;
        save(); render(); toast(n + '건을 지웠어요');
      });
    },
    ocr: function (t) { startOcr(t.getAttribute('data-kind')); },
    openStocks: function () { openStocksSheet(); },
    openFixed: function () { openFixedSheet(); },
    currencies: function () { openCurrencySheet(); },
    widget: function () {
      var ok = nativeCall('requestPinWidget');
      if (ok) toast('휴대폰 안내에 따라 위젯을 놓아 주세요');
      else confirmBox('홈 화면 빈 곳을 길게 누르고 → 위젯 → “가계부” → “카드 실적”을 끌어다 놓아 주세요.', '알겠어요');
    },
    wipe: function () {
      promptBox('모든 데이터 지우기', '', { hint: '내역·자산·분류·예산이 모두 지워지고 되돌릴 수 없어요. 계속하려면 “지우기”라고 써 주세요.', ok: '지우기' }).then(function (v) {
        if (v == null) return;
        if (v.trim() !== '지우기') { toast('“지우기”라고 써야 지워져요'); return; }
        DB = defaultDB(); DB.settings.catSimple = true; dataBroken = false; save(true); pendingItems = []; localPending = []; loadPending(); setTab('ledger'); toast('모두 지웠어요');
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
      if (!p.amount && !p.famt && !(p.trade && p.tradeInfo && p.tradeInfo.qty)) { toast(p.reason || '금액을 찾지 못했어요. 직접 입력해 주세요'); }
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
        DB = migrate(obj); dataBroken = false; ensureSimpleCats(); ensurePayDay(); save(true); pendingItems = []; loadPending(); render(); toast('복원했어요');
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
    var rows = [['날짜', '시간', '구분', '대분류', '소분류', '금액', '자산', '받는 자산', '내용', '통화', '외화 금액']];
    list.forEach(function (t) {
      var c = catById(t.categoryId), top = c ? (c.parentId ? catById(c.parentId) : c) : null, sub = c && c.parentId ? c : null;
      rows.push([t.date, t.time || '', TYPE_NAME[t.type] || t.type, top ? top.name : '', sub ? sub.name : '', t.amount, accName(t.accountId), t.type === 'transfer' ? accName(t.toAccountId) : '', t.memo || '', t.cur || '', t.famt ? (t.amount < 0 ? -Math.abs(t.famt) : t.famt) : '']);
    });
    var csv = '\ufeff' + rows.map(function (r) { return r.map(csvCell).join(','); }).join('\r\n');
    onceNative('saveFile', function (d) { toast(d.ok ? 'CSV 파일을 저장했어요' : (d.msg || '저장을 취소했어요')); });
    nativeCall('saveFile', csv, 'gagyebu-' + name + '.csv', 'text/csv');
  }

  // ================= 내역 입력 =================
  function openTxForm(tx, preset) {
    if (tx && tx.type === 'trade') { openTradeDetail(tx); return; }
    var isNew = !tx;
    var lastAcc = DB.settings.lastAcc || {};
    var f;
    if (tx) {
      f = Object.assign({}, tx);
      if (tx.cardId && accById(tx.cardId)) f.accountId = tx.cardId;   // 체크카드로 쓴 건 카드로 보여요
      f.months = parseInt(tx.months, 10) || 1;
      f.cancel = tx.amount < 0;
      f.amount = Math.abs(tx.amount);
      if (tx.cur && tx.famt) { f.famt = Math.abs(tx.famt); f.rate = tx.rate || (f.famt ? f.amount / f.famt : 0); }
      else f.cur = 'KRW';
    } else {
      var n = new Date();
      f = Object.assign({ type: 'expense', amount: '', cancel: false, date: today(), time: hm(n), accountId: '', toAccountId: '', categoryId: '', memo: '', cur: 'KRW', famt: 0, rate: 0 }, preset || {});
      if (!f.accountId) f.accountId = (accById(lastAcc[f.type]) && lastAcc[f.type]) || (sortedAccounts()[0] || {}).id || '';
      var fa = accById(f.accountId);
      if (fa && fa.currency && fa.currency !== 'KRW' && (!f.cur || f.cur === 'KRW')) { f.cur = fa.currency; f.rate = curRate(fa.currency); }
    }
    var foreign = function () { return f.cur && f.cur !== 'KRW'; };
    openSheet({
      title: isNew ? '내역 추가' : '내역 수정', full: true,
      render: function (api) {
        function collect() {
          var b = api.body;
          var amt = $('#f-amt', b); if (amt) f.amount = num(amt.value);
          var fc = $('#f-cur', b); if (fc) f.cur = fc.value;
          var fx = $('#f-famt', b); if (fx) f.famt = num(fx.value);
          var fr = $('#f-rate', b); if (fr) f.rate = num(fr.value) / curUnit(f.cur);
          var c = $('#f-cancel', b); f.cancel = c ? c.checked : false;
          var d = $('#f-date', b); if (d) f.date = d.value || today();
          var tm = $('#f-time', b); if (tm) f.time = tm.value;
          var a = $('#f-acc', b); if (a) f.accountId = a.value;
          var to = $('#f-to', b); if (to) f.toAccountId = to.value;
          var m = $('#f-memo', b); if (m) f.memo = m.value;
          var mo = $('#f-months', b); f.months = mo ? (parseInt(mo.value, 10) || 1) : 1;
        }
        function draw() {
          var kind = f.type;
          var accLabel = kind === 'income' ? '입금 자산' : kind === 'transfer' ? '보내는 자산' : '결제 수단 (자산)';
          var h = '<div class="seg wide">' + ['expense', 'income', 'transfer'].map(function (k) {
            return '<button data-act="type" data-v="' + k + '" class="' + (f.type === k ? 'on ' + k : '') + '">' + TYPE_NAME[k] + '</button>';
          }).join('') + '</div>';
          var curSel = (DB.currencies.length || foreign()) ? '<select id="f-cur" class="inp cur-sel">' + curOptions(f.cur || 'KRW') + '</select>' : '';
          if (foreign()) {
            var u = curUnit(f.cur), dec = curInfo(f.cur).dec;
            h += '<label class="fld"><span>금액 (' + esc(f.cur) + ')</span><div class="amt-row">' + curSel + '<input id="f-famt" class="inp big" inputmode="decimal" placeholder="0" value="' + numStr(f.famt, dec || 2) + '">' +
              '<button class="icon-btn calc" data-act="calc" aria-label="계산기">🧮</button></div></label>';
            h += '<div class="row2"><label class="fld"><span>환율 (' + u + ' ' + esc(f.cur) + ' = 원)</span><input id="f-rate" class="inp" inputmode="decimal" value="' + numStr(f.rate * u, 4) + '" placeholder="' + (curRate(f.cur) ? '' : '환율을 넣어 주세요') + '"></label>' +
              '<label class="fld"><span>원화 금액</span><div class="amt-row"><input id="f-amt" class="inp" inputmode="numeric" placeholder="0" value="' + (f.amount ? won(f.amount) : '') + '"><span class="unit">원</span></div></label></div>' +
              '<small class="hint">카드값으로 실제 청구된 원화를 알면 원화 금액을 고쳐 주세요. 통계·예산은 원화 금액으로 계산해요.</small>';
          } else {
            h += '<label class="fld"><span>금액</span><div class="amt-row">' + curSel + '<input id="f-amt" class="inp big" inputmode="numeric" placeholder="0" value="' + (f.amount ? won(f.amount) : '') + '"><span class="unit">원</span>' +
              '<button class="icon-btn calc" data-act="calc" aria-label="계산기">🧮</button></div></label>';
          }
          if (kind !== 'transfer') h += '<label class="chk"><input type="checkbox" id="f-cancel"' + (f.cancel ? ' checked' : '') + '> 취소·환불 (' + (kind === 'expense' ? '지출에서 빼요' : '수입에서 빼요') + ')</label>';
          h += '<label class="fld"><span>날짜</span><input type="date" id="f-date" class="inp" value="' + esc(f.date) + '"></label>';
          h += '<label class="fld"><span>' + accLabel + '</span><select id="f-acc" class="inp">' + accOptions(f.accountId, '자산을 골라 주세요') + '</select></label>';
          var selA = accById(f.accountId);
          if (kind === 'expense' && selA && selA.group === 'card') {
            if (selA.cardKind === 'check') h += '<small class="hint">' + (accById(selA.payAccountId) ? '체크카드라서 ‘' + esc(accDisp(accById(selA.payAccountId))) + '’에서 바로 빠진 걸로 기록해요' : '체크카드예요. 자산 → 카드에서 연결 계좌를 정해 주세요') + '</small>';
            else {
              var mo = '<option value="1">일시불</option>';
              for (var mi = 2; mi <= 24; mi++) mo += '<option value="' + mi + '"' + (f.months === mi ? ' selected' : '') + '>' + mi + '개월 할부</option>';
              h += '<label class="fld"><span>할부</span><select id="f-months" class="inp">' + mo + '</select></label>';
            }
          }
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
          var fxEl = $('#f-famt', api.body), rateEl = $('#f-rate', api.body), curEl = $('#f-cur', api.body);
          amt.oninput = function () {
            var d = amt.value.replace(/[^\d]/g, '').replace(/^0+(?=\d)/, '');
            amt.value = d ? Number(d).toLocaleString('ko-KR') : '';
            if (fxEl && rateEl && num(fxEl.value) > 0 && d) rateEl.value = numStr(Number(d) / num(fxEl.value) * curUnit(f.cur), 4);
          };
          if (fxEl) {
            bindNumInput(fxEl, curInfo(f.cur).dec || 2);
            bindNumInput(rateEl, 4);
            var recalc = function () { var v = num(fxEl.value) * num(rateEl.value) / curUnit(f.cur); amt.value = v ? won(Math.round(v)) : ''; };
            var fo = fxEl.oninput, ro = rateEl.oninput;
            fxEl.oninput = function () { fo(); recalc(); };
            rateEl.oninput = function () { ro(); recalc(); };
          }
          if (curEl) curEl.onchange = function () {
            collect();
            f.cur = curEl.value;
            if (foreign()) { f.rate = curRate(f.cur) || 0; if (!f.famt && f.amount && f.rate) f.famt = Math.round(f.amount / f.rate * 100) / 100; if (f.famt && f.rate) f.amount = Math.round(f.famt * f.rate); }
            draw();
          };
          var accEl = $('#f-acc', api.body);
          if (accEl) accEl.addEventListener('change', function () {
            var a = accById(accEl.value);
            if (a && a.currency && a.currency !== 'KRW' && !foreign() && !num(amt.value)) { collect(); f.cur = a.currency; f.rate = curRate(a.currency); draw(); return; }
            var was = accById(f.accountId);
            if ((a && a.group === 'card') || (was && was.group === 'card')) { collect(); draw(); }
          });
          var focusEl = fxEl || amt;
          if (isNew && !(foreign() ? f.famt : f.amount)) setTimeout(function () { try { focusEl.focus(); } catch (e) { /* 무시 */ } }, 280);
        }
        delegate(api.body, {
          type: function (t) { collect(); f.type = t.getAttribute('data-v'); if (isNew && !tx) { var la = DB.settings.lastAcc[f.type]; if (la && accById(la) && !f.accountId) f.accountId = la; } draw(); },
          cat: function (t) { collect(); var id = t.getAttribute('data-id'); var cur = catTop(f.categoryId); f.categoryId = (cur && cur.id === id && f.categoryId === id) ? '' : id; draw(); },
          sub: function (t) { collect(); var id = t.getAttribute('data-id'); f.categoryId = f.categoryId === id ? (catTop(id) || {}).id : id; draw(); },
          calc: function () {
            collect();
            if (foreign()) openCalc(f.famt, function (v) { f.famt = Math.abs(Math.round(v * 100) / 100); if (f.rate) f.amount = Math.round(f.famt * f.rate); draw(); });
            else openCalc(f.amount, function (v) { f.amount = Math.abs(Math.round(v)); draw(); });
          },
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
            if (foreign() && !num(f.amount) && f.famt && f.rate) f.amount = Math.round(f.famt * f.rate);
            var amt = Math.abs(num(f.amount));
            if (foreign() && !f.famt) { toast(f.cur + ' 금액을 넣어 주세요'); return; }
            if (!amt) { toast(foreign() ? '환율이나 원화 금액을 넣어 주세요' : '금액을 넣어 주세요'); return; }
            if (!f.accountId || !accById(f.accountId)) { toast('자산을 골라 주세요'); return; }
            if (f.type === 'transfer' && (!f.toAccountId || f.toAccountId === f.accountId)) { toast('받는 자산을 다르게 골라 주세요'); return; }
            var cs = checkCardSplit(f.type, f.accountId);
            var rec = {
              id: tx ? tx.id : uid(), type: f.type, amount: (f.cancel && f.type !== 'transfer') ? -amt : amt,
              date: f.date || today(), time: f.time || '', accountId: cs.accountId,
              toAccountId: f.type === 'transfer' ? f.toAccountId : '', categoryId: f.type === 'transfer' ? '' : (f.categoryId || ''),
              memo: (f.memo || '').trim(), source: tx ? (tx.source || 'manual') : 'manual', srcHash: tx ? tx.srcHash : undefined,
              created: tx ? (tx.created || Date.now()) : Date.now()
            };
            if (!rec.srcHash) delete rec.srcHash;
            if (foreign() && f.famt) { rec.cur = f.cur; rec.famt = Math.abs(f.famt); rec.rate = Math.round(amt / Math.abs(f.famt) * 10000) / 10000; ensureCurrency(f.cur); }
            if (tx) ['imp', 'fixedId', 'bal', 'balAcc'].forEach(function (k) { if (tx[k] != null) rec[k] = tx[k]; });
            if (cs.cardId) rec.cardId = cs.cardId;
            var selAcc = accById(f.accountId);
            if (f.type === 'expense' && f.months > 1 && !f.cancel && selAcc && selAcc.group === 'card' && selAcc.cardKind !== 'check') rec.months = f.months;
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
    var srcName = x.source === 'sms' ? '문자' : x.source === 'paste' ? '붙여넣기' : x.source === 'fixed' ? '고정 지출' : '알림';
    var when = new Date(x.ts || Date.now());
    var meta = (x.sender && !/^[\d\s+\-]+$/.test(x.sender) ? esc(x.sender) + ' · ' : '') + (when.getMonth() + 1) + '/' + when.getDate() +
      (p.inst ? ' · ' + esc(p.inst) + (p.acct ? ' ' + esc(p.acct) : p.tail ? ' ' + esc(p.tail) : '') : '');
    if (s.type === 'bill') {
      var bA = accById(s.accountId);
      return '<div class="pcard card" data-id="' + esc(x.id) + '">' +
        '<div class="pc-head"><span class="badge">💳 결제 예정 안내</span><span class="muted">' + meta + '</span></div>' +
        '<p class="hint">카드사가 알려 준 다음 카드값이에요. 아직 빠져나간 돈이 아니라서 내역에는 넣지 않고, 결제일에 통장 잔액이 모자라지 않은지 확인하는 데 써요.</p>' +
        '<details class="raw"><summary>원문 보기</summary><pre>' + esc(x.body) + '</pre></details>' +
        '<div class="row2"><input class="inp" data-f="amount" inputmode="numeric" value="' + (s.amount ? won(s.amount) : '') + '" placeholder="결제 금액">' +
        '<input class="inp pc-date" type="date" data-f="date" value="' + esc(s.date) + '"></div>' +
        '<select class="inp" data-f="accountId">' + accOptionsWhere(s.accountId, '어느 카드인가요?', function (a) { return a.group === 'card' && a.cardKind !== 'check'; }) + '</select>' +
        (bA && !accById(bA.payAccountId) ? '<small class="hint pc-note">이 카드의 결제 계좌를 자산 → 카드에서 정하면, 잔액이 모자랄 때 미리 알려 드려요.</small>' : '') +
        '<div class="pc-actions"><button class="btn" data-act="pIgnore">무시</button><button class="btn primary grow" data-act="pSave">결제 예정으로 저장</button></div></div>';
    }
    if (s.type === 'loan') {
      var lA = accById(s.loanId), lw = [];
      if (x.dup) lw.push('이번 달 이자는 이미 기록한 것 같아요');
      if (s.unsure && !x.touched) lw.push('어느 대출인지 확인해 주세요');
      if (!lA) lw.push('어느 대출인지 골라 주세요');
      if (!s.accountId && (s.principal > 0 || !lA || accType(lA) !== '마이너스통장')) lw.push('돈이 빠진 통장을 골라 주세요');
      return '<div class="pcard card" data-id="' + esc(x.id) + '">' +
        '<div class="pc-head"><span class="badge">🧾 대출 ' + (s.principal > 0 ? '원리금' : '이자') + (x.source === 'loan' ? ' (내는 날)' : '') + '</span><span class="muted">' + meta + '</span></div>' +
        (lw.length ? '<div class="pc-warn">' + lw.map(esc).join(' · ') + '</div>' : '') +
        '<details class="raw"><summary>원문 보기</summary><pre>' + esc(x.body) + '</pre></details>' +
        '<select class="inp" data-f="loanId">' + accOptionsWhere(s.loanId, '어느 대출인가요?', function (a) { return isLoan(a); }) + '</select>' +
        '<div class="row2"><label><small>이자</small><input class="inp" data-f="interest" inputmode="numeric" value="' + (s.interest ? won(s.interest) : '') + '" placeholder="0"></label>' +
        '<label><small>원금 갚은 돈</small><input class="inp" data-f="principal" inputmode="numeric" value="' + (s.principal ? won(s.principal) : '') + '" placeholder="0"></label></div>' +
        '<label class="pc-acc"><small>돈이 빠진 통장</small><select class="inp" data-f="accountId">' + loanFromOptions(lA, s.accountId, lA && accType(lA) === '마이너스통장') + '</select></label>' +
        '<input class="inp pc-date" type="date" data-f="date" value="' + esc(s.date) + '">' +
        '<small class="hint pc-note">' + (x.source === 'loan' ? '이자 내는 날이라 미리 계산해 뒀어요. 은행 문자·앱에 나온 금액으로 고쳐서 등록하세요. ' : '') +
        '이자는 지출로, 원금은 대출을 갚은 이체로 나눠 기록해요.</small>' +
        '<div class="pc-actions"><button class="btn" data-act="pIgnore">' + (x.source === 'loan' ? '이번 달 건너뛰기' : '무시') + '</button>' + (x.source !== 'loan' ? '<button class="btn" data-act="pNotLoan">대출 아님</button>' : '') + '<button class="btn primary grow" data-act="pSave">등록</button></div></div>';
    }
    var warn = [];
    if (x.dup) warn.push('이미 등록된 것 같아요');
    var tradeMode = p.trade && p.tradeInfo && x.tradeMode !== false;
    if (!p.amount && !tradeMode && !(s.cur && s.amount)) warn.push(p.reason || '금액을 찾지 못했어요');
    if (s.cur && !s.rate && !s.amount) warn.push(s.cur + ' 환율을 몰라요. 원화 금액을 넣거나 더보기 → 보조 화폐에서 환율을 받아 주세요');
    if (!s.accountId && !tradeMode) {
      var sameI = p.inst ? DB.accounts.filter(function (a) { return !a.hidden && a.inst === p.inst; }) : [];
      var seenN = p.acct || p.tail;
      if (sameI.length && seenN) warn.push(p.inst + ' 번호(' + seenN + ')가 등록한 것과 달라요. 맞는 자산을 고르면 이 번호를 배워 둬요');
      else if (p.inst && !sameI.length && s.type !== 'transfer') warn.push(p.inst + ' 자산이 아직 없어요. 자산 → ＋에서 추가하거나 아래에서 골라 주세요');
      else warn.push('자산을 골라 주세요');
    }
    else if (s.unsure && !x.touched && !tradeMode) warn.push('같은 곳 계좌·카드가 여러 개예요. 맞는 걸 골랐는지 확인해 주세요');
    if (tradeMode) {
      var ti = x.trade || (x.trade = Object.assign({}, p.tradeInfo, { acc: matchAccount(p.inst, p.tail) || (sortedAccounts().filter(function (a) { return a.group === 'invest'; })[0] || {}).id || '' }));
      var held = findStock('', ti.name);
      return '<div class="pcard card" data-id="' + esc(x.id) + '">' +
        '<div class="pc-head"><span class="badge">📈 주식 체결</span><span class="muted">' + meta + '</span></div>' +
        (warn.length ? '<div class="pc-warn">' + warn.map(esc).join(' · ') + '</div>' : '') +
        '<details class="raw"><summary>원문 보기</summary><pre>' + esc(x.body) + '</pre></details>' +
        '<div class="seg small"><button data-act="tSide" data-v="buy" class="' + (ti.side !== 'sell' ? 'on income' : '') + '">매수</button><button data-act="tSide" data-v="sell" class="' + (ti.side === 'sell' ? 'on expense' : '') + '">매도</button></div>' +
        '<div class="row2"><input class="inp" data-t="name" value="' + esc(ti.name || '') + '" placeholder="종목 이름"><input class="inp" data-t="qty" inputmode="decimal" value="' + numStr(ti.qty, 4) + '" placeholder="수량 (주)"></div>' +
        '<div class="row2"><input class="inp" data-t="price" inputmode="decimal" value="' + numStr(ti.price, 4) + '" placeholder="체결 단가"><select class="inp" data-t="acc">' + accOptions(ti.acc, '증권 계좌') + '</select></div>' +
        '<small class="hint">' + (held ? '지금 보유: ' + esc(held.name) + ' ' + fmtNum(held.qty, held.qty % 1 ? 4 : 0) + '주 · 평단 ' + fmtCur(held.avg, held.cur) : '보유 주식에 없는 종목이에요' + (ti.side === 'sell' ? '' : ' (새로 추가돼요)')) + '</small>' +
        '<div class="pc-actions"><button class="btn" data-act="pIgnore">무시</button><button class="btn" data-act="pNormal">일반 내역</button><button class="btn primary grow" data-act="pTrade">보유 주식에 반영</button></div></div>';
    }
    var h = '<div class="pcard card" data-id="' + esc(x.id) + '">' +
      '<div class="pc-head"><span class="badge">' + srcName + '</span><span class="muted">' + meta + '</span></div>' +
      (warn.length ? '<div class="pc-warn">' + warn.map(esc).join(' · ') + '</div>' : '') +
      (x.twin ? '<div class="pc-twin">🔗 출금 알림과 입금 알림 2개를 <b>내 계좌끼리 이체</b> 하나로 묶었어요 <button class="link" data-act="pUnpair">따로 보기</button></div>'
        : s.type === 'transfer' && s.ownTr ? '<div class="pc-twin">🔁 내 다른 계좌' + (mentionsMyName(p, x.body) ? '(내 이름)' : '') + '가 보여서 이체로 골라 뒀어요</div>' : '') +
      '<details class="raw"><summary>원문 보기</summary><pre>' + esc(x.body) + (x.twin ? '\n\n— 같이 묶은 알림 —\n' + esc(x.twin.body) : '') + '</pre></details>' +
      '<div class="seg small">' + ['expense', 'income', 'transfer'].map(function (k) {
        return '<button data-act="pType" data-v="' + k + '" class="' + (s.type === k ? 'on ' + k : '') + '">' + TYPE_NAME[k] + '</button>';
      }).join('') + '</div>' +
      '<div class="row2"><input class="inp" data-f="amount" inputmode="numeric" value="' + (s.amount ? won(s.amount) : '') + '" placeholder="금액">' +
      (s.type !== 'transfer' ? '<label class="chk small"><input type="checkbox" data-f="cancel"' + (s.cancel ? ' checked' : '') + '> 취소·환불</label>' : '<input class="inp pc-date" type="date" data-f="date" value="' + esc(s.date) + '">') + '</div>';
    if (s.cur && s.famt) h += '<div class="pc-fx">💱 ' + fmtCur(s.famt, s.cur) + (s.rate ? ' × ' + esc(rateLabel(s.cur)) + ' → 위 금액(원)' : ' · 환율 없음') + '</div>';
    // 자산은 한 줄 전체로 (이름·끝자리가 잘리지 않게)
    if (s.type === 'transfer') {
      h += '<label class="pc-acc"><small>보내는 곳</small><select class="inp" data-f="accountId">' + accOptions(s.accountId, '보내는 자산') + '</select></label>' +
        '<label class="pc-acc"><small>받는 곳</small><select class="inp" data-f="toAccountId">' + accOptions(s.toAccountId, '받는 자산') + '</select></label>';
    } else {
      h += '<select class="inp" data-f="accountId">' + accOptions(s.accountId, s.type === 'income' ? '입금 자산' : '결제 자산') + '</select>' +
        '<div class="row2"><input class="inp pc-date" type="date" data-f="date" value="' + esc(s.date) + '"><select class="inp" data-f="categoryId">' + catOptions(s.type, s.categoryId) + '</select></div>';
    }
    var notes = [], cA = accById(s.accountId);
    if (s.type !== 'transfer' && cA && cA.group === 'card' && cA.cardKind === 'check') {
      notes.push(accById(cA.payAccountId) ? '💳 체크카드라서 ‘' + esc(accDisp(accById(cA.payAccountId))) + '’에서 바로 빠진 걸로 기록해요' : '💳 체크카드예요. 자산 → 카드에서 연결 계좌를 정하면 그 통장 잔액이 바로 줄어요');
    }
    if (s.type === 'transfer' && p.cardPay) notes.push('💳 카드값이 빠져나간 문자라서 <b>이체</b>로 넣어요 (카드로 쓴 돈을 지출로 두 번 세지 않게)');
    if (s.type === 'expense' && s.months > 1 && !s.cancel) notes.push('💳 ' + s.months + '개월 할부 · 카드값은 한 달에 약 ' + won(Math.round((s.amount || 0) / s.months)) + '원씩');
    if (p.balance != null) notes.push('문자에 찍힌 잔액 ' + won(p.balance) + '원');
    h += notes.map(function (n) { return '<small class="hint pc-note">' + n + '</small>'; }).join('');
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
      var el = e.target, tf = el.getAttribute && el.getAttribute('data-t');
      if (tf) {
        var tc = el.closest('.pcard'), tx = tc && findPending(tc.getAttribute('data-id'));
        if (tx && tx.trade) tx.trade[tf] = tf === 'qty' || tf === 'price' ? num(el.value) : el.value;
        return;
      }
      var f = el.getAttribute && el.getAttribute('data-f');
      if (!f) return;
      var card = el.closest('.pcard'); if (!card) return;
      var x = findPending(card.getAttribute('data-id')); if (!x) return;
      x.touched = true;
      if (f === 'amount' || f === 'interest' || f === 'principal') {
        var d = el.value.replace(/[^\d]/g, '');
        if (e.type === 'input') el.value = d ? Number(d).toLocaleString('ko-KR') : '';
        x.s[f] = d ? Number(d) : 0;
        if (f !== 'amount') x.s.amount = (x.s.interest || 0) + (x.s.principal || 0);
      } else if (f === 'loanId' && e.type === 'change') {
        x.s.loanId = el.value;
        var nl = accById(el.value);
        if (nl) {
          var sp = loanSplit(nl, x.s.amount || x.p.amount);
          x.s.interest = sp.interest; x.s.principal = sp.principal; x.s.memo = nl.name + ' 이자';
          if (!x.s.accountId && accById(loanOf(nl).payAcc)) x.s.accountId = loanOf(nl).payAcc;
        }
        refreshCard(card, x); renderPendingTools(api); return;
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
        var isBill = x.s.type === 'bill', isLoanX = x.s.type === 'loan';
        if (registerPending(x, false)) { toast(isBill ? '결제 예정 금액을 저장했어요' : isLoanX ? '대출 이자를 기록했어요' + (x.s.principal > 0 ? ' · 잔액이 ' + won(x.s.principal) + '원 줄었어요' : '') : '등록했어요'); refreshSuggestions(); afterPendingChange(api); }
      },
      pIgnore: function (t) {
        var x = findPending(t.closest('.pcard').getAttribute('data-id')); if (!x) return;
        ignorePending(x); afterPendingChange(api);
      },
      pUnpair: function (t) {
        var card = t.closest('.pcard'), x = findPending(card.getAttribute('data-id')); if (!x || !x.twin) return;
        var tw = x.twin;
        noPairIds[x.id] = noPairIds[tw.id] = 1;
        delete x.twin;
        x.s = suggestFor(x.p, String(x.body || '').replace(/\s+/g, ' '));
        pendingItems.push(tw);
        renderPendingSheet(api);
      },
      pNotLoan: function (t) {
        var card = t.closest('.pcard'), x = findPending(card.getAttribute('data-id')); if (!x) return;
        var acc = x.s.accountId;
        x.s = { type: 'expense', amount: x.p.amount || 0, cancel: false, date: x.s.date, time: x.s.time, accountId: acc && acc !== x.s.loanId ? acc : '', toAccountId: '', categoryId: dictCategory(x.p.merchant || '', 'expense'), memo: x.p.merchant || '', side: 'from', months: 1 };
        x.touched = true;
        refreshCard(card, x); renderPendingTools(api);
      },
      tSide: function (t) {
        var card = t.closest('.pcard'), x = findPending(card.getAttribute('data-id')); if (!x || !x.trade) return;
        x.trade.side = t.getAttribute('data-v'); refreshCard(card, x);
      },
      pNormal: function (t) {
        var card = t.closest('.pcard'), x = findPending(card.getAttribute('data-id')); if (!x) return;
        x.tradeMode = false; refreshCard(card, x); renderPendingTools(api);
      },
      pTrade: function (t) {
        var x = findPending(t.closest('.pcard').getAttribute('data-id')); if (!x || !x.trade) return;
        if (applyTrade(x.trade, x.trade.acc, x.p.date)) {
          ignorePending(x);
          toast('보유 주식에 반영했어요');
          afterPendingChange(api);
          refreshPrices(true);
        }
      },
      pPaste: function () { pasteMessage(); }
    });
  }
  function readyPending() {
    return pendingItems.filter(function (x) {
      if (x.p.trade && x.p.tradeInfo && x.tradeMode !== false) return false;
      if (x.s.type === 'bill' || (x.s.unsure && !x.touched)) return false;
      if (x.s.type === 'loan') {
        var rl = accById(x.s.loanId);
        return !x.dup && !!rl && (x.s.interest > 0 || x.s.principal > 0) && (!(x.s.principal > 0 || accType(rl) !== '마이너스통장') || (x.s.accountId && x.s.accountId !== x.s.loanId));
      }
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
          var list = DB.transactions.filter(function (t) { return t.accountId === a.id || t.toAccountId === a.id || t.cardId === a.id; }).sort(txSort);
          var idLine = [a.inst, a.num].filter(Boolean).join(' · ');
          var kindName = groupOf(a.group).name + (a.group === 'card' ? (a.cardKind === 'check' ? ' · 체크' : ' · 신용') : accType(a) ? ' · ' + accType(a) : '');
          var inv = a.group === 'invest', topV = inv ? accKrw(a, bal) + stocksSummary(a.id).evalK : bal;
          var h = '<div class="card net"><span>' + groupOf(a.group).icon + ' ' + (inv ? '증권 계좌 합계 (예수금 + 주식)' : isLoan(a) ? kindName + ' · 남은 원금' : kindName + ' 잔액') + '</span><b class="' + (topV < 0 ? 'exp' : '') + '">' + won(topV) + '원</b>' +
            (idLine ? '<small class="muted">' + esc(idLine) + '</small>' : '') +
            (a.memo ? '<small class="muted">' + esc(a.memo) + '</small>' : '') + '</div>';
          if (a.src === 'capture' || a.src === 'excel') h += '<p class="hint">ℹ️ ' + (a.src === 'capture' ? '화면 캡쳐를 읽을 때' : '엑셀·CSV를 가져올 때') + ' 만들어진 자산이에요' + (a.created ? ' (' + md(a.created) + ')' : '') + '. 내 것이 아니면 자산 수정 → 삭제로 지워요.</p>';
          h += smsBalanceHint(a, bal);
          if (a.group === 'invest') h += investBreakdownHtml(a, bal);
          if (isLoan(a)) h += loanDetailHtml(a, bal);
          var paD = parentOf(a);
          if (paD) h += '<div class="card pk-card"><div class="kv"><span>‘' + esc(paD.name) + '’ 안 주머니</span><b>' + esc(accType(a) || '주머니') + '</b></div>' +
            '<div class="btn-row"><button class="btn" data-act="pkIn">⇄ 통장에서 채우기</button><button class="btn" data-act="pkOut">통장으로 꺼내기</button></div></div>';
          else if (pocketsOf(a).length) h += pocketsCardHtml(a);
          if (!paD && a.group !== 'card' && cardsOf(a).length) h += linkedCardsHtml(a);
          if (a.group === 'card') h += cardDetailHtml(a);
          else if (!groupOf(a.group).liability) h += accFlowsHtml(a);
          h += '<div class="btn-row"><button class="btn" data-act="edit">✏️ 자산 수정</button><button class="btn" data-act="add">＋ 이 자산으로 기록</button></div>';
          if (a.group === 'bank' && !paD && !a.hidden) h += '<button class="link center" data-act="addPocket">＋ 이 통장 안 주머니 추가 (세이프박스·나눠모으기·저금통)</button>';
          if (a.inst && a.group !== 'cash') h += '<button class="link center" data-act="sameInst">＋ ' + esc(a.inst) + ' ' + (a.group === 'card' ? '카드' : '계좌') + ' 하나 더 추가</button>';
          h += '<div class="card list">' + (list.length ? list.slice(0, 300).map(function (t) { return '<div class="sdate">' + t.date + '</div>' + txRowHtml(t, a.id); }).join('') : '<div class="empty small">아직 내역이 없어요</div>') + '</div>';
          api.body.innerHTML = h;
        }
        delegate(api.body, {
          edit: function () { openAccountForm(a, draw); },
          add: function () { openTxForm(null, { accountId: a.id, type: 'expense' }); },
          editFx: function () { openAccountForm(a, draw); },
          openStocks: function () { openStocksSheet(); },
          loanPay: function () { openLoanPayForm(a, draw); },
          openPocket: function (t) { openAccountDetail(t.getAttribute('data-id')); },
          addPocket: function () { openAccountForm(null, draw, { parentId: a.id, inst: a.inst || '', group: 'saving' }); },
          pkIn: function () { var pa = parentOf(a); if (pa) openTxForm(null, { type: 'transfer', accountId: pa.id, toAccountId: a.id, memo: a.name + ' 채우기' }); },
          pkOut: function () { var pa = parentOf(a); if (pa) openTxForm(null, { type: 'transfer', accountId: a.id, toAccountId: pa.id, memo: a.name + ' 꺼내기' }); },
          loanMore: function () { openTxForm(null, { type: 'transfer', accountId: accById(loanOf(a).payAcc) ? loanOf(a).payAcc : '', toAccountId: a.id, memo: a.name + ' 원금 상환' }); },
          editTx: function (t) { var tx = DB.transactions.filter(function (x) { return x.id === t.getAttribute('data-id'); })[0]; if (tx) openTxForm(tx); },
          sameInst: function () { openAccountForm(null, draw, { inst: a.inst, group: a.group, cardKind: a.cardKind || 'credit', payAccountId: a.group === 'card' ? (a.payAccountId || '') : '', payDay: a.group === 'card' ? (a.payDay || 0) : 0 }); },
          fixBal: function (t) {
            var v = Number(t.getAttribute('data-v')), cur = computeBalances()[a.id] || 0;
            a.initial = (Number(a.initial) || 0) + (v - cur);
            save(); draw(); render(); toast('잔액을 ' + won(v) + '원으로 맞췄어요');
          },
          setBill: function () {
            var next = cardBills(a, today(), ymd(addDays(parseYmd(today()), 70))).filter(function (b) { return !b.paid; })[0];
            if (!next) { toast('결제일을 먼저 정해 주세요'); return; }
            promptBox(dayTitle(next.date) + ' 카드값', next.amount ? won(next.amount) : '', { numeric: true, ok: '저장', hint: '카드사 앱·문자에 나온 결제 예정 금액을 넣으면, 계산한 금액 대신 이 금액으로 잔액을 확인해요.' }).then(function (v) {
              if (v == null) return;
              var n = num(v);
              if (!(n > 0)) { toast('금액을 넣어 주세요'); return; }
              a.bill = { amount: Math.round(n), due: next.date, at: today() };
              save(); draw(); render(); toast('저장했어요');
            });
          },
          clearBill: function () { delete a.bill; save(); draw(); render(); }
        });
        api.opts.onClose = function () { render(); };
        api.redraw = draw;
        draw();
      }
    });
  }
  function instOptions(sel, group) {
    var want = instKindFor(group), list = instList(want).concat(instList().filter(function (n) { return instList(want).indexOf(n) < 0; }));
    if (sel && list.indexOf(sel) < 0) list.unshift(sel);
    return list.map(function (n) { return '<option value="' + esc(n) + '"' + (n === sel ? ' selected' : '') + '>' + esc(n) + '</option>'; }).join('');
  }
  function payDayOptions(sel, emptyLabel) {
    var h = '<option value="0">' + emptyLabel + '</option>';
    for (var d = 1; d <= 31; d++) h += '<option value="' + d + '"' + (+sel === d ? ' selected' : '') + '>' + (d === 31 ? '말일' : '매달 ' + d + '일') + '</option>';
    return h;
  }
  /** 카드 이용 기간 설명 (자산 수정 화면) */
  function cycleHint(f) {
    if (!(f.payDay > 0)) return '결제일을 정하면 언제 쓴 돈이 언제 빠져나가는지 계산해요.';
    var nc = AL.nextCycles(f, today(), 2);
    return nc.map(function (c) { return AL.cycleText(c) + (c.pay !== c.payNominal ? ' (주말이라 미뤄져요)' : ''); }).join('<br>') +
      '<br><span class="muted">카드사마다 조금씩 달라요. 명세서와 다르면 이용 기간을 직접 골라 주세요. 공휴일이면 다음 영업일에 빠져요.</span>';
  }
  function openAccountForm(acc, after, preset) {
    var isNew = !acc;
    var bal = acc ? (computeBalances()[acc.id] || 0) : 0;
    var f = acc ? Object.assign({}, acc, { keys: acc.keys.slice() }) : Object.assign({ name: '', group: 'bank', keys: [], perfTarget: 0, memo: '', hidden: false, currency: 'KRW', inst: '', num: '', cardKind: 'credit', payAccountId: '', payDay: 0, cutDay: '', atype: '' }, preset || {});
    f.atype = f.atype || '';
    f.parentId = f.parentId || '';
    f.loan = loanOf(acc || f);
    if (!f.currency) f.currency = 'KRW';
    if (!f.cardKind) f.cardKind = 'credit';
    if (f.cutDay == null) f.cutDay = '';
    f.fxList = fxCash(f).map(function (x) { return { cur: x.cur, amt: x.amt }; });
    if (!f.fxList.length) f.fxList = [{ cur: 'USD', amt: 0 }];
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
          var ai = $('#a-inst', b); if (ai) f.inst = ai.value;
          var an = $('#a-num', b); if (an) f.num = an.value.trim();
          var ap = $('#a-pay', b); if (ap) f.payAccountId = ap.value;
          var ad = $('#a-payday', b); if (ad) f.payDay = parseInt(ad.value, 10) || 0;
          var ac = $('#a-cut', b); if (ac) f.cutDay = ac.value === '' ? '' : parseInt(ac.value, 10);
          // 칩으로 고른 종류는 칸에 안 보여요 (칸은 직접 입력용)
          var at = $('#a-type', b); if (at && (at.value.trim() || !isTypeChip(f.atype))) f.atype = at.value.trim();
          var apr = $('#a-parent', b); if (apr) f.parentId = apr.value;
          var lr = $('#l-rate', b);
          if (lr) {
            var L = f.loan;
            L.rate = parseFloat(String(lr.value).replace(/[^\d.]/g, '')) || 0;
            L.day = parseInt($('#l-day', b).value, 10) || 0;
            L.repay = $('#l-repay', b).value;
            L.payAcc = $('#l-pay', b).value;
            L.maturity = $('#l-mat', b).value || '';
            L.monthly = num($('#l-monthly', b).value);
            var ll = $('#l-limit', b); if (ll) L.limit = num(ll.value);
            L.remind = $('#l-remind', b).checked;
          }
          if ($('.fx-row', b)) f.fxList = $$('.fx-row', b).map(function (r) { return { cur: $('.fx-cur', r).value, amt: num($('.fx-amt', r).value) }; });
          var hd = $('#a-hidden', b); f.hidden = hd ? hd.checked : false;
          var cu = $('#a-cur', b); if (cu) f.currency = cu.value;
        }
        function curType() { return f.atype || AL.guessAccType(f.name, f.group); }
        function isTypeChip(t) { return !!t && (['bank', 'saving', 'invest', 'loan'].some(function (g) { return AL.ACC_TYPES[g].indexOf(t) >= 0; }) || AL.POCKET_TYPES.some(function (x) { return x[0] === t; })); }
        /** 주머니를 넣을 수 있는 통장 (은행 통장, 주머니가 아닌 것) */
        function parentChoices() {
          if ((f.group !== 'bank' && f.group !== 'saving') || (acc && pocketsOf(acc, true).length)) return [];
          var list = DB.accounts.filter(function (x) { return !x.hidden && x.group === 'bank' && !x.parentId && (!acc || x.id !== acc.id); });
          if (f.parentId && accById(f.parentId) && !list.some(function (x) { return x.id === f.parentId; })) list.push(accById(f.parentId));
          return list;
        }
        function loanPreviewHtml() {
          var L = f.loan, debt = Math.abs(curInput) || 0, pl = AL.loanPlan(L, debt, today());
          if (!pl.debt) return '<small class="hint">남은 원금을 넣으면 매달 낼 이자를 계산해요.</small>';
          if (!(L.rate > 0) && !(L.monthly > 0)) return '<small class="hint">연 이자율을 넣으면 매달 낼 이자를 계산해요.</small>';
          var t = '매달 ' + (pl.exact ? '' : '약 ') + '<b>' + won(pl.total) + '원</b>' + (pl.principal > 0 ? ' (이자 ' + (pl.exact ? '약 ' : '') + won(pl.interest) + ' + 원금 ' + won(pl.principal) + ')' : ' (이자)');
          if (pl.days) {
            var dd = parseYmd(pl.due), n1 = nextYM(dd.getFullYear(), dd.getMonth() + 1, 1), p2 = AL.loanPlan(L, debt, today(), AL.loanDue(L, n1.y, n1.m));
            t = md(pl.due) + ' (' + pl.days + '일치) ' + (pl.exact ? '' : '약 ') + '<b>' + won(pl.total) + '원</b>' + (pl.principal > 0 ? ' (이자 ' + won(pl.interest) + ' + 원금 ' + won(pl.principal) + ')' : '') +
              '<br>' + md(p2.due) + ' (' + p2.days + '일치) ' + (p2.exact ? '' : '약 ') + won(p2.total) + '원';
            if (!pl.exact) t += '<br>이자는 일수만큼 계산해서 달마다 달라요.';
          }
          if (pl.needMat) t += '<br>만기일이나 매달 내는 금액을 넣으면 원금 갚는 돈도 계산해요.';
          if (pl.months) t += '<br>만기까지 ' + pl.months + '개월 남았어요.';
          if (L.rate > 0) t += '<br>1년 이자 약 ' + won(Math.round(pl.debt * L.rate / 100)) + '원';
          return '<small class="hint">💡 ' + t + '<br><span class="muted">은행은 날짜 수로 이자를 계산해서 조금 달라요. 문자가 오거나 직접 기록하면 실제 금액으로 남아요.</span></small>';
        }
        function draw() {
          var h = '';
          if (isNew && f.group !== 'loan' && !f.parentId) h += '<div class="fld"><span>빠른 선택</span><div class="chips">' + PRESETS.map(function (p, i) {
            return '<button class="chip small" data-act="preset" data-i="' + i + '">' + groupOf(p.group).icon + ' ' + esc(p.name) + '</button>';
          }).join('') + '</div></div>';
          var sameInst = f.inst ? DB.accounts.filter(function (a) { return a.inst === f.inst && (!acc || a.id !== acc.id); }) : [];
          h += '<label class="fld"><span>이름</span><input id="a-name" class="inp" value="' + esc(f.name) + '" placeholder="' + (f.group === 'loan' ? '예: 전세대출, KB 신용대출' : '예: 월급통장, 주택청약, 신한카드 Deep') + '">' +
            (sameInst.length ? '<small class="hint">' + esc(f.inst) + ' ' + (f.group === 'card' ? '카드' : '계좌') + '가 이미 ' + sameInst.length + '개 있어요 (' + esc(sameInst.map(function (a) { return a.name; }).join(', ')) + '). 이름을 다르게 하고 아래에 번호를 적으면 문자가 와도 구별해요.</small>' : '') + '</label>';
          h += '<label class="fld"><span>종류</span><select id="a-group" class="inp">' + GROUPS.map(function (g) {
            return '<option value="' + g.id + '"' + (f.group === g.id ? ' selected' : '') + '>' + g.icon + ' ' + g.name + '</option>';
          }).join('') + '</select></label>';
          // 통장 안 주머니 (토스 나눠모으기·카카오뱅크 세이프박스 등)
          var pChoices = parentChoices();
          if (pChoices.length) h += '<label class="fld"><span>어디에 있는 돈인가요?</span><select id="a-parent" class="inp"><option value="">따로 있는 계좌·통장</option>' +
            pChoices.map(function (x) { return '<option value="' + x.id + '"' + (x.id === f.parentId ? ' selected' : '') + '>' + esc(accDisp(x)) + ' 안 (주머니)</option>'; }).join('') + '</select>' +
            '<small class="hint">토스 나눠모으기, 카카오뱅크 세이프박스·저금통처럼 통장 안에서 따로 모으는 돈이면 그 통장을 골라요. 통장 바로 아래에 붙여서 보여 줘요.</small></label>';
          var pocketMode = !!(f.parentId && accById(f.parentId));
          // 계좌 종류: 같은 은행 안에서 나눠 보기
          var tChoices = pocketMode ? AL.POCKET_TYPES.map(function (x) { return { n: x[0], g: x[1] }; }) : f.group === 'bank' || f.group === 'saving' ? AL.ACC_TYPES.bank.map(function (n) { return { n: n, g: 'bank' }; }).concat(AL.ACC_TYPES.saving.map(function (n) { return { n: n, g: 'saving' }; }))
            : (AL.ACC_TYPES[f.group] || []).map(function (n) { return { n: n, g: f.group }; });
          if (tChoices.length) {
            var ct = curType();
            h += '<div class="fld"><span>' + (pocketMode ? '주머니 종류' : f.group === 'loan' ? '대출 종류' : '계좌 종류') + '</span><div class="chips">' + tChoices.map(function (t) {
              return '<button class="chip small' + (t.n === ct ? ' on' : '') + '" data-act="atype" data-v="' + esc(t.n) + '" data-g="' + t.g + '">' + esc(t.n) + '</button>';
            }).join('') + '</div><input id="a-type" class="inp type-inp" value="' + (isTypeChip(f.atype) ? '' : esc(f.atype)) + '" placeholder="' + (ct && !f.atype ? '이름으로 짐작했어요 · 다르면 고르거나 직접 입력' : '목록에 없으면 직접 입력 (예: 내집마련적금)') + '">' +
              '<small class="hint">같은 은행 계좌를 종류별로 나눠서 보여 줘요.' + (f.group === 'bank' || f.group === 'saving' ? ' 적금·청약을 고르면 ‘저축·적금’으로 옮겨요.' : '') + '</small></div>';
          }
          if (f.group !== 'cash' && !pocketMode) {
            h += '<div class="row2"><label class="fld"><span>' + (f.group === 'card' ? '카드사' : f.group === 'invest' ? '증권사' : '은행') + '</span><select id="a-inst" class="inp"><option value="">고르기</option>' + instOptions(f.inst, f.group) + '</select></label>' +
              '<label class="fld"><span>' + (f.group === 'card' ? '카드 번호' : '계좌 번호') + '</span><input id="a-num" class="inp" value="' + esc(f.num || '') + '" placeholder="' + (f.group === 'card' ? '끝 4자리 (예: 1234)' : '예: 110-123-456789') + '"></label></div>' +
              '<small class="hint">번호는 일부만 적어도 돼요. 문자·알림·캡쳐에 찍힌 번호로 같은 은행의 여러 계좌를 구별하고, 한 번 등록하면 번호를 알아서 배워요. 여러 개면 쉼표로 나눠요.</small>';
          }
          if (f.group === 'card') {
            h += '<div class="fld"><span>카드 종류</span><div class="seg wide"><button data-act="ckind" data-v="credit" class="' + (f.cardKind !== 'check' ? 'on' : '') + '">신용카드</button><button data-act="ckind" data-v="check" class="' + (f.cardKind === 'check' ? 'on' : '') + '">체크카드</button></div></div>';
            var bankOpts = accOptionsWhere(f.payAccountId, '통장을 골라 주세요', function (a) { return !groupOf(a.group).liability && a.group !== 'invest' && (!acc || a.id !== acc.id); });
            if (f.cardKind === 'check') {
              h += '<label class="fld"><span>연결 계좌</span><select id="a-pay" class="inp">' + bankOpts + '</select>' +
                '<small class="hint">체크카드로 쓴 돈은 이 통장에서 바로 빠진 걸로 기록해요. 카드 실적은 이 카드로 세요.</small></label>';
            } else {
              h += '<div class="row2"><label class="fld"><span>결제일</span><select id="a-payday" class="inp">' + payDayOptions(f.payDay, '모름') + '</select></label>' +
                '<label class="fld"><span>결제 계좌 (카드값 빠지는 통장)</span><select id="a-pay" class="inp">' + bankOpts + '</select></label></div>';
              if (f.payDay > 0) {
                var cutOpts = '<option value=""' + (f.cutDay === '' ? ' selected' : '') + '>자동 (' + (AL.autoCut(f.payDay) ? '매달 ' + AL.autoCut(f.payDay) + '일' : '말일') + '까지 쓴 돈)</option>';
                for (var cd = 1; cd <= 28; cd++) cutOpts += '<option value="' + cd + '"' + (f.cutDay !== '' && +f.cutDay === cd ? ' selected' : '') + '>매달 ' + cd + '일까지 쓴 돈</option>';
                cutOpts += '<option value="0"' + (f.cutDay !== '' && +f.cutDay === 0 ? ' selected' : '') + '>매달 말일까지 쓴 돈</option>';
                h += '<label class="fld"><span>이용 기간</span><select id="a-cut" class="inp">' + cutOpts + '</select><small class="hint" id="a-cyc">' + cycleHint(f) + '</small></label>';
              } else h += '<small class="hint">' + cycleHint(f) + '</small>';
            }
          }
          var fcur = f.currency && f.currency !== 'KRW';
          if (f.group !== 'loan' || fcur) h += '<label class="fld"><span>통화</span><select id="a-cur" class="inp">' + curOptions(f.currency, ['USD']) + '</select>' +
            '<small class="hint">외화 통장이면 통화를 바꿔 주세요. 다른 통화는 더보기 → 보조 화폐에서 추가해요.</small></label>';
          h += '<label class="fld"><span>' + (f.group === 'loan' ? '남은 원금 (대출 잔액)' : liability() ? '지금 갚아야 할 금액' : f.group === 'invest' ? '원화 예수금 (지금 잔액)' : '지금 잔액') + '</span><div class="amt-row"><input id="a-bal" class="inp" inputmode="' + (fcur ? 'decimal' : 'numeric') + '" value="' + (curInput ? (fcur ? numStr(curInput, 2) : won(curInput)) : '') + '" placeholder="0"><span class="unit">' + (fcur ? esc(f.currency) : '원') + '</span></div>' +
            '<small class="hint">' + (f.group === 'loan' ? '대출 앱에 나온 남은 원금을 적어요. 원금을 갚으면 줄고, 자산 화면에는 빨간 마이너스로 보여요.' : liability() ? '카드값처럼 나갈 돈이 있으면 적어 주세요. 자산 화면에는 빨간 마이너스로 보여요.' : '지금 통장·지갑에 있는 돈을 적으면, 앞으로 내역에 따라 자동으로 바뀌어요.') + '</small></label>';
          if (f.group === 'loan') {
            var L = f.loan, minus = curType() === '마이너스통장';
            h += '<div class="row2"><label class="fld"><span>연 이자율</span><div class="amt-row"><input id="l-rate" class="inp" inputmode="decimal" value="' + (L.rate ? esc(String(L.rate)) : '') + '" placeholder="예: 4.5"><span class="unit">%</span></div></label>' +
              '<label class="fld"><span>이자 내는 날</span><select id="l-day" class="inp">' + payDayOptions(L.day, '모름') + '</select></label></div>';
            h += '<label class="fld"><span>갚는 방식</span><select id="l-repay" class="inp">' + Object.keys(REPAY_NAME).map(function (k) { return '<option value="' + k + '"' + (L.repay === k ? ' selected' : '') + '>' + REPAY_NAME[k] + '</option>'; }).join('') + '</select></label>';
            h += '<label class="fld"><span>이자 빠지는 통장</span><select id="l-pay" class="inp">' + loanFromOptions(acc, L.payAcc, minus) + '</select>' +
              '<small class="hint">이자 내는 날 이 통장 잔액이 모자라면 미리 알려 드려요.</small></label>';
            h += '<div class="row2"><label class="fld"><span>만기일 (선택)</span><input id="l-mat" class="inp" type="date" value="' + esc(L.maturity || '') + '"></label>' +
              '<label class="fld"><span>매달 내는 금액 (선택)</span><div class="amt-row"><input id="l-monthly" class="inp" inputmode="numeric" value="' + (L.monthly ? won(L.monthly) : '') + '" placeholder="원리금 균등일 때"><span class="unit">원</span></div></label></div>' +
              '<small class="hint">이자만 내는 대출은 비워 두세요. 그래야 달마다 일수(28~31일)에 맞춰 이자를 계산해요.</small>';
            if (minus) h += '<label class="fld"><span>한도</span><div class="amt-row"><input id="l-limit" class="inp" inputmode="numeric" value="' + (L.limit ? won(L.limit) : '') + '" placeholder="예: 30,000,000"><span class="unit">원</span></div></label>';
            h += '<label class="chk"><input type="checkbox" id="l-remind"' + (L.remind !== false ? ' checked' : '') + '> 이자 내는 날이 되면 ‘자동 인식된 내역’에 올려 주기</label>';
            h += '<div id="l-prev" class="loan-prev">' + loanPreviewHtml() + '</div>';
          }
          if (f.group === 'invest') {
            var fxCodes = CUR_PRESETS.map(function (c) { return c.code; });
            h += '<div class="fld"><span>외화 예수금 (증권 계좌에 있는 달러 등)</span>' + f.fxList.map(function (x, i) {
              return '<div class="amt-row fx-row"><select class="inp fx-cur">' + fxCodes.map(function (c) { return '<option value="' + c + '"' + (c === x.cur ? ' selected' : '') + '>' + c + ' ' + esc(curInfo(c).name) + '</option>'; }).join('') + '</select>' +
                '<input class="inp fx-amt" inputmode="decimal" value="' + (x.amt ? numStr(x.amt, curInfo(x.cur).dec) : '') + '" placeholder="0"></div>';
            }).join('') +
              '<button class="link" data-act="fxAdd">＋ 다른 통화 추가</button>' +
              '<small class="hint">증권 앱의 예수금(주문 가능 금액)에 나온 외화를 적어요. 원화로 바꿔 자산 합계에 더해요. 원화 예수금은 위 칸이에요.</small></div>';
          }
          if (f.group === 'card') h += '<label class="fld"><span>한 달 실적 목표 (선택)</span><div class="amt-row"><input id="a-perf" class="inp" inputmode="numeric" value="' + (f.perfTarget ? won(f.perfTarget) : '') + '" placeholder="예: 300,000"><span class="unit">원</span></div>' +
            '<small class="hint">카드 혜택을 받기 위한 전월 실적 기준이에요. 자산 화면에서 이번 달 사용액과 비교해 보여줘요.</small></label>';
          h += '<label class="fld"><span>자동 인식 단어 (선택)</span><input id="a-keys" class="inp" value="' + esc(f.keys.join(', ')) + '" placeholder="예: 토스, 생활비">' +
            '<small class="hint">문자·알림에 이 단어가 나오면 이 자산으로 골라요. 은행 이름과 번호는 위에 적으면 돼요.</small></label>';
          h += '<label class="fld"><span>메모</span><input id="a-memo" class="inp" value="' + esc(f.memo || '') + '"></label>';
          if (!isNew) h += '<label class="chk"><input type="checkbox" id="a-hidden"' + (f.hidden ? ' checked' : '') + '> 숨기기 (목록과 합계에서 빼요)</label>';
          h += '<div class="form-btns">' + (isNew ? '' : '<button class="btn danger-ghost" data-act="del">삭제</button>') + '<button class="btn primary grow" data-act="save">저장</button></div>';
          api.body.innerHTML = h;
          bindNumInput($('#a-bal', api.body), fcur ? 2 : 0, true);
          bindNumInput($('#a-perf', api.body), 0);
          bindNumInput($('#l-monthly', api.body), 0);
          bindNumInput($('#l-limit', api.body), 0);
          $$('.fx-amt', api.body).forEach(function (el) { bindNumInput(el, 2); });
          // 대출: 칸을 바꿀 때마다 매달 낼 돈 다시 계산
          var prev = $('#l-prev', api.body);
          if (prev) ['#a-bal', '#l-rate', '#l-monthly', '#l-repay', '#l-mat', '#l-day'].forEach(function (sel) {
            var el = $(sel, api.body);
            if (el) el.addEventListener(el.tagName === 'SELECT' || el.type === 'date' ? 'change' : 'input', function () { collect(); prev.innerHTML = loanPreviewHtml(); });
          });
          var tIn = $('#a-type', api.body);
          if (tIn) tIn.onchange = function () { collect(); draw(); };
          var pIn = $('#a-parent', api.body);
          if (pIn) pIn.onchange = function () {
            collect();
            var pa = accById(f.parentId);
            if (pa) { f.inst = pa.inst || ''; if (!f.atype && !AL.POCKET_TYPES.some(function (x) { return x[0] === AL.guessAccType(f.name, f.group); })) f.atype = ''; }
            draw();
          };
          $('#a-group', api.body).onchange = function () {
            collect();
            var k = instKindOfName(f.inst);
            if (!f.inst || (k && k !== instKindFor(f.group))) f.inst = guessInst(f.name + ' ' + f.keys.join(' '), f.group);
            draw();
          };
          if ($('#a-cur', api.body)) $('#a-cur', api.body).onchange = function () { collect(); draw(); };
          ['#a-payday', '#a-inst'].forEach(function (sel) { var el = $(sel, api.body); if (el) el.onchange = function () { collect(); draw(); }; });
          var cutEl = $('#a-cut', api.body);
          if (cutEl) cutEl.onchange = function () { collect(); var c = $('#a-cyc', api.body); if (c) c.innerHTML = cycleHint(f); };
        }
        delegate(api.body, {
          preset: function (t) {
            collect();
            var p = PRESETS[+t.getAttribute('data-i')];
            var wasPreset = PRESETS.some(function (q) { return q.name === f.name; });
            if (!f.name || wasPreset) f.name = p.name;
            f.group = p.group; f.keys = p.keys.slice(); f.inst = p.name;
            draw();
          },
          ckind: function (t) { collect(); f.cardKind = t.getAttribute('data-v'); draw(); },
          atype: function (t) {
            collect();
            var v = t.getAttribute('data-v'), g = t.getAttribute('data-g');
            f.atype = v;
            if (g && g !== f.group) f.group = g;
            draw();
          },
          fxAdd: function () { collect(); var used = f.fxList.map(function (x) { return x.cur; }); var next = ['USD', 'JPY', 'EUR', 'CNY', 'HKD'].filter(function (c) { return used.indexOf(c) < 0; })[0] || 'USD'; f.fxList.push({ cur: next, amt: 0 }); draw(); },
          del: function () {
            deleteAccount(acc).then(function (ok) { if (ok) { api.close(); closeTopSheet(); render(); } });
          },
          save: function () {
            collect();
            if (!f.name) { toast('이름을 넣어 주세요'); return; }
            var target = liability() ? -Math.abs(curInput) : curInput;
            if (f.currency !== 'KRW') ensureCurrency(f.currency);
            var card = f.group === 'card';
            var extra = {
              inst: f.group === 'cash' ? '' : (f.inst || ''), num: f.group === 'cash' ? '' : (f.num || ''),
              cardKind: card ? (f.cardKind || 'credit') : undefined, payAccountId: card ? (f.payAccountId || '') : undefined,
              payDay: card && f.cardKind !== 'check' ? (f.payDay || 0) : 0, cutDay: card && f.cardKind !== 'check' && f.payDay > 0 ? f.cutDay : ''
            };
            // 외화 예수금 (증권 계좌만)
            var fxObj = {}, needRate = false;
            if (f.group === 'invest') (f.fxList || []).forEach(function (x) {
              if (!x.cur || !num(x.amt)) return;
              fxObj[x.cur] = (fxObj[x.cur] || 0) + Math.round(num(x.amt) * 100) / 100;
              ensureCurrency(x.cur);
              if (!curRate(x.cur)) needRate = true;
            });
            extra.fx = Object.keys(fxObj).length ? fxObj : undefined;
            extra.atype = f.atype || undefined;
            // 통장 안 주머니: 은행은 그 통장 것, 번호는 없어요
            var pAcc = f.parentId && accById(f.parentId) && (!acc || f.parentId !== acc.id) && (f.group === 'bank' || f.group === 'saving') ? accById(f.parentId) : null;
            extra.parentId = pAcc ? pAcc.id : undefined;
            if (pAcc) { extra.inst = pAcc.inst || ''; extra.num = ''; }
            // 새 계좌인데 은행을 안 골랐으면 이름으로 짐작 (예: KB 전세대출 → KB국민은행)
            if (isNew && !extra.inst && (f.group === 'bank' || f.group === 'saving' || f.group === 'loan')) extra.inst = guessInst(f.name + ' ' + f.keys.join(' '), f.group) || looseInst(f.name);
            if (f.group === 'loan') {
              var old = (acc && acc.loan) || {}, L = f.loan;
              extra.loan = { rate: L.rate || 0, repay: L.repay || 'interest', day: L.day || 0, payAcc: L.payAcc || '', monthly: L.monthly || 0, maturity: L.maturity || '', limit: L.limit || 0,
                remind: L.remind !== false, paid: old.paid || '', since: old.since || today() };
            }
            if (needRate) setTimeout(function () { fetchRates(true).then(function () { render(); }); }, 300);
            if (isNew) {
              DB.accounts.push(Object.assign({ id: uid(), name: f.name, group: f.group, initial: target, keys: f.keys, perfTarget: f.perfTarget || 0, hidden: false, order: DB.accounts.length, memo: f.memo, currency: f.currency || 'KRW', src: 'manual', created: today() }, extra));
            } else {
              var a = accById(acc.id);
              a.currency = f.currency || 'KRW';
              var curBal = computeBalances()[a.id] || 0;
              a.initial = (Number(a.initial) || 0) + (target - curBal);
              a.name = f.name; a.group = f.group; a.keys = f.keys; a.perfTarget = f.group === 'card' ? (f.perfTarget || 0) : 0; a.memo = f.memo; a.hidden = !!f.hidden;
              Object.assign(a, extra);
              if (!card) { delete a.cardKind; delete a.payAccountId; delete a.bill; }
              if (!extra.fx) delete a.fx;
              if (!extra.atype) delete a.atype;
              if (!extra.parentId) delete a.parentId;
              if (!extra.loan) delete a.loan;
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

  // ================= 자산 지우기 · 순서 바꾸기 =================
  /** 지울 때 같이 정리할 것 */
  function deletePlan(acc) {
    var id = acc.id, solo = [], cross = [];
    DB.transactions.forEach(function (t) {
      var mine = t.accountId === id, toMine = t.toAccountId === id;
      if (!mine && !toMine) return;
      var other = mine ? t.toAccountId : t.accountId;
      if (t.type === 'transfer' && other && other !== id && accById(other)) cross.push(t); else solo.push(t);
    });
    return { solo: solo, cross: cross, pockets: pocketsOf(acc, true), stocks: DB.stocks.filter(function (x) { return x.accountId === id; }) };
  }
  /** 정리하고 지워요 (묻지 않아요) */
  function removeAccount(acc) {
    var id = acc.id, P = deletePlan(acc);
    DB.transactions = DB.transactions.filter(function (t) { return P.solo.indexOf(t) < 0; });
    DB.transactions.forEach(function (t) { if (t.cardId === id) delete t.cardId; });
    DB.accounts = DB.accounts.filter(function (a) { return a.id !== id; });
    DB.accounts.forEach(function (x) {
      if (x.parentId === id) delete x.parentId;
      if (x.payAccountId === id) x.payAccountId = '';
      if (x.loan && x.loan.payAcc === id) x.loan.payAcc = '';
    });
    DB.fixed.forEach(function (f) { if (f.accountId === id) f.accountId = ''; if (f.toAccountId === id) f.toAccountId = ''; });
    DB.stocks.forEach(function (x) { if (x.accountId === id) x.accountId = ''; });
    Object.keys(DB.rules.accounts).forEach(function (k) { if (DB.rules.accounts[k] === id) delete DB.rules.accounts[k]; });
    Object.keys(DB.rules.merchants).forEach(function (k) { var r = DB.rules.merchants[k]; if (r && r.otherId === id) r.otherId = ''; });
    var LA = DB.settings.lastAcc || {}; Object.keys(LA).forEach(function (k) { if (LA[k] === id) delete LA[k]; });
  }
  /** 물어보고 지워요. Promise<지웠는지> */
  function deleteAccount(acc) {
    var P = deletePlan(acc), msg = '‘' + acc.name + '’ 자산을 지울까요?';
    if (P.solo.length) msg += '\n· 이 자산의 내역 ' + P.solo.length + '건도 같이 지워요.';
    if (P.cross.length) msg += '\n· 다른 통장과 오간 이체 ' + P.cross.length + '건은 그 통장 잔액이 그대로이도록 남겨 둬요.';
    if (P.pockets.length) msg += '\n· 안에 있던 주머니 ' + P.pockets.length + '개는 따로 있는 계좌로 남아요.';
    if (P.stocks.length) msg += '\n· 이 계좌의 보유 주식 ' + P.stocks.length + '종목은 ‘계좌 미지정’으로 옮겨요.';
    msg += '\n되돌릴 수 없어요. (숨기기만 하려면 자산 수정 → 숨기기)';
    return confirmBox(msg, '지우기', true).then(function (ok) {
      if (!ok) return false;
      removeAccount(acc);
      save(); refreshSuggestions(); toast('‘' + acc.name + '’을(를) 지웠어요');
      return true;
    });
  }
  /** 같은 묶음·같은 구역·같은 통장 안에서 순서를 바꿀 수 있는 것들 */
  function siblingsOf(a, bk) {
    var pa = hostOf(a), c = catOf(a), isCard = a.group === 'card';
    return bk.items.filter(function (x) { return hostOf(x) === pa && catOf(x) === c && (!pa || (x.group === 'card') === isCard); });
  }
  function openOrderSheet() {
    openSheet({
      title: '순서 바꾸기 · 삭제', full: true,
      render: function (api) {
        function buckets() { return instBuckets(sortedAccounts(true)); }
        function draw() {
          var bks = buckets(), h = '<p class="hint">▲▼로 순서를 바꾸면 자산 화면과 계좌 고르는 목록에 그대로 보여요. 은행 순서도 바꿀 수 있어요. 🗑로 지워요.</p>';
          bks.forEach(function (bk, bi) {
            h += '<div class="card ord-card"><div class="ord-head"><b>' + esc(bucketIcon(bk) + ' ' + bucketName(bk)) + '</b><span class="ord-btns">' +
              '<button class="mini" data-act="bkMove" data-i="' + bi + '" data-d="-1"' + (bi ? '' : ' disabled') + ' aria-label="은행 위로">▲</button>' +
              '<button class="mini" data-act="bkMove" data-i="' + bi + '" data-d="1"' + (bi < bks.length - 1 ? '' : ' disabled') + ' aria-label="은행 아래로">▼</button></span></div>';
            var lastCat = '';
            bk.items.forEach(function (a) {
              var sib = siblingsOf(a, bk), k = sib.indexOf(a), pa = hostOf(a), c = catOf(a);
              if (c !== lastCat && bk.items.some(function (x) { return catOf(x) !== c; })) h += '<div class="inst-h">' + CAT_NAME[c] + '</div>';
              lastCat = c;
              h += '<div class="ord-row' + (pa ? ' pocket' : '') + '"><span class="ord-name">' + (pa ? '└ ' : '') + (a.group === 'card' ? '💳 ' : '') + esc(a.name) + (a.hidden ? ' <small>(숨김)</small>' : '') +
                '<small>' + esc(accType(a) || groupOf(a.group).name) + '</small></span><span class="ord-btns">' +
                '<button class="mini" data-act="move" data-id="' + a.id + '" data-d="-1"' + (k > 0 ? '' : ' disabled') + ' aria-label="위로">▲</button>' +
                '<button class="mini" data-act="move" data-id="' + a.id + '" data-d="1"' + (k < sib.length - 1 ? '' : ' disabled') + ' aria-label="아래로">▼</button>' +
                '<button class="mini danger" data-act="del" data-id="' + a.id + '" aria-label="지우기">🗑</button></span></div>';
            });
            h += '</div>';
          });
          if (DB.settings.manualOrder || (DB.settings.instOrder || []).length) h += '<button class="link center" data-act="reset">처음처럼 종류 순서로 자동 정리하기</button>';
          api.body.innerHTML = h;
        }
        delegate(api.body, {
          move: function (t) {
            var a = accById(t.getAttribute('data-id')), d = +t.getAttribute('data-d');
            var bks = buckets(), flat = [];
            bks.forEach(function (b) { flat = flat.concat(b.items); });
            var bk = bks.filter(function (b) { return b.items.indexOf(a) >= 0; })[0];
            if (!a || !bk) return;
            var sib = siblingsOf(a, bk), other = sib[sib.indexOf(a) + d];
            if (!other) return;
            var i1 = flat.indexOf(a), i2 = flat.indexOf(other);
            flat[i1] = other; flat[i2] = a;
            flat.forEach(function (x, i) { x.order = i; });
            DB.settings.manualOrder = true;
            DB.settings.instOrder = bks.map(function (b) { return b.key; });
            save(); draw(); render();
          },
          bkMove: function (t) {
            var keys = buckets().map(function (b) { return b.key; }), i = +t.getAttribute('data-i'), j = i + (+t.getAttribute('data-d'));
            if (j < 0 || j >= keys.length) return;
            var x = keys[i]; keys[i] = keys[j]; keys[j] = x;
            DB.settings.instOrder = keys;
            save(); draw(); render();
          },
          del: function (t) {
            var a = accById(t.getAttribute('data-id'));
            if (a) deleteAccount(a).then(function (ok) { if (ok) { draw(); render(); } });
          },
          reset: function () { DB.settings.manualOrder = false; DB.settings.instOrder = []; save(); draw(); render(); toast('종류 순서로 다시 정리했어요'); }
        });
        api.opts.onClose = function () { render(); };
        draw();
      }
    });
  }

  // ================= 은행 한 번에 정리 (통장·주머니·적금) =================
  function defaultPocketType(inst) { return /토스/.test(inst || '') ? '나눠모으기' : /카카오/.test(inst || '') ? '세이프박스' : '목표 모으기'; }
  function pocketQuick(inst) {
    if (/카카오/.test(inst || '')) return [['세이프박스', '세이프박스'], ['저금통', '저금통'], ['비상금', '비상금']];
    var t = defaultPocketType(inst);
    return [['저금', t], ['비상금', t], ['여행', t], ['생활비', t]];
  }
  /** 금액을 이 값으로 맞춰요 (내역은 그대로, 처음 잔액만 바꿔요) */
  function setBalance(a, target) {
    var cur = computeBalances()[a.id] || 0;
    target = groupOf(a.group).liability ? -Math.abs(target) : target;
    a.initial = (Number(a.initial) || 0) + (target - cur);
  }
  function newAccount(o) {
    return Object.assign({ id: uid(), name: '', group: 'bank', initial: 0, keys: [], perfTarget: 0, hidden: false, order: DB.accounts.length, memo: '', currency: 'KRW', inst: '', num: '', src: 'manual', created: today() }, o);
  }
  function openInstSheet(inst) {
    var bal = computeBalances();
    var mine = DB.accounts.filter(function (a) { return a.inst === inst && !a.hidden && (a.currency || 'KRW') === 'KRW'; });
    var st = { accts: [], saves: [], dels: [] };
    mine.filter(function (a) { return a.group === 'bank' && !a.parentId; }).forEach(function (a) {
      st.accts.push({ id: a.id, name: a.name, bal: bal[a.id] || 0, pockets: pocketsOf(a, false).map(function (x) { return { id: x.id, name: x.name, type: accType(x) || defaultPocketType(inst), bal: bal[x.id] || 0 }; }) });
    });
    mine.filter(function (a) { return a.group === 'saving' && !parentOf(a); }).forEach(function (a) { st.saves.push({ id: a.id, name: a.name, type: accType(a) || '적금', bal: bal[a.id] || 0 }); });
    if (!st.accts.length) st.accts.push({ id: '', name: inst + ' 통장', bal: 0, pockets: [] });
    var others = DB.accounts.filter(function (a) { return a.inst === inst && !a.hidden && (a.group === 'loan' || a.group === 'invest' || a.group === 'card' || (a.currency || 'KRW') !== 'KRW'); });
    var PT = AL.POCKET_TYPES.map(function (x) { return x[0]; }), ST = AL.ACC_TYPES.saving;
    var typeSel = function (path, list, v) {
      var l = list.indexOf(v) < 0 && v ? [v].concat(list) : list;
      return '<select class="inp" data-p="' + path + '">' + l.map(function (n) { return '<option' + (n === v ? ' selected' : '') + '>' + esc(n) + '</option>'; }).join('') + '</select>';
    };
    var amt = function (path, v) { return '<input class="inp org-amt" data-p="' + path + '" inputmode="numeric" value="' + (v ? won(v) : '') + '" placeholder="0">'; };
    openSheet({
      title: inst + ' 한 번에 정리', full: true,
      render: function (api) {
        function collect() {
          $$('[data-p]', api.body).forEach(function (el) {
            var p = el.getAttribute('data-p').split('.'), o = p[0] === 'a' ? st.accts[+p[1]] : st.saves[+p[1]];
            if (p[0] === 'a' && p.length === 4) o = o && o.pockets[+p[2]];
            if (!o) return;
            var k = p[p.length - 1];
            o[k] = k === 'bal' ? num(el.value) : el.value;
          });
        }
        function draw() {
          var h = '<p class="hint">이름과 <b>지금 금액</b>만 맞게 적으면 돼요. 금액을 바꾸면 그 금액으로 잔액을 맞춰요(지난 내역은 그대로).</p>';
          h += '<h3 class="org-h">🏦 통장 · 안에 있는 주머니</h3>';
          st.accts.forEach(function (a, i) {
            var sum = a.bal; a.pockets.forEach(function (p) { sum += p.bal || 0; });
            h += '<div class="card org-card"><div class="org-row"><input class="inp" data-p="a.' + i + '.name" value="' + esc(a.name) + '" placeholder="통장 이름">' + amt('a.' + i + '.bal', a.bal) + '</div>';
            a.pockets.forEach(function (p, j) {
              h += '<div class="org-pk"><div class="org-row"><span class="pk-mark">└</span><input class="inp" data-p="a.' + i + '.' + j + '.name" value="' + esc(p.name) + '" placeholder="이름 (예: 비상금)">' +
                amt('a.' + i + '.' + j + '.bal', p.bal) +
                '<button class="icon-btn small" data-act="rmPk" data-i="' + i + '" data-j="' + j + '" aria-label="주머니 빼기">✕</button></div>' +
                '<div class="org-type">' + typeSel('a.' + i + '.' + j + '.type', PT, p.type) + '</div></div>';
            });
            h += '<div class="org-add"><span class="muted">＋ 주머니</span>' + pocketQuick(inst).map(function (q) {
              return '<button class="chip small" data-act="addPk" data-i="' + i + '" data-n="' + esc(q[0]) + '" data-t="' + esc(q[1]) + '">' + esc(q[0]) + '</button>';
            }).join('') + '<button class="chip small" data-act="addPk" data-i="' + i + '" data-n="" data-t="' + esc(defaultPocketType(inst)) + '">직접 이름</button></div>';
            if (a.pockets.length) h += '<div class="org-sum"><span>주머니까지 합친 전체</span><b>' + won(sum) + '원</b></div>';
            if (a.id) h += '<button class="link small-link" data-act="rmAcct" data-i="' + i + '">이 통장 지우기</button>';
            h += '</div>';
          });
          h += '<button class="btn wide" data-act="addAcct">＋ 통장 하나 더</button>';
          h += '<h3 class="org-h">💰 적금 · 예금 · 청약</h3>';
          if (!st.saves.length) h += '<p class="muted small">아직 없어요.</p>';
          st.saves.forEach(function (x, i) {
            h += '<div class="org-pk sv"><div class="org-row"><input class="inp" data-p="s.' + i + '.name" value="' + esc(x.name) + '" placeholder="이름 (예: 자유적금)">' + amt('s.' + i + '.bal', x.bal) +
              '<button class="icon-btn small" data-act="rmSave" data-i="' + i + '" aria-label="빼기">✕</button></div>' +
              '<div class="org-type">' + typeSel('s.' + i + '.type', ST, x.type) + '</div></div>';
          });
          h += '<div class="org-add"><span class="muted">＋</span>' + ['자유적금', '정기적금', '정기예금', '주택청약'].map(function (n) { return '<button class="chip small" data-act="addSave" data-t="' + n + '">' + n + '</button>'; }).join('') + '</div>';
          if (others.length) h += '<p class="hint">대출·증권·카드·외화 계좌(' + esc(others.map(function (a) { return a.name; }).join(', ')) + ')는 각각 눌러서 고쳐요.</p>';
          h += '<div class="form-btns"><button class="btn primary grow" data-act="save">저장</button></div>';
          api.body.innerHTML = h;
          $$('.org-amt', api.body).forEach(function (el) { bindNumInput(el, 0, true); });
        }
        delegate(api.body, {
          addPk: function (t) { collect(); var a = st.accts[+t.getAttribute('data-i')]; a.pockets.push({ id: '', name: t.getAttribute('data-n'), type: t.getAttribute('data-t'), bal: 0 }); draw(); },
          rmPk: function (t) { collect(); var a = st.accts[+t.getAttribute('data-i')], p = a.pockets.splice(+t.getAttribute('data-j'), 1)[0]; if (p && p.id) st.dels.push(p.id); draw(); },
          addAcct: function () { collect(); st.accts.push({ id: '', name: '', bal: 0, pockets: [] }); draw(); },
          rmAcct: function (t) {
            collect();
            var a = st.accts.splice(+t.getAttribute('data-i'), 1)[0];
            if (a && a.id) st.dels.push(a.id);
            if (a) a.pockets.forEach(function (p) { if (p.id) st.dels.push(p.id); });
            draw();
          },
          addSave: function (t) { collect(); var n = t.getAttribute('data-t'); st.saves.push({ id: '', name: inst.replace(/은행$/, '') + ' ' + n, type: n, bal: 0 }); draw(); },
          rmSave: function (t) { collect(); var x = st.saves.splice(+t.getAttribute('data-i'), 1)[0]; if (x && x.id) st.dels.push(x.id); draw(); },
          save: function () {
            collect();
            var bad = st.accts.concat(st.saves).some(function (x) { return !String(x.name || '').trim() && (x.id || x.bal); }) ||
              st.accts.some(function (a) { return a.pockets.some(function (p) { return !String(p.name || '').trim(); }); });
            if (bad) { toast('이름이 빈 칸이 있어요'); return; }
            var dels = st.dels.map(accById).filter(Boolean);
            var go = function () {
              dels.forEach(removeAccount);
              var groupFor = function (t, dflt) { return AL.groupOfType(t, dflt) || dflt; };
              st.accts.forEach(function (x) {
                if (!String(x.name || '').trim()) return;
                var a = x.id && accById(x.id);
                if (!a) { a = newAccount({ name: x.name.trim(), group: 'bank', inst: inst, initial: x.bal || 0 }); DB.accounts.push(a); }
                else { a.name = x.name.trim(); setBalance(a, x.bal || 0); }
                x.pockets.forEach(function (p) {
                  var g = groupFor(p.type, 'saving'), pa = p.id && accById(p.id);
                  if (!pa) DB.accounts.push(newAccount({ name: p.name.trim(), group: g, inst: inst, parentId: a.id, atype: p.type, initial: p.bal || 0 }));
                  else { pa.name = p.name.trim(); pa.group = g; pa.atype = p.type; pa.parentId = a.id; pa.inst = inst; setBalance(pa, p.bal || 0); }
                });
              });
              st.saves.forEach(function (x) {
                if (!String(x.name || '').trim()) return;
                var g = groupFor(x.type, 'saving'), a = x.id && accById(x.id);
                if (!a) DB.accounts.push(newAccount({ name: x.name.trim(), group: g, inst: inst, atype: x.type, initial: x.bal || 0 }));
                else { a.name = x.name.trim(); a.group = g; a.atype = x.type; setBalance(a, x.bal || 0); }
              });
              save(); api.close(); render(); refreshSuggestions(); toast(inst + ' 정리를 저장했어요');
            };
            if (!dels.length) { go(); return; }
            var n = 0; dels.forEach(function (a) { n += deletePlan(a).solo.length; });
            confirmBox(dels.map(function (a) { return '‘' + a.name + '’'; }).join(', ') + '을(를) 지워요.' + (n ? '\n그 안의 내역 ' + n + '건도 같이 지워요.' : '') + '\n되돌릴 수 없어요.', '지우고 저장', true).then(function (ok) { if (ok) go(); });
          }
        });
        draw();
      }
    });
  }

  // ================= 대출 이자·상환 =================
  /** 이자가 빠지는 통장 고르기 (마이너스통장은 대출 계좌에 붙어요) */
  function loanFromOptions(acc, sel, minus) {
    return '<option value=""' + (!sel ? ' selected' : '') + '>' + (minus ? '대출 계좌에 붙어요 (마이너스통장)' : '통장을 골라 주세요') + '</option>' +
      accOptionsWhere(sel, '', function (x) { return !groupOf(x.group).liability && (!acc || x.id !== acc.id); });
  }
  /** 이자는 주거(전세·주택담보) 또는 기타 분류로 */
  function loanCatId(a) {
    var want = AL.HOUSING_LOANS.indexOf(accType(a)) >= 0 ? '주거' : '기타', tops = topCats('expense');
    var c = tops.filter(function (x) { return x.name === want; })[0] || tops.filter(function (x) { return x.name === '기타'; })[0];
    return c ? c.id : '';
  }
  /** 이자 = 지출, 원금 = 통장 → 대출 이체 (대출 잔액이 줄어요). 만든 내역 수를 돌려줘요 */
  function recordLoanPayment(a, o) {
    var from = o.from && accById(o.from) && o.from !== a.id ? o.from : a.id, made = [];
    var base = { date: o.date || today(), time: o.time || '', source: o.source || 'manual', created: Date.now(), loanId: a.id };
    if (o.interest > 0) made.push(Object.assign({ id: uid(), type: 'expense', amount: Math.round(o.interest), accountId: from, toAccountId: '', categoryId: o.categoryId || loanCatId(a), memo: a.name + ' 이자' }, base));
    if (o.principal > 0 && from !== a.id) made.push(Object.assign({ id: uid(), type: 'transfer', amount: Math.round(o.principal), accountId: from, toAccountId: a.id, categoryId: '', memo: a.name + ' 원금 상환' }, base));
    if (!made.length) return 0;
    if (o.srcHash) made.forEach(function (t) { t.srcHash = o.srcHash; });
    var last = made[made.length - 1];
    if (o.bal != null && from !== a.id) { last.bal = o.bal; last.balAcc = from; }
    made.forEach(function (t) { DB.transactions.push(t); });
    if (last.bal != null) applySmsBalance(last, o.quiet);
    var ym = ymOf(base.date);
    a.loan = Object.assign({}, a.loan || {});
    if (!a.loan.paid || a.loan.paid < ym) a.loan.paid = ym;
    localPending = localPending.filter(function (x) { return !(x.source === 'loan' && x.loanId === a.id && x.ym <= ym); });
    return made.length;
  }
  function loanYearInterest(a, y) {
    var n = 0;
    DB.transactions.forEach(function (t) { if (t.loanId === a.id && t.type === 'expense' && String(t.date).slice(0, 4) === String(y)) n += t.amount; });
    return n;
  }
  /** 대출 상세 화면 */
  function loanDetailHtml(a, bal) {
    var L = loanOf(a), pl = loanPlanOf(a, bal), d = parseYmd(today()), y = d.getFullYear(), m = d.getMonth() + 1, ym = y + '-' + pad(m);
    var payA = accById(L.payAcc), rows = [];
    rows.push(['연 이자율', L.rate ? rateText(L.rate) : '<span class="muted">모름 (자산 수정에서 넣어 주세요)</span>']);
    rows.push(['갚는 방식', esc(REPAY_NAME[L.repay] || REPAY_NAME.interest)]);
    if (L.day) {
      var due = AL.loanDue(L, y, m), paid = L.paid && L.paid >= ym;
      if (paid || due < today()) { var nx = nextYM(y, m, 1); due = paid ? AL.loanDue(L, nx.y, nx.m) : due; }
      rows.push([paid ? '다음 낼 돈' : (due < today() ? '이번 달 낼 돈 (지났어요)' : '이번 달 낼 돈'), (pl.total ? (pl.exact ? '' : '약 ') + won(pl.total) + '원' : '-') + ' <small class="muted">' + md(pl.due || due) + (pl.days ? ' · ' + pl.days + '일치' : '') + '</small>' + (paid ? ' <small class="ok">이번 달 냄 ✓</small>' : '')]);
      if (pl.principal > 0) rows.push(['└ 이자 · 원금', '이자 ' + (pl.exact ? '약 ' : '') + won(pl.interest) + ' + 원금 ' + won(pl.principal)]);
      var nx3 = pl.days && !(pl.exact && L.repay === 'interest') ? loanNext(a, bal, 4).slice(1) : [];
      if (nx3.length) rows.push(['그다음', '<small>' + nx3.map(function (x) { return md(x.due) + ' ' + won(x.total) + ' <span class="muted">(' + x.days + '일)</span>'; }).join('<br>') + '</small>']);
    } else rows.push(['이자 내는 날', '<span class="muted">모름</span>']);
    rows.push(['이자 빠지는 곳', payA ? esc(accDisp(payA)) : accType(a) === '마이너스통장' ? '대출 계좌에 붙어요' : '<span class="muted">통장을 정해 주세요</span>']);
    if (L.maturity) rows.push(['만기', md(L.maturity) + ' <small class="muted">' + L.maturity.slice(0, 4) + '년 · ' + AL.monthsLeft(L.maturity, today()) + '개월 남음</small>']);
    if (L.limit > 0) rows.push(['한도', won(L.limit) + '원 <small class="muted">' + won(Math.max(0, L.limit - pl.debt)) + '원 더 쓸 수 있어요</small>']);
    rows.push([y + '년 낸 이자', won(loanYearInterest(a, y)) + '원']);
    var h = '<div class="card loan-card">' + rows.map(function (r) { return '<div class="kv"><span>' + r[0] + '</span><b>' + r[1] + '</b></div>'; }).join('');
    if (pl.needMat) h += '<small class="hint">만기일이나 매달 내는 금액을 넣으면 원금 갚는 돈도 계산해요.</small>';
    if (L.rate && !pl.exact) h += '<small class="hint">이자는 ' + (pl.days ? '원금 × 연 이자율 × 지난 이자일부터 일수 ÷ 365로 계산해서 달마다 달라요. 금리가 바뀌거나 중간에 갚으면 은행 금액과 조금 달라질 수 있어요.' : '이자일을 넣으면 실제 일수로 계산해요.') + '</small>';
    h += '<div class="btn-row"><button class="btn primary" data-act="loanPay">💸 이자·상환 기록</button><button class="btn" data-act="loanMore">＋ 원금 더 갚기</button></div></div>';
    return h;
  }
  /** 이번 달 이자·원금을 기록하는 작은 화면 */
  function openLoanPayForm(a, after) {
    var L = loanOf(a), pl = loanPlanOf(a), t = today(), d = parseYmd(t);
    var due = L.day ? AL.loanDue(L, d.getFullYear(), d.getMonth() + 1) : t;
    var minus = accType(a) === '마이너스통장';
    var f = { date: due <= t ? due : t, interest: pl.interest, principal: pl.principal, from: accById(L.payAcc) ? L.payAcc : '' };
    openSheet({
      title: a.name + ' 이자·상환',
      render: function (api) {
        api.body.innerHTML = '<label class="fld"><span>날짜</span><input id="lp-date" type="date" class="inp" value="' + f.date + '"></label>' +
          '<div class="row2"><label class="fld"><span>이자</span><div class="amt-row"><input id="lp-int" class="inp" inputmode="numeric" value="' + (f.interest ? won(f.interest) : '') + '"><span class="unit">원</span></div></label>' +
          '<label class="fld"><span>원금 갚은 돈</span><div class="amt-row"><input id="lp-pri" class="inp" inputmode="numeric" value="' + (f.principal ? won(f.principal) : '') + '" placeholder="0"><span class="unit">원</span></div></label></div>' +
          '<label class="fld"><span>빠진 통장</span><select id="lp-from" class="inp">' + loanFromOptions(a, f.from, minus) + '</select></label>' +
          '<small class="hint">이자는 지출(' + esc((catById(loanCatId(a)) || {}).name || '미분류') + ')로, 원금은 이 대출을 갚은 이체로 남겨요. 원금만큼 대출 잔액이 줄어요. 은행 문자·앱에 나온 금액으로 고치면 정확해요.</small>' +
          '<div class="form-btns"><button class="btn primary grow" data-act="save">기록하기</button></div>';
        bindNumInput($('#lp-int', api.body), 0);
        bindNumInput($('#lp-pri', api.body), 0);
        delegate(api.body, {
          save: function () {
            var o = { date: $('#lp-date', api.body).value || t, interest: num($('#lp-int', api.body).value), principal: num($('#lp-pri', api.body).value), from: $('#lp-from', api.body).value };
            if (!(o.interest > 0) && !(o.principal > 0)) { toast('금액을 넣어 주세요'); return; }
            if (!o.from && (o.principal > 0 || !minus)) { toast((o.principal > 0 ? '원금' : '이자') + '이 빠진 통장을 골라 주세요'); return; }
            recordLoanPayment(a, o);
            save(); api.close(); render(); updateBadge();
            toast('기록했어요' + (o.principal > 0 ? ' · 대출 잔액이 ' + won(o.principal) + '원 줄었어요' : ''));
            if (after) after();
          }
        });
      }
    });
  }
  /** 이자 내는 날이 지났는데 아직 기록이 없으면 '자동 인식된 내역'에 올려요 */
  function loanSuggestions() {
    var t = today(), d = parseYmd(t), y = d.getFullYear(), m = d.getMonth() + 1, ym = y + '-' + pad(m), bal = computeBalances(), out = [];
    DB.accounts.forEach(function (a) {
      if (a.hidden || !isLoan(a) || !a.loan) return;
      var L = loanOf(a);
      if (L.remind === false || !(L.day > 0) || (L.paid && L.paid >= ym)) return;
      var due = AL.loanDue(L, y, m);
      if (t < due || (L.since && L.since > due)) return;
      var pl = loanPlanOf(a, bal[a.id] || 0);
      if (!(pl.total > 0)) return;
      var s = { type: 'loan', loanId: a.id, amount: pl.total, interest: pl.interest, principal: pl.principal, date: due, time: '', accountId: accById(L.payAcc) ? L.payAcc : '', memo: a.name + ' 이자' };
      var p = { type: 'expense', amount: pl.total, date: due, time: '', inst: '', tail: '', merchant: a.name + ' 이자', hash: 'loan-' + a.id + '-' + ym, cancel: false, fcur: '', famt: 0 };
      out.push({ id: 'loan-' + a.id + '-' + ym, local: true, source: 'loan', loanId: a.id, ym: ym, sender: '대출 이자', body: a.name + ' · 매달 ' + L.day + '일 · ' + (pl.exact ? '' : '약 ') + won(pl.total) + '원', ts: Date.now(), p: p, s: s, touched: true });
    });
    return out;
  }
  /** 문자: 대출 이자·원리금 출금이면 어느 대출인지 */
  var LOAN_WORD = /대출|원리금|이자\s*(납입|납부|출금|상환)|원금\s*상환|할부\s*상환/;
  function loanForSms(p, own, text) {
    var t = (p.merchant || '') + ' ' + (text || '');
    if (p.type === 'income' || p.cardPay || !LOAN_WORD.test(t) || /예금\s*이자|적금\s*이자|이자\s*입금|대출금?\s*입금|대출\s*실행/.test(t)) return null;
    var loans = DB.accounts.filter(function (a) { return !a.hidden && isLoan(a); });
    if (!loans.length) return null;
    var d = parseYmd(p.date || today()), best = null, bs = 0;
    loans.forEach(function (a) {
      var L = loanOf(a), sc = 0;
      if (own === a.id) sc += 6;
      if (own && L.payAcc === own) sc += 4;
      if (a.inst && a.inst === p.inst) sc += 2;
      if (normKey(t).indexOf(normKey(a.name)) >= 0) sc += 2;
      if (L.day && Math.abs(parseYmd(AL.loanDue(L, d.getFullYear(), d.getMonth() + 1)) - d) <= 5 * 864e5) sc += 1;
      if (sc > bs) { bs = sc; best = a; }
    });
    if (!best && loans.length === 1) return { a: loans[0], sure: false };
    return best ? { a: best, sure: bs >= 3 } : null;
  }
  /** 주머니 이동 문자 → 어느 주머니인지 */
  function pocketFor(p, own, text) {
    var k = normKey(p.pocket.name), t = normKey(text || ''), best = null, bs = 0, tie = false;
    DB.accounts.forEach(function (x) {
      var pa = parentOf(x);
      if (x.hidden || !pa) return;
      var sc = 0, nm = normKey(x.name);
      if (own && (pa.id === own || x.id === own)) sc += 4;
      if (p.inst && pa.inst === p.inst) sc += 2;
      if (normKey(accType(x)) === k || nm.indexOf(k) >= 0) sc += 3;
      if (nm.length >= 2 && nm !== k && t.indexOf(nm) >= 0) sc += 3;
      if (sc > bs) { bs = sc; best = x; tie = false; } else if (sc === bs && sc) tie = true;
    });
    return bs >= 5 ? { a: best, sure: !tie } : null;
  }
  function hasPocketFor(p) { return DB.accounts.some(function (x) { var pa = parentOf(x); return !x.hidden && pa && (!p.inst || !pa.inst || pa.inst === p.inst); }); }
  /** 대출 문자 → 이자·원금 나누기 */
  function loanSplit(a, amount) {
    var L = loanOf(a), pl = loanPlanOf(a), amt = Math.round(Number(amount) || 0);
    if (L.repay === 'interest' || !(pl.principal > 0)) return { interest: amt, principal: 0 };
    var it = Math.min(amt, pl.interest);
    return { interest: it, principal: amt - it };
  }

  // ================= 앞으로 빠져나갈 돈 · 잔액 부족 경고 =================
  var FORECAST_DAYS = 35;
  function mdK(s) { var p = String(s).split('-'); return (+p[1]) + '월 ' + (+p[2]) + '일'; }
  /** 신용카드 결제 (from~to 사이 결제일): [{date, amount, cy, open 아직 쓰는 중, exact 카드사 안내 금액, paid}] */
  function cardBills(a, from, to) {
    if (!a || a.group !== 'card' || a.cardKind === 'check' || !(a.payDay > 0)) return [];
    var t0 = today(), d0 = parseYmd(t0), out = [];
    AL.nextCycles(a, from, 3).forEach(function (cy) {
      if (cy.pay > to) return;
      var amt = AL.cycleAmount(a.id, cy, DB.transactions), open = cy.end >= t0, exact = false;
      // 아직 안 끝난 기간: 그 사이에 이 카드로 나갈 고정 지출(구독료 등)도 더해요
      if (open) DB.fixed.forEach(function (f) {
        if (!f.active || f.type !== 'expense' || f.accountId !== a.id || !f.day || !(f.amount > 0)) return;
        for (var k = 0; k <= 2; k++) {
          var n = nextYM(d0.getFullYear(), d0.getMonth() + 1, k), due = fixedDue(f, n.y, n.m);
          if (due >= t0 && due >= cy.start && due <= cy.end && f.last !== n.y + '-' + pad(n.m)) amt += f.amount;
        }
      });
      if (a.bill && a.bill.amount > 0 && a.bill.due && Math.abs(parseYmd(a.bill.due) - parseYmd(cy.pay)) <= 5 * 864e5) { amt = a.bill.amount; exact = true; open = false; }
      out.push({ date: cy.pay, amount: Math.round(amt), cy: cy, open: open, exact: exact, paid: AL.cyclePaid(a.id, cy, DB.transactions, t0) });
    });
    return out;
  }
  /** 오늘부터 days일 동안 통장에서 빠지고 들어올 돈 (고정 지출·저축·고정 수입·카드값) */
  /** 앞으로 빠져나갈 돈을 볼 기간: 월급날을 정했으면 다음 월급 전날까지 (월급이 들어오면 다시 채워지니까) */
  function forecastRange() {
    var t0 = today();
    if (!payDayOn()) return { end: ymd(addDays(parseYmd(t0), FORECAST_DAYS)), label: '앞으로 ' + FORECAST_DAYS + '일', short: '앞으로 ' + FORECAST_DAYS + '일' };
    var P = payPeriodContaining(t0), np = nextPayDate();
    return { end: P.end, label: '다음 월급(' + mdK(np) + ') 전까지', short: md(np) + ' 월급 전까지' };
  }
  function upcomingFlows(days) {
    var t0 = today(), d0 = parseYmd(t0), t1 = days ? ymd(addDays(d0, days)) : forecastRange().end, out = [];
    for (var k = 0; k <= 2; k++) {
      var n = nextYM(d0.getFullYear(), d0.getMonth() + 1, k), key = n.y + '-' + pad(n.m);
      DB.fixed.forEach(function (f) {
        if (!f.active || !f.day || !(f.amount > 0)) return;
        var due = fixedDue(f, n.y, n.m);
        if (due < t0 || due > t1 || f.last === key || (f.since && f.since > due)) return;
        var fa = accById(f.accountId);
        if (f.type === 'income') { if (fa) out.push({ date: due, acc: fa.id, amt: f.amount, label: f.name, kind: 'income' }); return; }
        if (fa && fa.group === 'card') return;   // 카드로 나가는 건 카드값에 들어가요
        out.push({ date: due, acc: fa ? fa.id : '', amt: -f.amount, label: f.name, kind: f.type === 'transfer' ? 'save' : 'fixed', fixedId: f.id });
        if (f.type === 'transfer' && accById(f.toAccountId)) out.push({ date: due, acc: f.toAccountId, amt: f.amount, label: f.name, kind: 'in' });
      });
    }
    // 대출 이자·원리금 (마이너스통장처럼 대출에 붙는 건 통장에서 빠지지 않아요)
    var lbal = computeBalances();
    DB.accounts.forEach(function (a) {
      if (a.hidden || !isLoan(a) || !a.loan) return;
      var L = loanOf(a), payA = accById(L.payAcc);
      if (!(L.day > 0) || !payA) return;
      for (var k = 0; k <= 2; k++) {
        var n = nextYM(d0.getFullYear(), d0.getMonth() + 1, k), key = n.y + '-' + pad(n.m), due = AL.loanDue(L, n.y, n.m);
        if (due < t0 || due > t1 || (L.paid && L.paid >= key) || (L.since && L.since > due)) continue;
        var pl = loanPlanOf(a, lbal[a.id] || 0, due);
        if (!(pl.total > 0)) continue;
        out.push({ date: due, acc: payA.id, amt: -pl.total, label: a.name + (pl.principal > 0 ? ' 원리금' : ' 이자'), kind: 'loan', loanId: a.id, approx: !pl.exact });
      }
    });
    DB.accounts.forEach(function (a) {
      if (a.hidden) return;
      cardBills(a, t0, t1).forEach(function (b) {
        if (b.paid || !(b.amount > 0)) return;
        out.push({ date: b.date, acc: accById(a.payAccountId) ? a.payAccountId : '', amt: -b.amount, label: a.name + ' 카드값', kind: 'card', cardId: a.id, open: b.open, exact: b.exact });
      });
    });
    // 같은 날은 들어오는 돈 먼저
    out.sort(function (x, y) { return x.date < y.date ? -1 : x.date > y.date ? 1 : y.amt - x.amt; });
    return out;
  }
  /** 통장마다 잔액이 어떻게 바뀌는지, 모자라는 날 */
  function balanceForecast() {
    var bal = computeBalances(), flows = upcomingFlows(), by = {}, list = [], missing = [];
    flows.forEach(function (f) {
      if (!f.acc) { if (f.amt < 0) missing.push(f); return; }
      (by[f.acc] = by[f.acc] || []).push(f);
    });
    Object.keys(by).forEach(function (id) {
      var a = accById(id);
      if (!a || groupOf(a.group).liability || (a.currency && a.currency !== 'KRW')) return;
      var run = bal[id] || 0, rows = [], short = null, low = run;
      by[id].forEach(function (f) {
        run += f.amt;
        rows.push(Object.assign({}, f, { after: run }));
        if (run < low) low = run;
        if (run < 0 && f.amt < 0 && !short) short = { date: f.date, label: f.label, amt: -f.amt };
      });
      list.push({ acc: a, start: bal[id] || 0, rows: rows, short: short, need: low < 0 ? Math.ceil(-low) : 0 });
    });
    list.sort(function (x, y) { return (y.short ? 1 : 0) - (x.short ? 1 : 0) || (x.rows[0].date < y.rows[0].date ? -1 : 1); });
    return { list: list, missing: missing, flows: flows };
  }
  function flowRowsHtml(x) {
    var h = '<div class="flows">' + x.rows.map(function (r) {
      return '<div class="flow' + (r.after < 0 ? ' neg' : '') + '"><span class="fl-d">' + md(r.date) + '</span>' +
        '<span class="fl-t">' + esc(r.label) + (r.open ? ' <small>지금까지</small>' : '') + (r.exact ? ' <small>안내 금액</small>' : '') + (r.approx ? ' <small>약</small>' : '') + '</span>' +
        '<span class="fl-a ' + (r.amt < 0 ? 'exp' : 'inc') + '">' + (r.amt > 0 ? '+' : '') + won(r.amt) + '</span>' +
        '<span class="fl-b' + (r.after < 0 ? ' exp' : '') + '">' + won(r.after) + '</span></div>';
    }).join('') + '</div>';
    if (x.short) h += '<div class="short-msg">⚠️ <b>' + dayTitle(x.short.date) + '</b> ' + esc(x.short.label) + ' 때 잔액이 모자라요. 그 전에 <b>' + won(x.need) + '원</b>을 넣어 두세요.</div>';
    return h;
  }
  /** 가계부 화면 위 경고 띠 */
  function shortBannerHtml() {
    var bad = balanceForecast().list.filter(function (x) { return x.short; });
    if (!bad.length) return '';
    var x = bad[0];
    return '<button class="warn-banner" data-act="forecast"><span>⚠️ <b>' + mdK(x.short.date) + ' ' + esc(x.short.label) + '</b> 때 ‘' + esc(x.acc.name) + '’ 잔액이 <b>' + won(x.need) + '원</b> 모자라요' +
      (bad.length > 1 ? ' (외 ' + (bad.length - 1) + '곳)' : '') + '</span><i>›</i></button>';
  }
  /** 자산 화면의 '앞으로 빠져나갈 돈' 카드 */
  function forecastCardHtml() {
    var F = balanceForecast(), outs = F.flows.filter(function (f) { return f.amt < 0; });
    if (!outs.length) return '';
    var bad = F.list.filter(function (x) { return x.short; });
    var h = '<button class="card fc-card" data-act="forecast"><span class="sc-t"><b>📅 ' + (payDayOn() ? forecastRange().short + ' 빠져나갈 돈' : '앞으로 빠져나갈 돈') + '</b><span class="muted">자세히 ›</span></span>';
    if (bad.length) h += '<span class="fc-warn">⚠️ ' + bad.map(function (x) { return esc(x.acc.name) + ' ' + won(x.need) + '원 부족'; }).join(' · ') + '</span>';
    h += outs.slice(0, 4).map(function (f) {
      return '<span class="fc-row"><i>' + md(f.date) + '</i><span>' + esc(f.label) + (f.acc ? '<small> · ' + esc(accName(f.acc)) + '</small>' : '') + '</span><b>' + won(-f.amt) + '</b></span>';
    }).join('');
    if (outs.length > 4) h += '<small class="muted">외 ' + (outs.length - 4) + '건</small>';
    return h + '</button>';
  }
  /** 카드 목록 한 줄: 다음 결제 */
  function cardLineHtml(a) {
    if (a.cardKind === 'check') return '체크 · ' + (accById(a.payAccountId) ? esc(accName(a.payAccountId)) + ' 연결' : '연결 계좌 없음');
    if (!(a.payDay > 0)) return '결제일을 정하면 카드값 나가는 날을 알려 드려요';
    var t0 = today(), b = cardBills(a, t0, ymd(addDays(parseYmd(t0), 45))).filter(function (x) { return !x.paid; })[0];
    if (!b) return '매달 ' + a.payDay + '일 결제';
    return '다음 결제 ' + md(b.date) + ' ' + won(b.amount) + '원' + (b.open ? ' (지금까지)' : '') + (accById(a.payAccountId) ? ' · ' + esc(accName(a.payAccountId)) : ' · 결제 계좌 없음');
  }
  function openForecastSheet() {
    openSheet({
      title: '앞으로 빠져나갈 돈', full: true,
      render: function (api) {
        function draw() {
          var F = balanceForecast();
          var FR = forecastRange();
          var h = '<p class="hint">' + FR.label + ' 고정 지출·저축·카드값·대출 이자가 빠져나갈 때 통장 잔액을 계산했어요. 가계부에 적은 내역 기준이라, 실제 통장과 다르면 자산에서 잔액을 맞춰 주세요.' +
            (payDayOn() ? '' : ' <b>월급날을 정하면 다음 월급 전까지로 계산해요.</b>') + '</p>' +
            '<button class="link pd-link" data-act="payDay">💰 월급날 ' + esc(payDayOn() ? payDayText() : '정하기') + ' ✏️</button>';
          if (!F.list.length && !F.missing.length) {
            h += '<div class="empty">앞으로 빠져나갈 돈이 없어요.<br><small>관리비·대출 이자·적금은 <b>고정 지출</b>에, 카드는 <b>결제일·결제 계좌</b>를 넣으면 여기에 보여요.</small></div>';
          }
          F.list.filter(function (x) { return x.rows.some(function (r) { return r.amt < 0; }); }).forEach(function (x) {
            h += '<div class="card' + (x.short ? ' warn-border' : '') + '"><div class="grp-head"><span>' + groupOf(x.acc.group).icon + ' ' + esc(accDisp(x.acc)) + '</span><span class="muted">지금 ' + won(x.start) + '원</span></div>' + flowRowsHtml(x) + '</div>';
          });
          if (F.missing.length) {
            h += '<div class="card"><h3>어느 통장에서 빠지는지 모르는 것</h3><p class="hint">통장을 정하면 잔액 계산에 넣어요.</p>' + F.missing.map(function (m) {
              return '<button class="tx" data-act="' + (m.kind === 'card' ? 'fcCard' : 'fcFixed') + '" data-id="' + esc(m.cardId || m.fixedId) + '"><span class="tx-ic fx-day">' + md(m.date) + '</span>' +
                '<span class="tx-main"><span class="tx-title">' + esc(m.label) + '</span><span class="tx-sub">' + (m.kind === 'card' ? '결제 계좌 정하기 ›' : '결제 자산 정하기 ›') + '</span></span><span class="tx-amt exp">' + won(-m.amt) + '</span></button>';
            }).join('') + '</div>';
          }
          h += '<div class="btn-row"><button class="btn" data-act="fixed">📌 고정 지출 관리</button><button class="btn" data-act="cards">💳 카드 결제일</button></div>';
          api.body.innerHTML = h;
        }
        delegate(api.body, {
          fcCard: function (t) { var a = accById(t.getAttribute('data-id')); if (a) openAccountForm(a, draw); },
          fcFixed: function (t) { var f = DB.fixed.filter(function (x) { return x.id === t.getAttribute('data-id'); })[0]; if (f) openFixedForm(f); },
          fixed: function () { openFixedSheet(); },
          payDay: function () { openPayDayForm(draw); },
          cards: function () { while (closeTopSheet()) { /* 닫기 */ } setTab('assets'); }
        });
        api.redraw = draw;
        api.opts.onClose = function () { render(); };
        draw();
      }
    });
  }
  /** 문자에 찍힌 잔액과 가계부 잔액이 다르면 */
  function smsBalanceHint(a, bal) {
    if (groupOf(a.group).liability || (a.currency || 'KRW') !== 'KRW') return '';
    var last = DB.transactions.filter(function (t) { return t.accountId === a.id || t.toAccountId === a.id; }).sort(txSort)[0];
    if (!last || last.bal == null || last.balAcc !== a.id || Math.abs(last.bal - bal) < 1) return '';
    return '<div class="card warn-card small">문자에 찍힌 잔액은 <b>' + won(last.bal) + '원</b>인데 가계부 잔액은 ' + won(bal) + '원이에요. 빠진 내역이 있을 수 있어요.' +
      '<div class="btn-row"><button class="mini primary" data-act="fixBal" data-v="' + last.bal + '">문자 잔액으로 맞추기</button></div></div>';
  }
  /** 증권 계좌: 원화 예수금 + 외화 예수금 + 주식 */
  function investBreakdownHtml(a, bal) {
    var S = stocksSummary(a.id), fxs = fxCash(a);
    var rows = [['원화 예수금', won(bal) + '원', '']];
    fxs.forEach(function (x) {
      rows.push([esc(curInfo(x.cur).name) + ' 예수금', fmtCur(x.amt, x.cur), curRate(x.cur) ? '≈ ' + won(x.amt * curRate(x.cur)) + '원 · ' + esc(rateLabel(x.cur)) : '환율이 없어요 (더보기 → 보조 화폐)']);
    });
    if (S.n) rows.push(['주식 평가 · ' + S.n + '종목', won(S.evalK) + '원', '<i class="' + plCls(S.plK) + '">' + (S.plK > 0 ? '+' : '') + won(S.plK) + '원 (' + pctText(S.pct) + ')</i>']);
    var h = '<div class="card"><h3>💼 계좌 한눈에</h3>' + rows.map(function (r) {
      return '<div class="bill-row"><span>' + r[0] + (r[2] ? '<small class="muted">' + r[2] + '</small>' : '') + '</span><b>' + r[1] + '</b></div>';
    }).join('');
    h += '<div class="bill-row total"><span><b>합계</b></span><b>' + won(accKrw(a, bal) + S.evalK) + '원</b></div>';
    if (!fxs.length) h += '<small class="hint">달러 같은 외화 예수금이 있으면 <b>외화 예수금 넣기</b>로 적어 두세요. 원화로 바꿔 합계에 더해요.</small>';
    h += '<div class="btn-row"><button class="btn" data-act="editFx">💵 ' + (fxs.length ? '예수금 고치기' : '외화 예수금 넣기') + '</button><button class="btn" data-act="openStocks">📈 보유 주식</button></div></div>';
    return h;
  }
  function cardDetailHtml(a) {
    if (a.cardKind === 'check') {
      return '<div class="card"><h3>💳 체크카드</h3><p class="hint">' + (accById(a.payAccountId) ? '‘' + esc(accDisp(accById(a.payAccountId))) + '’에서 바로 빠져요. 이 카드로 쓴 내역을 아래에 모아 보여요.' : '연결 계좌를 정하면 쓴 돈이 그 통장에서 바로 빠진 걸로 기록돼요.') + '</p>' +
        (accById(a.payAccountId) ? '' : '<button class="btn wide" data-act="edit">연결 계좌 정하기</button>') + '</div>';
    }
    if (!(a.payDay > 0)) return '<div class="card"><h3>💳 카드값</h3><p class="hint">결제일과 결제 계좌를 정하면 다음 카드값과 빠져나가는 날을 계산하고, 통장 잔액이 모자라면 미리 알려 드려요.</p><button class="btn wide" data-act="edit">결제일·결제 계좌 정하기</button></div>';
    var t0 = today(), bills = cardBills(a, t0, ymd(addDays(parseYmd(t0), 70))).slice(0, 2), payA = accById(a.payAccountId);
    var h = '<div class="card"><h3>💳 카드값</h3>';
    bills.forEach(function (b) {
      h += '<div class="bill-row"><span><b>' + dayTitle(b.date) + '</b>' + (b.paid ? ' <span class="ok">냈어요 ✓</span>' : '') +
        '<small class="muted">' + mdK(b.cy.start) + ' ~ ' + mdK(b.cy.end) + ' 쓴 돈' + (b.open ? ' · 아직 쓰는 중' : '') + (b.exact ? ' · 카드사 안내 금액' : '') + '</small></span><b class="exp">' + won(b.amount) + '원</b></div>';
    });
    h += '<small class="hint">' + (payA ? '‘' + esc(accDisp(payA)) + '’에서 빠져요' : '결제 계좌를 정하면 잔액이 모자랄 때 알려 드려요') + ' · 할부는 달마다 나눠서 더했어요</small>';
    h += '<div class="btn-row"><button class="btn" data-act="setBill">카드사 안내 금액 넣기</button>' + (a.bill ? '<button class="btn" data-act="clearBill">안내 금액 지우기</button>' : '') + '</div></div>';
    return h;
  }
  function accFlowsHtml(a) {
    var x = balanceForecast().list.filter(function (r) { return r.acc.id === a.id; })[0];
    if (!x || !x.rows.length) return '';
    return '<div class="card' + (x.short ? ' warn-border' : '') + '"><h3>📅 ' + forecastRange().label + '</h3>' + flowRowsHtml(x) + '</div>';
  }

  // ================= 새 버전 알림 =================
  var RELEASE_API = 'https://api.github.com/repos/aialaia/money/releases/latest';
  var RELEASE_PAGE = 'https://github.com/aialaia/money/releases/latest';
  function verNum(v) { var m = String(v || '').match(/(\d+)\.(\d+)\.(\d+)/); return m ? (+m[1]) * 1e8 + (+m[2]) * 1e5 + (+m[3]) : 0; }
  /** 깃허브에 새 버전이 올라왔는지 (12시간에 한 번) */
  function checkUpdate(force) {
    var cur = verNum(nativeCall('getAppVersion'));
    if (!IS_APP || !cur || typeof Native.httpGet !== 'function') return Promise.resolve(null);
    var S = DB.settings;
    if (!force && S.updChecked && Date.now() - S.updChecked < 12 * 3600e3) return Promise.resolve(S.update || null);
    return httpJson(RELEASE_API).then(function (j) {
      S.updChecked = Date.now();
      var tag = j && j.tag_name;
      var apk = ((j && j.assets) || []).filter(function (x) { return /\.apk$/i.test(x.name || ''); })[0];
      if (tag && verNum(tag) > cur) {
        var fresh = !S.update || S.update.tag !== tag;
        S.update = { tag: tag, url: apk && apk.browser_download_url ? apk.browser_download_url : RELEASE_PAGE };
        save(); render();
        if (fresh) toast('새 버전 ' + tag + '이 나왔어요. 더보기에서 받을 수 있어요');
      } else {
        if (S.update) { delete S.update; render(); }
        save();
      }
      return S.update || null;
    }).catch(function () { return undefined; });
  }
  /** 받기: 인터넷 브라우저에서 APK를 받아요 (설치는 직접 눌러야 해요) */
  function openUpdate() {
    var u = DB.settings.update, url = u && u.url ? u.url : RELEASE_PAGE;
    var a = document.createElement('a');
    a.href = url; a.target = '_blank'; a.rel = 'noopener';
    document.body.appendChild(a); a.click(); a.remove();
    toast('받은 파일(gagyebu.apk)을 눌러 설치하세요');
  }

  // ================= 휴대폰 알림 (잔액 부족) =================
  var lastAlertJson = null;
  function scheduleAlerts() {
    if (typeof Native.setAlerts !== 'function') return;
    var S = DB.settings, list = [];
    if (S.alertOn !== 'off') {
      var days = parseInt(S.alertDays, 10) || 2, now = Date.now();
      balanceForecast().list.forEach(function (x) {
        if (!x.short) return;
        var d = parseYmd(x.short.date);
        var text = dayTitle(x.short.date) + ' ' + x.short.label + ' ' + won(x.short.amt) + '원이 ‘' + x.acc.name + '’에서 빠져요. ' + won(x.need) + '원을 더 넣어 두세요.';
        [[-days, 9], [-1, 20]].forEach(function (o, i) {
          if (i === 1 && days <= 1) return;
          var at = new Date(d.getFullYear(), d.getMonth(), d.getDate() + o[0], o[1], 0, 0).getTime();
          if (at > now + 60000) list.push({ id: list.length + 1, at: at, title: '⚠️ 잔액이 모자랄 것 같아요', text: text });
        });
      });
    }
    var j = JSON.stringify(list.slice(0, 20));
    if (j === lastAlertJson) return;
    lastAlertJson = j;
    nativeCall('setAlerts', j);
    // 알릴 게 생겼는데 휴대폰 알림이 꺼져 있으면 한 번만 물어봐요
    if (list.length && !S.askedNotif && nativeCall('notifPermission') === 'denied' && typeof Native.requestNotifPermission === 'function') {
      S.askedNotif = true;
      nativeCall('requestNotifPermission');
    }
  }

  // ================= 월급날 기준 기간 (생활비·예산) =================
  // 달력·일일·월별은 1일~말일로 보고, 생활비와 예산만 월급날부터 다음 월급날 전날까지 계산해요
  function payDayOn() { return (parseInt(DB.settings.payDay, 10) || 0) > 0; }
  function payDayDate(y, m) {
    var S = DB.settings, pd = parseInt(S.payDay, 10) || 1;
    var d = new Date(y, m - 1, Math.min(pd, new Date(y, m, 0).getDate()));
    var w = d.getDay(), adj = S.payWeekend || 'before';
    if (adj === 'before') { if (w === 6) d.setDate(d.getDate() - 1); else if (w === 0) d.setDate(d.getDate() - 2); }
    else if (adj === 'after') { if (w === 6) d.setDate(d.getDate() + 2); else if (w === 0) d.setDate(d.getDate() + 1); }
    return d;
  }
  function payPeriodStarting(y, m) {
    var n = nextYM(y, m, 1);
    return { y: y, m: m, key: y + '-' + pad(m), start: ymd(payDayDate(y, m)), end: ymd(addDays(payDayDate(n.y, n.m), -1)), label: m + '월 월급', pay: true };
  }
  function payPeriodContaining(date) {
    var d = parseYmd(date), y = d.getFullYear(), m = d.getMonth() + 1, P = payPeriodStarting(y, m), k;
    if (date < P.start) { k = nextYM(y, m, -1); P = payPeriodStarting(k.y, k.m); }
    else if (date > P.end) { k = nextYM(y, m, 1); P = payPeriodStarting(k.y, k.m); }
    return P;
  }
  /** 월급날 설명: 17일 · 주말이면 앞 금요일 */
  function payDayText() {
    var S = DB.settings, d = parseInt(S.payDay, 10) || 0;
    if (!d) return '안 씀';
    return (d >= 31 ? '말일' : d + '일') + ({ before: ' · 주말이면 앞 금요일', after: ' · 주말이면 다음 월요일' }[S.payWeekend || 'before'] || '');
  }
  /** 다음 월급날 (오늘이 월급날이면 오늘) */
  function nextPayDate() { return ymd(addDays(parseYmd(payPeriodContaining(today()).end), 1)); }
  function openPayDayForm(after) {
    var S = DB.settings, f = { payDay: parseInt(S.payDay, 10) || 17, payWeekend: S.payWeekend || 'before' };
    openSheet({
      title: '💰 월급날',
      render: function (api) {
        function upcoming() {
          var p0 = S.payDay, w0 = S.payWeekend, t = parseYmd(today()), out = [];
          S.payDay = f.payDay; S.payWeekend = f.payWeekend;
          for (var k = 0; k < 4 && f.payDay; k++) {
            var n = nextYM(t.getFullYear(), t.getMonth() + 1, k), d = payDayDate(n.y, n.m), nominal = Math.min(f.payDay, daysInMonth(n.y, n.m));
            if (ymd(d) < today() && k === 0) continue;
            out.push('<div class="crow"><span>' + dayTitle(ymd(d)) + '</span><span class="muted">' + (d.getDate() !== nominal ? n.m + '월 ' + nominal + '일이 ' + WEEK[new Date(n.y, n.m - 1, nominal).getDay()] + '요일이라 당겨요' : '') + '</span></div>');
          }
          var B = f.payDay ? payPeriodContaining(today()) : null;
          S.payDay = p0; S.payWeekend = w0;
          return { rows: out.slice(0, 3).join(''), B: B };
        }
        function draw() {
          var days = '<option value="0"' + (!f.payDay ? ' selected' : '') + '>안 씀 (달력 1일~말일)</option>';
          for (var d = 1; d <= 31; d++) days += '<option value="' + d + '"' + (f.payDay === d ? ' selected' : '') + '>매달 ' + (d === 31 ? '말일' : d + '일') + '</option>';
          var U = upcoming();
          api.body.innerHTML = '<div class="row2"><label class="fld"><span>월급날</span><select id="pd-day" class="inp">' + days + '</select></label>' +
            '<label class="fld"><span>월급날이 주말이면</span><select id="pd-wk" class="inp">' +
            '<option value="before"' + (f.payWeekend === 'before' ? ' selected' : '') + '>앞 금요일에 받아요</option>' +
            '<option value="after"' + (f.payWeekend === 'after' ? ' selected' : '') + '>다음 월요일에 받아요</option>' +
            '<option value="none"' + (f.payWeekend === 'none' ? ' selected' : '') + '>그날 그대로</option></select></label></div>' +
            '<p class="hint">월급날부터 다음 월급 전날까지를 한 주기로 봐요. <b>고정 지출·앞으로 빠져나갈 돈·생활비·예산</b>을 이 주기로 계산하고, 달력은 1일~말일 그대로예요.</p>' +
            (U.B ? '<div class="card"><b>지금 주기</b> ' + md(U.B.start) + ' ~ ' + md(U.B.end) + '<div class="ctable" style="margin-top:8px">' + U.rows + '</div></div>' : '') +
            '<div class="form-btns"><button class="btn primary grow" data-act="save">저장</button></div>';
          $('#pd-day', api.body).onchange = $('#pd-wk', api.body).onchange = function () { f.payDay = parseInt($('#pd-day', api.body).value, 10) || 0; f.payWeekend = $('#pd-wk', api.body).value; draw(); };
        }
        delegate(api.body, {
          save: function () {
            S.payDay = f.payDay; S.payWeekend = f.payWeekend;
            save(); api.close(); render(); lastAlertJson = null; scheduleAlerts();
            toast(f.payDay ? '월급날을 정했어요: ' + payDayText() : '월급날을 쓰지 않아요');
            if (after) after();
          }
        });
        draw();
      }
    });
  }
  /** 생활비·예산을 계산하는 기간: 지금 보는 달이 이번 달이면 오늘이 들어 있는 월급 주기, 아니면 그 달 월급부터 */
  function lifePeriod(off) {
    off = off == null ? viewOffset : off;
    if (!payDayOn()) return viewPeriod(off);
    if (off === 0) return payPeriodContaining(today());
    var V = viewPeriod(off);
    return payPeriodStarting(V.y, V.m);
  }
  function livingExcludeIds() {
    var S = DB.settings;
    if (!Array.isArray(S.livingExclude)) {
      var hz = topCats('expense').filter(function (c) { return c.name === '주거'; })[0];
      S.livingExclude = hz ? [hz.id] : [];
    }
    return S.livingExclude;
  }
  /** 생활비 = 지출 − (뺄 분류) − (고정 지출로 등록한 내역). 적금·저축은 '이체'라서 처음부터 빠져요 */
  function livingStats(B) {
    var S = DB.settings, ex = {}, exFixed = S.livingExFixed !== false;
    livingExcludeIds().forEach(function (id) { ex[id] = 1; });
    var r = { goal: Number(S.livingGoal) || 0, used: 0, outCat: 0, outFixed: 0, saved: 0 };
    txInRange(B.start, B.end).forEach(function (t) {
      if (t.type === 'transfer') {
        var to = accById(t.toAccountId);
        if (to && (to.group === 'saving' || to.group === 'invest')) r.saved += t.amount;
        return;
      }
      if (t.type !== 'expense') return;
      var top = catTop(t.categoryId);
      if (exFixed && (t.fixedId || t.loanId)) r.outFixed += t.amount;
      else if (ex[t.categoryId] || (top && ex[top.id])) r.outCat += t.amount;
      else r.used += t.amount;
    });
    r.remain = r.goal - r.used;
    return r;
  }
  function daysLeftIn(B) {
    var t = today();
    if (t < B.start || t > B.end) return 0;
    return Math.round((parseYmd(B.end) - parseYmd(t)) / 86400000) + 1;
  }
  /** 일일·달력 화면 위의 한 줄: 🧺 생활비 ○원 남음 · 하루 ○원 */
  function livingLineHtml() {
    if (!(DB.settings.livingGoal > 0)) return '';
    var B = lifePeriod(0), L = livingStats(B), left = daysLeftIn(B);
    var pct = Math.min(100, Math.round(L.used / L.goal * 100));
    return '<button class="living-line" data-act="goClose"><span class="ll-t">🧺 생활비 ' +
      (L.remain >= 0 ? '<b>' + won(L.remain) + '원</b> 남음' : '<b class="exp">' + won(-L.remain) + '원</b> 넘음') +
      (L.remain > 0 && left > 0 ? '<small> · 하루 ' + won(Math.floor(L.remain / left)) + '원</small>' : '') + '</span>' +
      '<span class="bar' + (pct >= 100 ? ' over' : pct > 85 ? ' warn' : '') + '"><i style="width:' + pct + '%"></i></span></button>';
  }

  // ================= 생활비 설정 =================
  function openLivingForm() {
    var S = DB.settings;
    var f = { goal: Number(S.livingGoal) || 0, payDay: parseInt(S.payDay, 10) || 0, payWeekend: S.payWeekend || 'before', ex: livingExcludeIds().slice(), exFixed: S.livingExFixed !== false };
    openSheet({
      title: '생활비 설정', full: true,
      render: function (api) {
        function collect() {
          var b = api.body;
          f.goal = num($('#l-goal', b).value);
          f.payDay = parseInt($('#l-pay', b).value, 10) || 0;
          f.payWeekend = $('#l-wk', b).value;
          f.exFixed = $('#l-fx', b).checked;
        }
        function previewRange() {
          var p0 = DB.settings.payDay, w0 = DB.settings.payWeekend;
          DB.settings.payDay = f.payDay; DB.settings.payWeekend = f.payWeekend;
          var B = payPeriodContaining(today());
          DB.settings.payDay = p0; DB.settings.payWeekend = w0;
          return md(B.start) + ' ~ ' + md(B.end);
        }
        function draw() {
          var days = '<option value="0"' + (!f.payDay ? ' selected' : '') + '>안 씀 (달력 달 그대로)</option>';
          for (var d = 1; d <= 31; d++) days += '<option value="' + d + '"' + (f.payDay === d ? ' selected' : '') + '>매달 ' + (d === 31 ? '말일' : d + '일') + '</option>';
          var h = '<label class="fld"><span>한 달 생활비 목표</span><div class="amt-row"><input id="l-goal" class="inp big" inputmode="numeric" value="' + numStr(f.goal) + '" placeholder="예: 1,000,000"><span class="unit">원</span></div>' +
            '<small class="hint">밥값·카페·장보기·교통·쇼핑·여가처럼 아껴 쓸 수 있는 돈의 목표예요.</small></label>';
          h += '<div class="row2"><label class="fld"><span>월급날</span><select id="l-pay" class="inp">' + days + '</select></label>' +
            '<label class="fld"><span>월급날이 주말이면</span><select id="l-wk" class="inp">' +
            '<option value="before"' + (f.payWeekend === 'before' ? ' selected' : '') + '>앞 금요일</option>' +
            '<option value="after"' + (f.payWeekend === 'after' ? ' selected' : '') + '>다음 월요일</option>' +
            '<option value="none"' + (f.payWeekend === 'none' ? ' selected' : '') + '>그대로</option></select></label></div>';
          h += '<p class="hint">달력·일일·월별은 1일~말일로 보고, <b>생활비와 예산만</b> 월급날부터 다음 월급날 전날까지 계산해요.' + (f.payDay ? ' 지금: <b>' + previewRange() + '</b>' : '') + '</p>';
          h += '<div class="fld"><span>생활비에서 뺄 분류 (줄일 수 없는 돈)</span><div class="chips">' + topCats('expense').map(function (c) {
            return '<button class="chip' + (f.ex.indexOf(c.id) >= 0 ? ' on' : '') + '" data-act="ex" data-id="' + c.id + '">' + (c.icon || '') + ' ' + esc(c.name) + '</button>';
          }).join('') + '</div></div>';
          h += '<label class="chk"><input type="checkbox" id="l-fx"' + (f.exFixed ? ' checked' : '') + '> 고정 지출 목록에서 등록한 내역도 빼기 (관리비·통신비·보험 등)</label>';
          h += '<div class="card"><b>💡 적금·저축은 이렇게</b><p class="muted" style="margin:6px 0 0">가족 적금·개인 적금·저축은 지출이 아니라 <b>이체</b>(월급통장 → 적금 통장)로 기록하면 생활비와 지출에서 저절로 빠지고, 자산에는 쌓여요. ' +
            '<b>결산 → 고정 지출 → 저축·적금</b>으로 넣어 두면 날짜에 맞춰 올라와요.</p></div>';
          h += '<div class="form-btns"><button class="btn primary grow" data-act="save">저장</button></div>';
          api.body.innerHTML = h;
          bindNumInput($('#l-goal', api.body), 0);
          $('#l-pay', api.body).onchange = $('#l-wk', api.body).onchange = function () { collect(); draw(); };
        }
        delegate(api.body, {
          ex: function (t) { collect(); var id = t.getAttribute('data-id'), i = f.ex.indexOf(id); if (i >= 0) f.ex.splice(i, 1); else f.ex.push(id); draw(); },
          save: function () {
            collect();
            S.livingGoal = Math.round(f.goal) || 0; S.payDay = f.payDay; S.payWeekend = f.payWeekend; S.livingExclude = f.ex; S.livingExFixed = f.exFixed;
            save(); api.close(); render(); toast('생활비 설정을 저장했어요');
          }
        });
        draw();
      }
    });
  }

  // ================= 예산 =================
  function openBudgetForm() {
    var P = lifePeriod();
    openSheet({
      title: '예산 설정', full: true,
      render: function (api) {
        var T = DB.budgets.total;
        function cell(id, base, month) {
          return '<div class="bud-row"><input class="inp" inputmode="numeric" data-b="' + id + '" data-w="base" value="' + (base ? won(base) : '') + '" placeholder="매달">' +
            '<input class="inp" inputmode="numeric" data-b="' + id + '" data-w="month" value="' + (month != null && month !== '' ? won(month) : '') + '" placeholder="이번 달만"></div>';
        }
        var h = '<button class="btn wide" data-act="ocr">📷 다른 앱 예산 화면 캡쳐로 채우기</button>' +
          '<p class="hint"><b>매달</b> 칸은 기본 예산이고, <b>이번 달만</b> 칸은 ' + P.label + '(' + md(P.start) + '~' + md(P.end) + ')에만 다르게 쓰고 싶을 때 적어요. 비우면 기본 예산을 써요.</p>';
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
          },
          ocr: function () { api.close(); startOcr('budget'); }
        });
      }
    });
  }

  // ================= 분류 관리 =================
  var EMOJIS = ['🍚', '☕', '🛒', '🏥', '🚌', '🏠', '🛍️', '💝', '🎿', '📦', '🚗', '📱', '👕', '💊', '📚', '🎬', '✈️', '🤿', '🏸', '⛳', '🎮', '💳', '🐶', '👶', '💄', '🏋️', '🎁', '💰', '💵', '📈', '🔁', '📁', '⭐'];
  function openCategoryManager(kind) {
    openSheet({
      title: (kind === 'income' ? '수입' : '지출') + ' 분류 관리', full: true,
      render: function (api) {
        function draw() {
          var h = '<p class="hint">분류를 누르면 이름 바꾸기, 소분류 추가, 대분류↔소분류 옮기기, 순서 바꾸기, 삭제를 할 수 있어요.</p><div class="card">';
          topCats(kind).forEach(function (c) {
            h += '<button class="cat-row" data-act="cat" data-id="' + c.id + '"><span>' + (c.icon || '📁') + ' <b>' + esc(c.name) + '</b></span><span class="muted">' + (subCats(c.id).length ? '소분류 ' + subCats(c.id).length + '개 ' : '') + '›</span></button>';
            subCats(c.id).forEach(function (s) {
              h += '<button class="cat-row sub" data-act="cat" data-id="' + s.id + '"><span>└ ' + esc(s.name) + '</span><span class="muted">›</span></button>';
            });
          });
          h += '</div><div class="btn-row"><button class="btn" data-act="addTop">＋ 대분류 추가</button></div>';
          if (kind === 'expense') h += '<button class="btn wide" data-act="simplify">🧹 기본 10가지로 정리하기 (식비·카페·마트·의료·교통·주거·쇼핑·경조사·여가·기타)</button>' +
            '<p class="hint">예전 기본 분류와 그 소분류를 위 10가지로 옮겨요. 직접 만든 분류는 그대로 둬요.</p>';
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
          simplify: function () {
            confirmBox('지출 분류를 10가지로 정리할까요?\n예전 분류를 쓴 내역·예산·배운 규칙도 새 분류로 옮겨져요.', '정리하기').then(function (ok) {
              if (!ok) return;
              var n = simplifyCategories();
              save(); draw(); refreshSuggestions(); toast(n ? '분류 ' + n + '개를 옮겼어요' : '이미 정리되어 있어요');
            });
          },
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

  // ================= 인터넷 (주식 현재가·환율, API 키 없이) =================
  var httpSeq = 0, httpWait = {};
  onNative('http', function (d) { var w = httpWait[d.id]; if (w) { delete httpWait[d.id]; w(d); } });
  function httpGet(url) {
    return new Promise(function (res) {
      var id = 'h' + (++httpSeq);
      httpWait[id] = res;
      setTimeout(function () { if (httpWait[id]) { delete httpWait[id]; res({ ok: false, error: '응답이 없어요' }); } }, 20000);
      if (typeof Native.httpGet !== 'function') { delete httpWait[id]; res({ ok: false, error: '앱을 업데이트해 주세요' }); return; }
      nativeCall('httpGet', id, url);
    });
  }
  function httpJson(url) {
    return httpGet(url).then(function (r) {
      if (!r.ok) throw new Error(r.error || ('응답 ' + r.status));
      return JSON.parse(r.body);
    });
  }

  // ================= 보조 화폐 (외화) =================
  var CUR_PRESETS = [
    { code: 'USD', name: '미국 달러', sym: '$', dec: 2 }, { code: 'JPY', name: '일본 엔', sym: '¥', dec: 0 },
    { code: 'EUR', name: '유로', sym: '€', dec: 2 }, { code: 'CNY', name: '중국 위안', sym: '元', dec: 2 },
    { code: 'GBP', name: '영국 파운드', sym: '£', dec: 2 }, { code: 'HKD', name: '홍콩 달러', sym: 'HK$', dec: 2 },
    { code: 'TWD', name: '대만 달러', sym: 'NT$', dec: 0 }, { code: 'VND', name: '베트남 동', sym: '₫', dec: 0 },
    { code: 'THB', name: '태국 바트', sym: '฿', dec: 2 }, { code: 'SGD', name: '싱가포르 달러', sym: 'S$', dec: 2 },
    { code: 'AUD', name: '호주 달러', sym: 'A$', dec: 2 }, { code: 'CAD', name: '캐나다 달러', sym: 'C$', dec: 2 },
    { code: 'PHP', name: '필리핀 페소', sym: '₱', dec: 2 }, { code: 'CHF', name: '스위스 프랑', sym: 'CHF ', dec: 2 }
  ];
  function curInfo(code) {
    for (var i = 0; i < CUR_PRESETS.length; i++) if (CUR_PRESETS[i].code === code) return CUR_PRESETS[i];
    return { code: code, name: code, sym: code + ' ', dec: 2 };
  }
  /** 엔·동은 100단위로 말하는 게 익숙해서 100단위로 보여줘요 */
  function curUnit(code) { return code === 'JPY' || code === 'VND' || code === 'IDR' ? 100 : 1; }
  function curRate(code) {
    if (!code || code === 'KRW') return 1;
    for (var i = 0; i < DB.currencies.length; i++) if (DB.currencies[i].code === code) return DB.currencies[i].rate > 0 ? DB.currencies[i].rate : 0;
    return 0;
  }
  function ensureCurrency(code) {
    code = String(code || '').toUpperCase();
    if (!/^[A-Z]{3}$/.test(code) || code === 'KRW') return null;
    var c = DB.currencies.filter(function (x) { return x.code === code; })[0];
    if (!c) { c = { code: code, rate: 0, updated: '' }; DB.currencies.push(c); }
    return c;
  }
  function fmtNum(v, dec) { return (Number(v) || 0).toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec }); }
  function fmtCur(v, code) {
    if (!code || code === 'KRW') return won(v) + '원';
    var i = curInfo(code), n = Number(v) || 0;
    return (n < 0 ? '-' : '') + i.sym + fmtNum(Math.abs(n), i.dec);
  }
  function convertCur(v, from, to) {
    from = from || 'KRW'; to = to || 'KRW';
    if (from === to) return v;
    var rf = curRate(from), rt = curRate(to);
    return rf && rt ? v * rf / rt : 0;
  }
  function rateLabel(code) {
    var u = curUnit(code), r = curRate(code);
    return r ? u + ' ' + code + ' = ' + fmtNum(r * u, 2).replace(/\.00$/, '') + '원' : '환율 없음';
  }
  function curOptions(sel, extra) {
    var list = ['KRW'].concat(DB.currencies.map(function (c) { return c.code; }));
    (extra || []).concat(sel ? [sel] : []).forEach(function (x) { if (list.indexOf(x) < 0) list.push(x); });
    return list.map(function (code) {
      return '<option value="' + code + '"' + (code === sel ? ' selected' : '') + '>' + (code === 'KRW' ? '원 ₩' : code + ' ' + esc(curInfo(code).sym.trim())) + '</option>';
    }).join('');
  }
  function fetchRates(quiet) {
    if (!DB.currencies.length) return Promise.resolve(0);
    return httpJson('https://open.er-api.com/v6/latest/KRW').then(function (j) {
      if (!j || !j.rates) throw new Error('환율 정보가 없어요');
      return j.rates;
    }).catch(function () {
      return httpJson('https://api.frankfurter.app/latest?from=KRW').then(function (j) {
        if (!j || !j.rates) throw new Error('환율 정보가 없어요');
        return j.rates;
      });
    }).then(function (rates) {
      var n = 0, stamp = today() + ' ' + hm(new Date());
      DB.currencies.forEach(function (c) {
        var r = Number(rates[c.code]);
        if (r > 0) { c.rate = Math.round(1 / r * 10000) / 10000; c.updated = stamp; n++; }
      });
      if (n) { save(); refreshSuggestions(); }
      if (!quiet) toast(n ? '환율을 새로 받았어요' : '받은 환율이 없어요');
      return n;
    }).catch(function (e) { if (!quiet) toast('환율을 받지 못했어요: ' + e.message); return -1; });
  }
  /** 숫자 입력칸: 쉼표 넣기 (dec 자리까지 소수점 허용) */
  function bindNumInput(el, dec, allowNeg) {
    if (!el) return;
    el.oninput = function () {
      var v = el.value, neg = allowNeg && /^\s*-/.test(v);
      v = v.replace(dec ? /[^\d.]/g : /[^\d]/g, '');
      if (dec) { var i = v.indexOf('.'); if (i >= 0) v = v.slice(0, i + 1) + v.slice(i + 1).replace(/\./g, '').slice(0, dec); }
      var parts = v.split('.'), ip = parts[0].replace(/^0+(?=\d)/, '');
      el.value = (neg ? '-' : '') + (ip ? Number(ip).toLocaleString('en-US') : (parts.length > 1 ? '0' : '')) + (parts.length > 1 ? '.' + parts[1] : '');
    };
  }
  /** 입력칸에 넣을 숫자 글자 (0 이면 빈칸) */
  function numStr(v, dec) {
    if (v == null || v === '' || !isFinite(v) || Number(v) === 0) return '';
    return dec ? Number(v).toLocaleString('en-US', { maximumFractionDigits: dec }) : won(v);
  }

  // ================= 보유 주식 =================
  function isKrCode(c) { return /^[0-9][0-9A-Z]{5}$/.test(String(c || '')); }
  function quoteKR(code) {
    return httpJson('https://m.stock.naver.com/api/stock/' + code + '/basic').then(function (j) {
      var p = num(j.closePrice);
      if (!(p > 0)) throw new Error('현재가 없음');
      return { price: p, name: j.stockName || '', cur: 'KRW', change: parseFloat(j.fluctuationsRatio) || 0 };
    }).catch(function () {
      return httpJson('https://polling.finance.naver.com/api/realtime/domestic/stock/' + code).then(function (j) {
        var d = (j.datas || [])[0] || {}, p = num(d.closePrice);
        if (!(p > 0)) throw new Error('현재가 없음');
        return { price: p, name: d.stockName || '', cur: 'KRW', change: parseFloat(d.fluctuationsRatio) || 0 };
      });
    }).catch(function () {
      return yahooQuote(code + '.KS').catch(function () { return yahooQuote(code + '.KQ'); });
    });
  }
  function yahooQuote(sym) {
    var path = '/v8/finance/chart/' + encodeURIComponent(sym) + '?range=1d&interval=1d';
    var parse = function (j) {
      var m = j && j.chart && j.chart.result && j.chart.result[0] && j.chart.result[0].meta;
      if (!m || !(m.regularMarketPrice > 0)) throw new Error('현재가 없음');
      var prev = m.chartPreviousClose || m.previousClose;
      return { price: m.regularMarketPrice, name: m.shortName || m.longName || '', cur: m.currency || 'USD', change: prev ? (m.regularMarketPrice / prev - 1) * 100 : 0 };
    };
    return httpJson('https://query1.finance.yahoo.com' + path).then(parse).catch(function () {
      return httpJson('https://query2.finance.yahoo.com' + path).then(parse);
    });
  }
  function naverWorld(rcode) {
    return httpJson('https://api.stock.naver.com/stock/' + encodeURIComponent(rcode) + '/basic').then(function (j) {
      var p = num(j.closePrice);
      if (!(p > 0)) throw new Error('현재가 없음');
      return { price: p, name: j.stockName || '', cur: (j.currencyType && j.currencyType.code) || 'USD', change: parseFloat(j.fluctuationsRatio) || 0 };
    });
  }
  function fetchQuote(st) {
    if (isKrCode(st.code)) return quoteKR(st.code);
    var t = String(st.code || '').toUpperCase();
    var chain = yahooQuote(t);
    // 네이버 해외 종목 코드: 나스닥 .O, 뉴욕 .N, ETF가 많은 NYSE Arca(아멕스)는 .K·.P 또는 그대로
    (st.rcode ? [st.rcode] : []).concat([t, t + '.O', t + '.N', t + '.K', t + '.P']).filter(function (x, i, a) { return a.indexOf(x) === i; }).forEach(function (rc) {
      chain = chain.catch(function () { return naverWorld(rc); });
    });
    return chain;
  }
  /** 종목 이름·코드로 찾기 */
  function searchStocks(q) {
    q = String(q || '').trim();
    if (!q) return Promise.resolve([]);
    return httpJson('https://ac.stock.naver.com/ac?q=' + encodeURIComponent(q) + '&target=stock,ipo,index,marketindicator').then(function (j) {
      var items = (j && (j.items || (j.result && j.result.items))) || [];
      if (items.length && Array.isArray(items[0]) && Array.isArray(items[0][0])) items = [].concat.apply([], items);
      var out = items.map(function (it) {
        if (Array.isArray(it)) return { code: String(it[0] || ''), name: String(it[1] || ''), ex: '', rcode: '' };
        return { code: String(it.code || it.itemCode || ''), name: String(it.name || it.stockName || ''), ex: it.typeName || it.typeCode || '', rcode: it.reutersCode || '', nation: it.nationCode || '', cat: it.category || '' };
      }).filter(function (x) { return x.code && x.name && !/index|지수|marketindicator/i.test(x.cat + ' ' + x.ex); });
      if (!out.length) throw new Error('없음');
      return out;
    }).catch(function () {
      return httpJson('https://query1.finance.yahoo.com/v1/finance/search?q=' + encodeURIComponent(q) + '&quotesCount=8&newsCount=0').then(function (j) {
        return ((j && j.quotes) || []).filter(function (x) { return x.symbol && /EQUITY|ETF/.test(x.quoteType || ''); }).map(function (x) {
          var m = String(x.symbol).match(/^([0-9][0-9A-Z]{5})\.(KS|KQ)$/);
          return { code: m ? m[1] : x.symbol, name: x.shortname || x.longname || x.symbol, ex: x.exchDisp || x.exchange || '', rcode: '' };
        });
      });
    });
  }
  function stockValue(st) {
    var pc = st.pcur || st.cur;
    var live = st.price > 0 ? convertCur(st.price, pc, st.cur) : 0;
    var price = live > 0 ? live : st.avg;
    var r = st.cur === 'KRW' ? 1 : curRate(st.cur);
    var evalN = price * st.qty, buyN = st.avg * st.qty;
    return { price: price, live: live > 0, evalN: evalN, buyN: buyN, plN: evalN - buyN, pct: buyN ? (evalN / buyN - 1) * 100 : 0, evalK: evalN * r, buyK: buyN * r, plK: (evalN - buyN) * r, noRate: !r };
  }
  function stocksSummary(accId) {
    var s = { evalK: 0, buyK: 0, plK: 0, n: 0, noRate: false };
    DB.stocks.forEach(function (st) {
      if (accId !== undefined && (st.accountId || '') !== accId) return;
      var v = stockValue(st);
      s.evalK += v.evalK; s.buyK += v.buyK; s.plK += v.plK; s.n++;
      if (v.noRate) s.noRate = true;
    });
    s.pct = s.buyK ? s.plK / s.buyK * 100 : 0;
    return s;
  }
  function pctText(p) { p = Number(p) || 0; return (p > 0 ? '+' : '') + p.toFixed(2) + '%'; }
  function plCls(n) { return n > 0 ? 'up' : n < 0 ? 'down' : ''; }
  var priceBusy = false;
  function refreshPrices(quiet) {
    if (priceBusy) return Promise.resolve();
    if (!DB.stocks.length) { if (!quiet) toast('보유 주식이 없어요'); return Promise.resolve(); }
    priceBusy = true;
    if (!quiet) toast('현재가를 받고 있어요…');
    var ok = 0, failed = [];
    var chain = Promise.resolve();
    DB.stocks.slice().forEach(function (st) {
      chain = chain.then(function () {
        if (!st.code) { failed.push(st.name || '?'); return; }
        return fetchQuote(st).then(function (q) {
          st.price = q.price; st.pcur = q.cur || st.cur; st.change = q.change; st.priceAt = today() + ' ' + hm(new Date());
          if (!st.name && q.name) st.name = q.name;
          if (st.pcur !== 'KRW') ensureCurrency(st.pcur);
          ok++;
        }).catch(function () { failed.push(st.name || st.code); });
      });
    });
    return chain.then(function () {
      var needRate = DB.stocks.some(function (st) { return (st.pcur && st.pcur !== 'KRW') || st.cur !== 'KRW'; });
      return needRate ? fetchRates(true) : 0;
    }).then(function () {
      priceBusy = false;
      if (ok) DB.settings.stockRefreshedAt = today() + ' ' + hm(new Date());
      save(); render();
      if (!quiet) toast(failed.length ? '현재가 ' + ok + '개 받음 · 못 받은 종목: ' + failed.slice(0, 3).join(', ') + (failed.length > 3 ? ' 외' : '') : '현재가를 새로 받았어요');
    });
  }
  function findStock(code, name, accId) {
    var k = normKey(name);
    return DB.stocks.filter(function (st) {
      if (accId !== undefined && (st.accountId || '') !== (accId || '')) return false;
      return (code && st.code && st.code.toUpperCase() === String(code).toUpperCase()) || (!code || !st.code ? k && normKey(st.name) === k : false);
    })[0] || null;
  }
  /** 이름만 있는 종목의 코드를 찾아 채워요 */
  function fillCodes(list, after) {
    var chain = Promise.resolve();
    list.forEach(function (st) {
      if (st.code || !st.name) return;
      chain = chain.then(function () {
        return searchStocks(st.name).then(function (res) {
          var exact = res.filter(function (r) { return normKey(r.name) === normKey(st.name); })[0] || res[0];
          if (exact) { st.code = exact.code; if (exact.rcode) st.rcode = exact.rcode; if (!isKrCode(exact.code) && st.cur === 'KRW' && !st.curFixed) st.cur = 'USD'; }
        }).catch(function () { /* 인터넷이 없으면 그냥 둬요 */ });
      });
    });
    return chain.then(function () { if (after) after(); });
  }
  /** 체결 알림을 보유 주식에 반영 */
  function applyTrade(info, accId, date) {
    var r = recordTrade({ side: info.side, name: info.name, code: info.code, qty: info.qty, price: info.price, fee: info.fee || 0, cur: info.cur, accountId: accId, date: date, source: 'sms' });
    if (r.err) { toast(r.err); return false; }
    return true;
  }
  // ================= 주식 사고팔기 =================
  /**
   * 사고판 것을 기록해요: 보유 수량·평균 단가를 바꾸고, 판 돈은 예수금에 더하고 산 돈은 빼요.
   * 원화 종목은 내역(주식 거래)으로 예수금이 바뀌고, 외화 종목은 그 통화 예수금이 바로 바뀌어요.
   */
  function recordTrade(o) {
    var side = o.side === 'sell' ? 'sell' : 'buy', qty = Math.abs(Number(o.qty) || 0), price = Math.abs(Number(o.price) || 0), fee = Math.abs(Number(o.fee) || 0);
    if (!(qty > 0)) return { err: '수량을 넣어 주세요' };
    if (!(price > 0)) return { err: '단가를 넣어 주세요' };
    var st = o.stock || (o.accountId ? findStock(o.code, o.name, o.accountId) : null) || findStock(o.code, o.name);
    if (side === 'sell' && !st) return { err: '보유 주식에 없는 종목이에요' };
    if (!st && !o.name && !o.code) return { err: '종목 이름을 넣어 주세요' };
    if (side === 'sell' && qty > st.qty + 1e-9) return { err: '가진 수량(' + numStr(st.qty, 4) + '주)보다 많이 팔 수 없어요' };
    var cur = st ? st.cur : (o.cur || 'KRW'), acc = (st && st.accountId && accById(st.accountId) ? st.accountId : '') || (o.accountId && accById(o.accountId) ? o.accountId : '');
    var R = function (x) { return Math.round(x * 100) / 100; };
    var before = st ? { qty: st.qty, avg: st.avg } : { qty: 0, avg: 0 };
    var gross = R(qty * price), net = side === 'sell' ? R(gross - fee) : R(gross + fee);
    var pl = side === 'sell' ? R((price - st.avg) * qty - fee) : 0;
    if (side === 'sell') {
      st.qty = Math.round((st.qty - qty) * 10000) / 10000;
      if (st.qty <= 1e-9) DB.stocks = DB.stocks.filter(function (x) { return x !== st; });
    } else {
      if (!st) { st = { id: uid(), code: (o.code || '').toUpperCase(), name: o.name || '', qty: 0, avg: 0, cur: cur, curFixed: true, accountId: acc, price: 0, memo: '' }; DB.stocks.push(st); }
      var nq = st.qty + qty;
      st.avg = nq ? Math.round(((st.qty * st.avg) + qty * price) / nq * 10000) / 10000 : price;
      st.qty = Math.round(nq * 10000) / 10000;
      if (acc && !st.accountId) st.accountId = acc;
    }
    if (!(st.price > 0) || o.setPrice !== false) { st.price = price; st.pcur = cur; st.priceAt = (o.date || today()) + ' 거래'; }
    var a = accById(acc), rate = cur === 'KRW' ? 1 : curRate(cur);
    var tx = { id: uid(), type: 'trade', side: side, date: o.date || today(), time: o.time || '', accountId: acc, amount: Math.round(net * (rate || 0)) || (cur === 'KRW' ? net : 0),
      cur: cur === 'KRW' ? '' : cur, famt: cur === 'KRW' ? 0 : net, stockId: st.id, name: st.name || o.name || '', code: st.code || o.code || '', qty: qty, price: price, fee: fee, pl: pl,
      before: before, memo: (st.name || st.code) + (side === 'sell' ? ' 매도 ' : ' 매수 ') + numStr(qty, 4) + '주', categoryId: '', source: o.source || 'manual', created: Date.now() };
    // 외화 종목인데 원화 계좌면 그 통화 예수금을 바로 바꿔요
    if (cur !== 'KRW' && a && (a.currency || 'KRW') !== cur) {
      a.fx = Object.assign({}, a.fx || {});
      a.fx[cur] = R((Number(a.fx[cur]) || 0) + (side === 'sell' ? net : -net));
      tx.viaFx = true;
    }
    DB.transactions.push(tx);
    if (st && !st.code) fillCodes([st], function () { save(); refreshPrices(true); });
    return { tx: tx, stock: st, net: net, pl: pl, acc: acc };
  }
  /** 거래 기록을 지우면 보유 수량·예수금을 되돌려요 */
  function undoTrade(t) {
    var st = DB.stocks.filter(function (x) { return x.id === t.stockId; })[0];
    if (t.side === 'sell') {
      if (!st) { st = { id: t.stockId || uid(), code: t.code || '', name: t.name || '', qty: 0, avg: t.before ? t.before.avg : t.price, cur: t.cur || 'KRW', curFixed: true, accountId: t.accountId || '', price: 0, memo: '' }; DB.stocks.push(st); }
      st.qty = Math.round((st.qty + t.qty) * 10000) / 10000;
    } else if (st) {
      var nq = Math.round((st.qty - t.qty) * 10000) / 10000;
      if (nq <= 1e-9) DB.stocks = DB.stocks.filter(function (x) { return x !== st; });
      else { if (t.before && Math.abs(t.before.qty - nq) < 1e-6) st.avg = t.before.avg; st.qty = nq; }
    }
    if (t.viaFx) {
      var a = accById(t.accountId);
      if (a) { a.fx = Object.assign({}, a.fx || {}); a.fx[t.cur] = Math.round(((Number(a.fx[t.cur]) || 0) - (t.side === 'sell' ? 1 : -1) * (t.famt || 0)) * 100) / 100; }
    }
    DB.transactions = DB.transactions.filter(function (x) { return x !== t; });
  }
  /** 올해 판 주식의 손익 합 (원화로) */
  function realizedPL(y) {
    var n = 0;
    DB.transactions.forEach(function (t) {
      if (t.type !== 'trade' || t.side !== 'sell' || String(t.date).slice(0, 4) !== String(y)) return;
      var r = !t.cur ? 1 : curRate(t.cur);
      n += (t.pl || 0) * (r || 0);
    });
    return Math.round(n);
  }
  /** 팔았어요 / 더 샀어요 */
  function openTradeForm(st, side, after) {
    var f = { side: side || 'sell', date: today(), qty: side === 'buy' ? '' : '', price: st && (st.price > 0 && (st.pcur || st.cur) === st.cur) ? st.price : '', fee: '' };
    var cur = st ? st.cur : 'KRW';
    openSheet({
      title: (st ? (st.name || st.code) : '주식') + (f.side === 'sell' ? ' 팔았어요' : ' 샀어요'),
      render: function (api) {
        function collect() {
          var b = api.body;
          f.date = $('#t-date', b).value || today();
          f.qty = num($('#t-qty', b).value);
          f.price = num($('#t-price', b).value);
          f.fee = num($('#t-fee', b).value);
        }
        function preview() {
          var q = Number(f.qty) || 0, p = Number(f.price) || 0, fee = Number(f.fee) || 0;
          if (!(q > 0 && p > 0)) return '<small class="hint">수량과 단가를 넣으면 ' + (f.side === 'sell' ? '받을 돈과 손익' : '나갈 돈과 새 평균 단가') + '를 계산해요.</small>';
          var gross = q * p;
          if (f.side === 'sell') {
            var pl = (p - st.avg) * q - fee;
            return '<div class="card trade-prev"><div class="kv"><span>예수금에 들어올 돈</span><b>' + fmtCur(gross - fee, cur) + '</b></div>' +
              '<div class="kv"><span>이번에 번 돈 (실현 손익)</span><b class="' + plCls(pl) + '">' + (pl > 0 ? '+' : '') + fmtCur(pl, cur) + ' (' + pctText(st.avg ? (p / st.avg - 1) * 100 : 0) + ')</b></div>' +
              '<div class="kv"><span>남는 수량</span><b>' + numStr(Math.max(0, st.qty - q), 4) + '주' + (q > st.qty + 1e-9 ? ' <span class="exp">가진 것보다 많아요</span>' : '') + '</b></div></div>';
          }
          var oq = st ? st.qty : 0, oa = st ? st.avg : 0, na = (oq * oa + q * p) / (oq + q);
          return '<div class="card trade-prev"><div class="kv"><span>예수금에서 나갈 돈</span><b>' + fmtCur(gross + fee, cur) + '</b></div>' +
            '<div class="kv"><span>새 보유 수량 · 평균 단가</span><b>' + numStr(oq + q, 4) + '주 · ' + fmtCur(na, cur) + '</b></div></div>';
        }
        function draw() {
          var acc = st && st.accountId && accById(st.accountId);
          var h = '<div class="seg small"><button data-act="side" data-v="sell" class="' + (f.side === 'sell' ? 'on' : '') + '">📉 팔았어요</button><button data-act="side" data-v="buy" class="' + (f.side === 'buy' ? 'on' : '') + '">📈 더 샀어요</button></div>';
          h += '<p class="hint">지금 ' + numStr(st.qty, 4) + '주 · 평균 ' + fmtCur(st.avg, cur) + (acc ? ' · ' + esc(accDisp(acc)) : '') + '</p>';
          h += '<label class="fld"><span>날짜</span><input id="t-date" type="date" class="inp" value="' + esc(f.date) + '"></label>';
          h += '<div class="row2"><label class="fld"><span>' + (f.side === 'sell' ? '판' : '산') + ' 수량 (주)</span><div class="amt-row"><input id="t-qty" class="inp" inputmode="decimal" value="' + (f.qty ? numStr(f.qty, 4) : '') + '" placeholder="0">' +
            (f.side === 'sell' ? '<button class="mini" data-act="all">전부</button>' : '') + '</div></label>' +
            '<label class="fld"><span>1주 ' + (f.side === 'sell' ? '판' : '산') + ' 값 (' + (cur === 'KRW' ? '원' : cur) + ')</span><input id="t-price" class="inp" inputmode="decimal" value="' + (f.price ? numStr(f.price, 4) : '') + '" placeholder="체결 단가"></label></div>';
          h += '<label class="fld"><span>수수료·세금 (선택)</span><input id="t-fee" class="inp" inputmode="decimal" value="' + (f.fee ? numStr(f.fee, 2) : '') + '" placeholder="0"></label>';
          h += '<div id="t-prev">' + preview() + '</div>';
          h += acc ? '<small class="hint">' + (f.side === 'sell' ? '판 돈은 ‘' + esc(acc.name) + '’ 예수금에 들어가요' : '산 돈은 ‘' + esc(acc.name) + '’ 예수금에서 빠져요') + (cur !== 'KRW' ? ' (' + cur + ' 예수금)' : '') + '. 보유 수량·평균 단가는 알아서 바뀌어요.</small>'
            : '<small class="hint exp">이 종목의 증권 계좌가 정해져 있지 않아서 예수금은 바뀌지 않아요. 종목 수정에서 계좌를 골라 주세요.</small>';
          h += '<div class="form-btns"><button class="btn primary grow" data-act="save">기록하기</button></div>';
          api.body.innerHTML = h;
          ['#t-qty', '#t-price', '#t-fee'].forEach(function (sel) {
            var el = $(sel, api.body);
            bindNumInput(el, sel === '#t-qty' ? 4 : 4);
            el.addEventListener('input', function () { collect(); $('#t-prev', api.body).innerHTML = preview(); });
          });
        }
        delegate(api.body, {
          side: function (t) { collect(); f.side = t.getAttribute('data-v'); draw(); },
          all: function () { collect(); f.qty = st.qty; draw(); },
          save: function () {
            collect();
            var r = recordTrade({ stock: st, side: f.side, qty: f.qty, price: f.price, fee: f.fee, date: f.date });
            if (r.err) { toast(r.err); return; }
            save(); api.close(); render();
            toast(f.side === 'sell' ? '기록했어요 · 예수금 +' + fmtCur(r.net, cur) + (r.pl ? ' · 손익 ' + (r.pl > 0 ? '+' : '') + fmtCur(r.pl, cur) : '') : '기록했어요 · 예수금 -' + fmtCur(r.net, cur));
            if (after) after();
          }
        });
        draw();
      }
    });
  }
  /** 거래 기록 보기 · 지우기 */
  function openTradeDetail(t) {
    var cur = t.cur || 'KRW';
    openSheet({
      title: (t.name || t.code) + (t.side === 'sell' ? ' 매도' : ' 매수'),
      render: function (api) {
        var rows = [['날짜', dayTitle(t.date)], ['수량', numStr(t.qty, 4) + '주'], ['1주 값', fmtCur(t.price, cur)], ['수수료·세금', fmtCur(t.fee || 0, cur)],
          [t.side === 'sell' ? '예수금에 들어온 돈' : '예수금에서 나간 돈', fmtCur(t.famt || (t.side === 'sell' ? t.qty * t.price - (t.fee || 0) : t.qty * t.price + (t.fee || 0)), cur)],
          ['증권 계좌', t.accountId ? esc(accName(t.accountId)) : '계좌 미지정']];
        if (t.side === 'sell') rows.push(['실현 손익', '<b class="' + plCls(t.pl) + '">' + (t.pl > 0 ? '+' : '') + fmtCur(t.pl || 0, cur) + '</b>']);
        api.body.innerHTML = '<div class="card loan-card">' + rows.map(function (r) { return '<div class="kv"><span>' + r[0] + '</span><b>' + r[1] + '</b></div>'; }).join('') + '</div>' +
          '<p class="hint">잘못 적었으면 지우고 다시 기록해요. 지우면 보유 수량과 예수금이 기록 전으로 돌아가요.</p>' +
          '<div class="form-btns"><button class="btn danger-ghost grow" data-act="del">이 거래 기록 지우기</button></div>';
        delegate(api.body, {
          del: function () {
            confirmBox('이 거래 기록을 지울까요?\n보유 수량과 예수금을 되돌려요.', '지우기', true).then(function (ok) {
              if (!ok) return;
              undoTrade(t); save(); api.close(); render(); toast('지우고 되돌렸어요');
            });
          }
        });
      }
    });
  }

  // ================= 고정 지출 =================
  function daysInMonth(y, m) { return new Date(y, m, 0).getDate(); }
  function fixedDue(f, y, m) { return y + '-' + pad(m) + '-' + pad(Math.min(f.day || 1, daysInMonth(y, m))); }
  function fixedSuggestions() {
    var now = new Date(), y = now.getFullYear(), m = now.getMonth() + 1, ym = y + '-' + pad(m), t = today();
    var out = [];
    DB.fixed.forEach(function (f) {
      if (!f.active || f.suggest === false || !f.amount || !f.day || f.last === ym) return;
      var due = fixedDue(f, y, m);
      if (t < due || (f.since && f.since > due)) return;
      out.push(makeFixedItem(f, ym, due));
    });
    return out;
  }
  function makeFixedItem(f, ym, due) {
    var type = f.type === 'income' ? 'income' : f.type === 'transfer' ? 'transfer' : 'expense';
    var p = { type: type, amount: f.amount, date: due, time: '', inst: '', tail: '', merchant: f.name, hash: 'fixed-' + f.id + '-' + ym, cancel: false, fcur: '', famt: 0 };
    var s = { type: type, amount: f.amount, cancel: false, date: due, time: '', accountId: f.accountId && accById(f.accountId) ? f.accountId : '',
      toAccountId: type === 'transfer' && f.toAccountId && accById(f.toAccountId) ? f.toAccountId : '',
      categoryId: type !== 'transfer' && f.categoryId && catById(f.categoryId) ? f.categoryId : '', memo: f.name, side: 'from' };
    return { id: 'fixed-' + f.id + '-' + ym, local: true, source: 'fixed', fixedId: f.id, ym: ym, sender: type === 'transfer' ? '고정 저축' : '고정 지출', body: f.name + ' ' + won(f.amount) + '원 (매달 ' + f.day + '일)', ts: Date.now(), p: p, s: s, touched: true };
  }
  /** 기간 안에 빠져나가는 고정 지출 (날짜순): [{f, due, done}] */
  function fixedInPeriod(B, types) {
    var out = [], s0 = parseYmd(B.start);
    DB.fixed.forEach(function (f) {
      if (!f.active || !f.day || (types && types.indexOf(f.type || 'expense') < 0)) return;
      for (var k = 0; k < 3; k++) {
        var n = nextYM(s0.getFullYear(), s0.getMonth() + 1, k), due = fixedDue(f, n.y, n.m), ym = n.y + '-' + pad(n.m);
        if (due < B.start || due > B.end || (f.since && f.since > due)) continue;
        var done = (f.last && f.last >= ym) || DB.transactions.some(function (t) { return t.fixedId === f.id && ymOf(t.date) === ym; });
        out.push({ f: f, due: due, done: done });
      }
    });
    return out.sort(function (a, b) { return a.due < b.due ? -1 : a.due > b.due ? 1 : 0; });
  }
  /** 지금 보는 주기: 월급날을 정했으면 이번 월급 주기, 아니면 이번 달 */
  function fixedPeriod() { return payDayOn() ? payPeriodContaining(today()) : viewPeriod(0); }
  function fixedSums(occ) {
    var r = { exp: 0, done: 0, left: 0, save: 0 };
    occ.forEach(function (o) {
      if (o.f.type === 'transfer') { r.save += o.f.amount; return; }
      if ((o.f.type || 'expense') !== 'expense') return;
      r.exp += o.f.amount; if (o.done) r.done += o.f.amount; else r.left += o.f.amount;
    });
    return r;
  }
  function fixedMonthTotal() { var n = 0; DB.fixed.forEach(function (f) { if (f.active && (f.type || 'expense') === 'expense') n += f.amount; }); return n; }
  function fixedSaveTotal() { var n = 0; DB.fixed.forEach(function (f) { if (f.active && f.type === 'transfer') n += f.amount; }); return n; }
  function fixedDoneThisMonth(f) {
    var now = new Date(), ym = now.getFullYear() + '-' + pad(now.getMonth() + 1);
    return f.last === ym;
  }

  // ================= 홈 화면 위젯 (카드 실적) =================
  var lastWidget = '';
  function syncWidget() {
    try {
      var now = new Date(), y = now.getFullYear(), m = now.getMonth() + 1, prev = nextYM(y, m, -1);
      var cards = sortedAccounts().filter(function (a) { return a.group === 'card' && a.perfTarget > 0; }).map(function (a) {
        var used = {};
        used[y + '-' + pad(m)] = Math.round(cardUsage(a.id, y, m));
        used[prev.y + '-' + pad(prev.m)] = Math.round(cardUsage(a.id, prev.y, prev.m));
        return { name: a.name, target: a.perfTarget, used: used };
      });
      var j = JSON.stringify({ cards: cards });
      if (j === lastWidget) return;
      lastWidget = j;
      nativeCall('updateWidget', j);
    } catch (e) { console.error(e); }
  }

  // ================= 보유 주식 화면 =================
  function openStocksSheet() {
    openSheet({
      title: '보유 주식', full: true,
      render: function (api) {
        function draw() {
          var S = stocksSummary();
          var h = '<div class="card net"><span>주식 평가 금액</span><b>' + won(S.evalK) + '원</b>' +
            '<div class="net-sub"><span>원금 <b>' + won(S.buyK) + '</b></span><span>손익 <b class="' + plCls(S.plK) + '">' + (S.plK > 0 ? '+' : '') + won(S.plK) + ' (' + pctText(S.pct) + ')</b></span></div>' +
            '<small class="muted">' + (DB.settings.stockRefreshedAt ? '현재가 ' + esc(DB.settings.stockRefreshedAt) + ' 기준' : '아직 현재가를 받지 않았어요') + (S.noRate ? ' · 환율이 없는 외화 종목은 원화 합계에서 빠져요' : '') + '</small></div>';
          var y0 = new Date().getFullYear(), rp = realizedPL(y0), trades = DB.transactions.filter(function (t) { return t.type === 'trade'; }).sort(txSort);
          if (trades.length) h += '<div class="card"><div class="sec-h"><b>🧾 사고판 기록</b>' + (rp ? '<span>' + y0 + '년 판 손익 <b class="' + plCls(rp) + '">' + (rp > 0 ? '+' : '') + won(rp) + '원</b></span>' : '') + '</div>' +
            '<div class="list">' + trades.slice(0, 5).map(function (t) { return txRowHtml(t); }).join('') + '</div>' + (trades.length > 5 ? '<small class="muted">최근 5건 · 전체는 가계부 내역에서 볼 수 있어요</small>' : '') + '</div>';
          h += '<div class="btn-row"><button class="btn" data-act="refresh">🔄 현재가 받기</button><button class="btn" data-act="add">＋ 종목 추가</button></div>';
          h += '<button class="btn wide" data-act="ocr">📷 증권 앱 캡쳐로 불러오기</button>';
          if (!DB.stocks.length) {
            h += '<div class="empty">아직 보유 주식이 없어요.<br><b>＋ 종목 추가</b>나 <b>캡쳐로 불러오기</b>를 눌러 보세요.<br><small>미래에셋증권 체결 문자가 오면 “자동 인식된 내역”에서 바로 반영할 수도 있어요.</small></div>';
          } else {
            var byAcc = {}, accOrder = [];
            DB.stocks.slice().sort(function (a, b) { return stockValue(b).evalK - stockValue(a).evalK; }).forEach(function (st) {
              var k = st.accountId && accById(st.accountId) ? st.accountId : '';
              if (!byAcc[k]) { byAcc[k] = []; accOrder.push(k); }
              byAcc[k].push(st);
            });
            accOrder.forEach(function (k) {
              var sumK = 0;
              byAcc[k].forEach(function (st) { sumK += stockValue(st).evalK; });
              h += '<div class="card grp"><div class="grp-head"><span>📈 ' + esc(k ? accName(k) : '계좌 미지정') + '</span><span>' + won(sumK) + '</span></div>';
              byAcc[k].forEach(function (st) {
                var v = stockValue(st);
                h += '<button class="stk" data-act="edit" data-id="' + st.id + '"><span class="stk-main"><b>' + esc(st.name || st.code) + '</b>' +
                  '<small>' + esc(st.code || '코드 없음') + ' · ' + fmtNum(st.qty, st.qty % 1 ? 4 : 0).replace(/\.?0+$/, '') + '주 · 평단 ' + fmtCur(st.avg, st.cur) + '</small>' +
                  '<small>' + (v.live ? '현재 ' + fmtCur(v.price, st.cur) + (st.change ? ' <i class="' + plCls(st.change) + '">(' + pctText(st.change) + ')</i>' : '') : '<i class="muted">현재가 없음 (평단으로 계산)</i>') + '</small></span>' +
                  '<span class="stk-r"><b>' + fmtCur(v.evalN, st.cur) + '</b><small class="' + plCls(v.plN) + '">' + (v.plN > 0 ? '+' : '') + fmtCur(v.plN, st.cur) + '</small><small class="' + plCls(v.pct) + '">' + pctText(v.pct) + '</small>' +
                  (st.cur !== 'KRW' ? '<small class="muted">≈ ' + (v.noRate ? '환율 없음' : won(v.evalK) + '원') + '</small>' : '') + '</span></button>';
              });
              h += '</div>';
            });
          }
          h += '<p class="hint">현재가는 네이버·야후의 공개 시세를 API 키 없이 받아와요 (조금 늦을 수 있어요). 종목 코드만 보내고, 가계부 내용은 보내지 않아요.</p>';
          api.body.innerHTML = h;
        }
        delegate(api.body, {
          refresh: function () { refreshPrices(false); },
          add: function () { openStockForm(null); },
          edit: function (t) { var st = DB.stocks.filter(function (x) { return x.id === t.getAttribute('data-id'); })[0]; if (st) openStockForm(st); },
          editTx: function (t) { var tx = DB.transactions.filter(function (x) { return x.id === t.getAttribute('data-id'); })[0]; if (tx) openTxForm(tx); },
          ocr: function () { startOcr('stocks'); }
        });
        api.redraw = draw;
        api.opts.onClose = function () { render(); };
        draw();
      }
    });
  }
  function openStockForm(st) {
    var isNew = !st;
    var invest = sortedAccounts().filter(function (a) { return a.group === 'invest'; });
    var f = st ? Object.assign({}, st) : { code: '', name: '', qty: 0, avg: 0, cur: 'KRW', accountId: (invest[0] || {}).id || '', memo: '' };
    var found = [];
    openSheet({
      title: isNew ? '종목 추가' : '종목 수정', full: true,
      render: function (api) {
        function collect() {
          var b = api.body;
          f.name = $('#s-name', b).value.trim();
          f.code = $('#s-code', b).value.trim().toUpperCase();
          f.qty = num($('#s-qty', b).value);
          f.avg = num($('#s-avg', b).value);
          f.cur = $('#s-cur', b).value;
          f.accountId = $('#s-acc', b).value;
          f.memo = $('#s-memo', b).value.trim();
        }
        function draw() {
          var h = '';
          if (!isNew) h += '<div class="btn-row trade-btns"><button class="btn primary" data-act="sell">📉 팔았어요</button><button class="btn" data-act="buy">📈 더 샀어요</button></div>' +
            '<p class="hint">사고팔 때마다 여기서 수량·단가만 적으면 보유 수량·평균 단가가 바뀌고, 판 돈은 예수금에 들어가요. 아래 칸은 처음 넣거나 바로잡을 때만 고쳐요.</p>';
          h += '<div class="fld"><span>종목 찾기</span><div class="amt-row"><input id="s-q" class="inp" placeholder="이름이나 코드 (예: 삼성전자, 005930, AAPL)"><button class="btn" data-act="find">찾기</button></div>' +
            '<div id="s-res" class="chips" style="margin-top:8px">' + found.map(function (r, i) {
              return '<button class="chip small" data-act="pick" data-i="' + i + '">' + esc(r.name) + ' <small class="muted">' + esc(r.code) + (r.ex ? ' · ' + esc(r.ex) : '') + '</small></button>';
            }).join('') + '</div></div>';
          h += '<div class="row2"><label class="fld"><span>종목 이름</span><input id="s-name" class="inp" value="' + esc(f.name) + '"></label>' +
            '<label class="fld"><span>종목 코드</span><input id="s-code" class="inp" value="' + esc(f.code) + '" placeholder="005930 / AAPL"></label></div>';
          h += '<div class="row2"><label class="fld"><span>보유 수량 (주)</span><input id="s-qty" class="inp" inputmode="decimal" value="' + numStr(f.qty, 4) + '"></label>' +
            '<label class="fld"><span>평균 단가</span><input id="s-avg" class="inp" inputmode="decimal" value="' + numStr(f.avg, 4) + '"></label></div>';
          h += '<div class="row2"><label class="fld"><span>단가 통화</span><select id="s-cur" class="inp">' + curOptions(f.cur, ['USD']) + '</select></label>' +
            '<label class="fld"><span>증권 계좌</span><select id="s-acc" class="inp">' + accOptions(f.accountId, '계좌 미지정') + '</select></label></div>';
          h += '<small class="hint">미국 주식을 원화로 산 평단(토스증권처럼)을 적었다면 단가 통화를 ‘원’으로 두세요. 현재가는 환율로 바꿔서 계산해요.</small>';
          h += '<label class="fld"><span>메모</span><input id="s-memo" class="inp" value="' + esc(f.memo || '') + '"></label>';
          h += '<div class="form-btns">' + (isNew ? '' : '<button class="btn danger-ghost" data-act="del">삭제</button>') + '<button class="btn primary grow" data-act="save">저장</button></div>';
          api.body.innerHTML = h;
          bindNumInput($('#s-qty', api.body), 4);
          bindNumInput($('#s-avg', api.body), 4);
          var q = $('#s-q', api.body);
          q.onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); doFind(); } };
        }
        function doFind() {
          collect();
          var q = $('#s-q', api.body).value.trim();
          if (!q) { toast('찾을 이름이나 코드를 넣어 주세요'); return; }
          $('#s-res', api.body).innerHTML = '<span class="muted">찾는 중…</span>';
          searchStocks(q).then(function (list) {
            found = list.slice(0, 12);
            draw();
            $('#s-q', api.body).value = q;
            if (!found.length) $('#s-res', api.body).innerHTML = '<span class="muted">찾은 종목이 없어요. 코드를 직접 넣어 주세요</span>';
          }).catch(function () {
            $('#s-res', api.body).innerHTML = '<span class="muted">인터넷으로 찾지 못했어요. 이름과 코드를 직접 넣어 주세요</span>';
          });
        }
        delegate(api.body, {
          find: doFind,
          sell: function () { var rec = DB.stocks.filter(function (x) { return x.id === st.id; })[0]; if (rec) { api.close(); openTradeForm(rec, 'sell'); } },
          buy: function () { var rec = DB.stocks.filter(function (x) { return x.id === st.id; })[0]; if (rec) { api.close(); openTradeForm(rec, 'buy'); } },
          pick: function (t) {
            collect();
            var r = found[+t.getAttribute('data-i')];
            if (!r) return;
            f.code = r.code; f.name = r.name; f.rcode = r.rcode || '';
            if (isNew || !f.qty) f.cur = isKrCode(r.code) ? 'KRW' : 'USD';
            if (f.cur !== 'KRW') ensureCurrency(f.cur);
            found = [];
            draw();
          },
          del: function () {
            confirmBox('“' + (st.name || st.code) + '”을(를) 보유 주식에서 지울까요?', '삭제', true).then(function (ok) {
              if (!ok) return;
              DB.stocks = DB.stocks.filter(function (x) { return x.id !== st.id; });
              save(); api.close(); render(); toast('지웠어요');
            });
          },
          save: function () {
            collect();
            if (!f.name && !f.code) { toast('종목 이름이나 코드를 넣어 주세요'); return; }
            if (!(f.qty > 0)) { toast('보유 수량을 넣어 주세요'); return; }
            if (f.cur !== 'KRW') ensureCurrency(f.cur);
            var rec;
            if (isNew) {
              rec = { id: uid(), code: f.code, name: f.name, rcode: f.rcode || '', qty: f.qty, avg: f.avg, cur: f.cur, accountId: f.accountId, price: 0, memo: f.memo };
              DB.stocks.push(rec);
            } else {
              rec = DB.stocks.filter(function (x) { return x.id === st.id; })[0];
              if (!rec) { api.close(); return; }
              if (rec.code !== f.code) { rec.price = 0; rec.pcur = ''; rec.change = 0; }
              Object.assign(rec, { code: f.code, name: f.name, rcode: f.code === st.code ? (rec.rcode || '') : (f.rcode || ''), qty: f.qty, avg: f.avg, cur: f.cur, curFixed: true, accountId: f.accountId, memo: f.memo });
            }
            save(); api.close(); render(); toast('저장했어요');
            var go = function () {
              if (!rec.code) return;
              fetchQuote(rec).then(function (q) {
                rec.price = q.price; rec.pcur = q.cur || rec.cur; rec.change = q.change; rec.priceAt = today() + ' ' + hm(new Date());
                if (DB.stocks.length === 1 || !DB.settings.stockRefreshedAt) DB.settings.stockRefreshedAt = rec.priceAt;
                if (!rec.name && q.name) rec.name = q.name;
                if (rec.pcur !== 'KRW') { ensureCurrency(rec.pcur); return fetchRates(true); }
              }).then(function () { save(); render(); }).catch(function () { /* 인터넷이 안 되면 다음에 */ });
            };
            if (!rec.code && rec.name) fillCodes([rec], function () { save(); go(); }); else go();
          }
        });
        draw();
      }
    });
  }

  // ================= 고정 지출 화면 =================
  function openFixedSheet() {
    openSheet({
      title: '고정 지출', full: true,
      render: function (api) {
        function draw() {
          var list = DB.fixed.slice().sort(function (a, b) { return (a.day || 99) - (b.day || 99); });
          var B = fixedPeriod(), occ = fixedInPeriod(B), S2 = fixedSums(occ), pd = payDayOn();
          var h = '<div class="card net"><span>' + (pd ? '이번 월급 주기 고정 지출' : '이번 달 고정 지출') + ' <small class="muted">' + md(B.start) + ' ~ ' + md(B.end) + '</small></span><b>' + won(S2.exp) + '원</b>' +
            '<div class="net-sub"><span>나감 <b>' + won(S2.done) + '</b></span><span>' + (pd ? '다음 월급(' + md(nextPayDate()) + ') 전까지' : '이번 달') + ' 남음 <b class="exp">' + won(S2.left) + '</b></span>' +
            (S2.save ? '<span>저축·적금 <b>' + won(S2.save) + '</b></span>' : '') + '</div>' +
            (pd ? '<button class="link pd-link" data-act="payDay">💰 월급날 ' + esc(payDayText()) + ' ✏️</button>'
              : '<button class="btn wide" data-act="payDay">💰 월급날 정하기 (다음 월급 전까지로 계산해요)</button>') +
            '<small class="muted">날짜가 되면 “자동 인식된 내역”에 올라와요. 확인하고 <b>등록</b>만 누르면 돼요.</small></div>';
          h += '<div class="btn-row"><button class="btn" data-act="add">＋ 고정 지출 추가</button><button class="btn" data-act="ocr">📷 캡쳐로 불러오기</button></div>';
          if (!list.length) h += '<div class="empty">아직 고정 지출이 없어요.<br><small>월세·관리비·통신비·구독료처럼 매달 나가는 돈을 넣어 두세요.</small></div>';
          else {
            // 이번 주기에 빠지는 것 (날짜순) → 그다음 주기로 넘어가는 것·꺼 둔 것
            var seen = {}, rowsIn = occ.map(function (o) { seen[o.f.id] = 1; return { f: o.f, due: o.due, done: o.done }; });
            var rest = list.filter(function (f) { return !seen[f.id]; }).map(function (f) { return { f: f, due: '', done: false }; });
            var rowHtml = function (r) {
              var f = r.f, done = r.done;
              var dueTxt = r.due ? (+r.due.slice(5, 7)) + '/' + (+r.due.slice(8)) : (f.day ? (f.day >= 31 ? '말일' : f.day + '일') : '-');
              return '<button class="tx" data-act="edit" data-id="' + f.id + '"><span class="tx-ic fx-day">' + dueTxt + '</span>' +
                '<span class="tx-main"><span class="tx-title">' + esc(f.name) + '</span><span class="tx-sub">' + (f.type === 'transfer' ? '저축 · ' + esc(f.accountId ? accName(f.accountId) : '?') + ' → ' + esc(f.toAccountId ? accName(f.toAccountId) : '?') : esc(catLabel(f.categoryId)) + ' · ' + esc(f.accountId ? accName(f.accountId) : '자산 미정')) +
                (f.active ? '' : ' · 꺼 둠') + (r.due && f.day ? ' · 매달 ' + (f.day >= 31 ? '말일' : f.day + '일') : '') + (done ? ' · 냄 ✓' : '') + '</span></span>' +
                '<span class="tx-amt ' + (f.type === 'income' ? 'inc' : f.type === 'transfer' ? 'tr' : 'exp') + '">' + (f.type === 'income' ? '+' : f.type === 'transfer' ? '' : '-') + won(f.amount) + '</span></button>';
            };
            h += '<div class="card list">' + (rowsIn.length ? '<div class="sdate">' + (pd ? '이번 월급 주기 (' + md(B.start) + ' ~ ' + md(B.end) + ')' : '이번 달') + '</div>' : '') + rowsIn.map(rowHtml).join('') +
              (rest.length ? '<div class="sdate">' + (pd ? '다음 월급 뒤에 빠져요 · 꺼 둔 것' : '날짜 없음 · 꺼 둔 것') + '</div>' + rest.map(rowHtml).join('') : '') + '</div>';
          }
          api.body.innerHTML = h;
        }
        delegate(api.body, {
          add: function () { openFixedForm(null); },
          edit: function (t) { var f = DB.fixed.filter(function (x) { return x.id === t.getAttribute('data-id'); })[0]; if (f) openFixedForm(f); },
          ocr: function () { startOcr('fixed'); },
          payDay: function () { openPayDayForm(draw); }
        });
        api.redraw = draw;
        api.opts.onClose = function () { render(); };
        draw();
      }
    });
  }
  function openFixedForm(fx) {
    var isNew = !fx;
    var f = fx ? Object.assign({}, fx) : { name: '', amount: 0, day: 25, type: 'expense', accountId: (accById(DB.settings.lastAcc.expense) && DB.settings.lastAcc.expense) || '', categoryId: '', memo: '', active: true, suggest: true };
    openSheet({
      title: isNew ? '고정 지출 추가' : '고정 지출 수정', full: true,
      render: function (api) {
        function collect() {
          var b = api.body;
          f.name = $('#x-name', b).value.trim();
          f.amount = num($('#x-amt', b).value);
          f.day = parseInt($('#x-day', b).value, 10) || 0;
          f.accountId = $('#x-acc', b).value;
          var xc = $('#x-cat', b); f.categoryId = xc ? xc.value : '';
          var xt = $('#x-to', b); f.toAccountId = xt ? xt.value : '';
          f.memo = $('#x-memo', b).value.trim();
          f.active = $('#x-on', b).checked;
          f.suggest = $('#x-sug', b).checked;
        }
        function draw() {
          var days = '';
          for (var d = 1; d <= 31; d++) days += '<option value="' + d + '"' + (f.day === d ? ' selected' : '') + '>매달 ' + (d === 31 ? '말일 (31일)' : d + '일') + '</option>';
          var h = '<div class="seg wide">' + ['expense', 'transfer', 'income'].map(function (k) {
            return '<button data-act="type" data-v="' + k + '" class="' + (f.type === k ? 'on ' + k : '') + '">' + (k === 'expense' ? '고정 지출' : k === 'transfer' ? '저축·적금' : '고정 수입') + '</button>';
          }).join('') + '</div>';
          if (f.type === 'transfer') h += '<p class="hint">월급통장에서 적금 통장으로 보내는 돈처럼 매달 모으는 돈이에요. 지출이 아니라 <b>이체</b>로 기록돼서 생활비·지출에서 빠지고, 적금 자산에 쌓여요.</p>';
          h += '<label class="fld"><span>이름</span><input id="x-name" class="inp" value="' + esc(f.name) + '" placeholder="예: 넷플릭스, 관리비, 월세"></label>';
          h += '<div class="row2"><label class="fld"><span>금액</span><input id="x-amt" class="inp" inputmode="numeric" value="' + numStr(f.amount) + '"></label>' +
            '<label class="fld"><span>날짜</span><select id="x-day" class="inp">' + days + '</select></label></div>';
          h += '<label class="fld"><span>' + (f.type === 'income' ? '입금 자산' : f.type === 'transfer' ? '보내는 자산 (월급통장 등)' : '결제 자산') + '</span><select id="x-acc" class="inp">' + accOptions(f.accountId, '자산을 골라 주세요') + '</select></label>';
          if (f.type === 'transfer') h += '<label class="fld"><span>받는 자산 (적금·저축 통장)</span><select id="x-to" class="inp">' + accOptions(f.toAccountId, '받는 자산을 골라 주세요') + '</select>' +
            '<small class="hint">적금 통장이 없으면 자산 → ＋에서 종류를 <b>🐷 저축·적금</b>으로 만들어 주세요.</small></label>';
          else h += '<label class="fld"><span>분류</span><select id="x-cat" class="inp">' + catOptions(f.type, f.categoryId) + '</select></label>';
          h += '<label class="fld"><span>메모</span><input id="x-memo" class="inp" value="' + esc(f.memo || '') + '"></label>';
          h += '<label class="chk"><input type="checkbox" id="x-sug"' + (f.suggest !== false ? ' checked' : '') + '> 날짜가 되면 “자동 인식된 내역”에 올려 주기</label>';
          h += '<label class="chk"><input type="checkbox" id="x-on"' + (f.active ? ' checked' : '') + '> 사용하기 (끄면 합계와 제안에서 빠져요)</label>';
          h += '<div class="form-btns">' + (isNew ? '' : '<button class="btn danger-ghost" data-act="del">삭제</button>') + '<button class="btn primary grow" data-act="save">저장</button></div>';
          api.body.innerHTML = h;
          bindNumInput($('#x-amt', api.body), 0);
        }
        delegate(api.body, {
          type: function (t) { collect(); f.type = t.getAttribute('data-v'); f.categoryId = ''; if (!f.name && f.type === 'transfer') f.name = '적금'; draw(); },
          del: function () {
            confirmBox('“' + fx.name + '” 고정 지출을 지울까요?\n(이미 등록한 내역은 그대로 있어요)', '삭제', true).then(function (ok) {
              if (!ok) return;
              DB.fixed = DB.fixed.filter(function (x) { return x.id !== fx.id; });
              localPending = localPending.filter(function (x) { return x.fixedId !== fx.id; });
              save(); loadPending(); api.close(); render(); toast('지웠어요');
            });
          },
          save: function () {
            collect();
            if (!f.name) { toast('이름을 넣어 주세요'); return; }
            if (!(f.amount > 0)) { toast('금액을 넣어 주세요'); return; }
            if (f.type === 'transfer' && (!f.toAccountId || f.toAccountId === f.accountId)) { toast('받는 자산(적금 통장)을 골라 주세요'); return; }
            if (f.type !== 'transfer') f.toAccountId = '';
            if (isNew) DB.fixed.push(Object.assign({ id: uid(), since: today() }, f));
            else { var rec = DB.fixed.filter(function (x) { return x.id === fx.id; })[0]; if (rec) Object.assign(rec, f); }
            localPending = localPending.filter(function (x) { return !(fx && x.fixedId === fx.id); });
            save(); loadPending(); api.close(); render(); toast('저장했어요');
          }
        });
        draw();
      }
    });
  }

  // ================= 보조 화폐 화면 =================
  function openCurrencySheet() {
    openSheet({
      title: '보조 화폐 (외화)', full: true,
      render: function (api) {
        function draw() {
          var h = '<p class="hint">해외 결제, 외화 통장, 미국 주식에 쓸 통화를 추가하세요. 가계부 합계와 예산은 원화로 계산하고, 외화는 환율로 바꿔요.</p>';
          h += '<div class="card">' + (DB.currencies.length ? DB.currencies.map(function (c) {
            var i = curInfo(c.code);
            return '<div class="rule"><span><b>' + esc(c.code) + '</b> ' + esc(i.name) + '<small>' + esc(rateLabel(c.code)) + (c.updated ? ' · ' + esc(c.updated) : '') + '</small></span>' +
              '<span class="btn-inline"><button class="mini" data-act="edit" data-c="' + c.code + '">환율 고치기</button><button class="mini" data-act="del" data-c="' + c.code + '">지우기</button></span></div>';
          }).join('') : '<p class="muted">아직 없어요</p>') + '</div>';
          h += '<div class="btn-row"><button class="btn" data-act="add">＋ 통화 추가</button><button class="btn" data-act="fetch">🔄 환율 새로 받기</button></div>';
          h += '<p class="hint">환율은 공개 환율 정보(open.er-api.com)를 API 키 없이 받아요. 은행 고시 환율과 조금 다를 수 있어서 직접 고칠 수도 있어요.</p>';
          api.body.innerHTML = h;
        }
        delegate(api.body, {
          add: function () {
            var have = {}; DB.currencies.forEach(function (c) { have[c.code] = 1; });
            var list = CUR_PRESETS.filter(function (p) { return !have[p.code]; }).map(function (p) { return { label: p.code + ' ' + p.name, value: p.code }; });
            list.push({ label: '직접 입력 (영문 3글자 코드)', value: '_custom' });
            choiceBox('어떤 통화를 추가할까요?', list).then(function (v) {
              if (!v) return;
              var go = function (code) {
                if (!ensureCurrency(code)) { toast('영문 3글자 통화 코드를 넣어 주세요 (예: USD)'); return; }
                save(); draw();
                fetchRates(true).then(function (n) { draw(); if (!(n > 0) && !curRate(code)) toast('환율을 받지 못했어요. ‘환율 고치기’로 직접 넣어 주세요'); });
              };
              if (v === '_custom') promptBox('통화 코드', '', { placeholder: '예: MYR' }).then(function (c) { if (c) go(c.trim().toUpperCase()); });
              else go(v);
            });
          },
          fetch: function () { fetchRates(false).then(draw); },
          edit: function (t) {
            var code = t.getAttribute('data-c'), u = curUnit(code), r = curRate(code);
            promptBox(code + ' 환율', r ? String(Math.round(r * u * 100) / 100) : '', { hint: u + ' ' + code + ' 가 몇 원인지 적어 주세요', placeholder: '예: 1380.5' }).then(function (v) {
              if (v == null) return;
              var n = num(v);
              if (!(n > 0)) { toast('숫자를 넣어 주세요'); return; }
              var c = ensureCurrency(code);
              c.rate = n / u; c.updated = today() + ' ' + hm(new Date()) + ' (직접)';
              save(); draw(); refreshSuggestions(); render();
            });
          },
          del: function (t) {
            var code = t.getAttribute('data-c');
            var used = DB.accounts.filter(function (a) { return a.currency === code; }).length + DB.transactions.filter(function (x) { return x.cur === code; }).length + DB.stocks.filter(function (x) { return x.cur === code || x.pcur === code; }).length;
            if (used) { confirmBox(code + '를 쓰는 자산·내역·주식이 ' + used + '건 있어서 지울 수 없어요.', '확인'); return; }
            DB.currencies = DB.currencies.filter(function (c) { return c.code !== code; });
            save(); draw();
          }
        });
        api.opts.onClose = function () { render(); };
        draw();
      }
    });
  }

  // ================= 엑셀 내보내기 =================
  function rangeList(range) {
    var list, name;
    if (range === 'month') { var P = viewPeriod(); list = txInRange(P.start, P.end); name = P.key; }
    else if (range === 'year') { var y = new Date().getFullYear(); list = txInRange(y + '-01-01', y + '-12-31'); name = String(y); }
    else { list = DB.transactions.slice(); name = '전체'; }
    list.sort(function (a, b) { return -txSort(a, b); });
    return { list: list, name: name };
  }
  function exportXlsx(range) {
    var R = rangeList(range), list = R.list;
    var W = function (v) { return { v: Math.round(Number(v) || 0), t: 'won' }; };
    var D = function (v) { return { v: Math.round((Number(v) || 0) * 10000) / 10000, t: 'dec' }; };
    var txRows = [['날짜', '시간', '구분', '대분류', '소분류', '금액(원)', '자산', '받는 자산', '내용', '통화', '외화 금액']];
    var catSum = {};
    list.forEach(function (t) {
      var c = catById(t.categoryId), top = c ? (c.parentId ? catById(c.parentId) : c) : null, sub = c && c.parentId ? c : null;
      txRows.push([{ v: t.date, t: 'date' }, t.time || '', TYPE_NAME[t.type] || t.type, top ? top.name : '', sub ? sub.name : '', W(t.amount),
        accName(t.accountId), t.type === 'transfer' ? accName(t.toAccountId) : '', t.memo || '', t.cur || '', t.famt ? D(t.amount < 0 ? -Math.abs(t.famt) : t.famt) : '']);
      if (t.type === 'income' || t.type === 'expense') {
        var key = t.type + '|' + (top ? top.name : '미분류') + '|' + (sub ? sub.name : '');
        catSum[key] = (catSum[key] || 0) + t.amount;
      }
    });
    var catRows = [['구분', '대분류', '소분류', '금액(원)']];
    Object.keys(catSum).sort(function (a, b) { return a.split('|')[0] === b.split('|')[0] ? catSum[b] - catSum[a] : (a < b ? -1 : 1); }).forEach(function (k) {
      var p = k.split('|');
      catRows.push([TYPE_NAME[p[0]], p[1], p[2], W(catSum[k])]);
    });
    var monRows = [['기간', '시작', '끝', '수입', '지출', '수입-지출', '예산', '예산 남음']];
    for (var k = -11; k <= 0; k++) {
      var Pk = viewPeriod(k), inc = 0, exp = 0;
      txInRange(Pk.start, Pk.end).forEach(function (t) { if (t.type === 'income') inc += t.amount; else if (t.type === 'expense') exp += t.amount; });
      var bt = budgetTotal(Pk.key);
      monRows.push([Pk.label, { v: Pk.start, t: 'date' }, { v: Pk.end, t: 'date' }, W(inc), W(exp), W(inc - exp), bt ? W(bt) : '', bt ? W(bt - exp) : '']);
    }
    var bal = computeBalances(), now = new Date();
    var accRows = [['종류', '계좌 종류', '이름', '은행·카드사', '번호', '통화', '잔액', '외화 예수금', '원화 환산', '카드 종류', '결제일', '결제·연결 계좌', '카드 실적 목표', '이번 달 실적', '연 이자율(%)', '갚는 방식', '이자일', '만기일', '자동 인식 단어', '메모', '숨김']];
    sortedAccounts(true).forEach(function (a) {
      var b = bal[a.id] || 0, foreign = a.currency && a.currency !== 'KRW', card = a.group === 'card';
      var LN = isLoan(a) ? loanOf(a) : null;
      accRows.push([groupOf(a.group).name, accType(a) + (parentOf(a) ? ' (' + parentOf(a).name + ' 안)' : ''), a.name, a.inst || '', a.num || '', a.currency || 'KRW', foreign ? D(b) : W(b), fxCash(a).map(function (x) { return fmtCur(x.amt, x.cur); }).join(', '), W(accKrw(a, b)),
        card ? (a.cardKind === 'check' ? '체크' : '신용') : '', card && a.payDay ? a.payDay + '일' : '', card && accById(a.payAccountId) ? accName(a.payAccountId) : '',
        a.perfTarget ? W(a.perfTarget) : '', card ? W(cardUsage(a.id, now.getFullYear(), now.getMonth() + 1)) : '',
        LN && LN.rate ? LN.rate : '', LN ? (REPAY_NAME[LN.repay] || '').replace(/\s*\(.*$/, '') : '', LN && LN.day ? LN.day + '일' : '', LN && LN.maturity ? { v: LN.maturity, t: 'date' } : '',
        a.keys.join(', '), a.memo || '', a.hidden ? '숨김' : '']);
    });
    var P = lifePeriod(0);
    var budRows = [['분류', '매달 예산', P.label + ' 예산', P.label + ' 사용', '남은 금액']];
    var used = {}, usedAll = 0;
    txInRange(P.start, P.end).forEach(function (t) { if (t.type !== 'expense') return; usedAll += t.amount; var top = catTop(t.categoryId); var id = top ? top.id : '_none'; used[id] = (used[id] || 0) + t.amount; });
    budRows.push(['전체', W(DB.budgets.total.base), W(budgetTotal(P.key)), W(usedAll), W(budgetTotal(P.key) - usedAll)]);
    topCats('expense').forEach(function (c) {
      var b = DB.budgets.cats[c.id] || { base: 0 }, bm = budgetCat(c.id, P.key);
      budRows.push([c.name, b.base ? W(b.base) : '', bm ? W(bm) : '', W(used[c.id] || 0), bm ? W(bm - (used[c.id] || 0)) : '']);
    });
    var sheets = [
      { name: '내역', rows: txRows, widths: [11, 7, 6, 11, 11, 12, 14, 14, 26, 6, 10] },
      { name: '분류별 합계', rows: catRows, widths: [8, 14, 14, 14] },
      { name: '월별 합계', rows: monRows, widths: [12, 11, 11, 13, 13, 13, 13, 13] },
      { name: '자산', rows: accRows, widths: [9, 11, 18, 12, 18, 6, 14, 16, 14, 7, 7, 14, 13, 13, 9, 12, 6, 11, 18, 16, 6] },
      { name: '예산', rows: budRows, widths: [14, 13, 14, 14, 13] }
    ];
    if (DB.stocks.length) {
      var stRows = [['증권 계좌', '종목 코드', '종목명', '수량', '평균 단가', '현재가', '단가 통화', '매입 금액', '평가 금액', '손익', '수익률(%)', '평가 금액(원)', '시세 시각']];
      DB.stocks.forEach(function (st) {
        var v = stockValue(st), F = st.cur === 'KRW' ? W : D;
        stRows.push([st.accountId ? accName(st.accountId) : '', st.code || '', st.name || '', D(st.qty), F(st.avg), v.live ? F(v.price) : '', st.cur, F(v.buyN), F(v.evalN), F(v.plN), { v: Math.round(v.pct * 100) / 100, t: 'pct' }, W(v.evalK), st.priceAt || '']);
      });
      sheets.push({ name: '보유 주식', rows: stRows, widths: [14, 9, 18, 8, 11, 11, 7, 13, 13, 12, 9, 14, 15] });
    }
    if (DB.fixed.length) {
      var fxRows = [['이름', '구분', '금액', '매달 날짜', '자산', '분류', '메모', '사용']];
      DB.fixed.forEach(function (f) { fxRows.push([f.name, f.type === 'income' ? '수입' : '지출', W(f.amount), f.day ? (f.day >= 31 ? '말일' : f.day + '일') : '', f.accountId ? accName(f.accountId) : '', catLabel(f.categoryId), f.memo || '', f.active ? '사용' : '꺼 둠']); });
      sheets.push({ name: '고정 지출', rows: fxRows, widths: [18, 6, 12, 9, 14, 16, 16, 6] });
    }
    var parts = window.XLSXLite.build(sheets);
    onceNative('saveFile', function (d) { toast(d.ok ? '엑셀 파일을 저장했어요' : (d.msg || '저장을 취소했어요')); });
    nativeCall('saveZip', JSON.stringify(parts), 'gagyebu-' + R.name + '.xlsx', window.XLSXLite.MIME);
  }

  // ================= 엑셀·CSV 가져오기 =================
  var IMPORT_COLS = {
    date: ['날짜', '일자', '거래일', '거래일자', '거래일시', '이용일', '이용일자', '이용일시', '사용일', '사용일자', '승인일', '승인일자', '승인일시', '결제일', 'date'],
    time: ['시간', '시각', '거래시간', '이용시간', '승인시간', '사용시간', 'time'],
    type: ['구분', '유형', '타입', '수입/지출', '수입지출', '거래구분', '입출금구분', 'type'],
    cat: ['대분류', '분류', '카테고리', '항목', 'category'],
    sub: ['소분류', '세부분류', '하위분류', '세부항목'],
    amount: ['금액', '금액(원)', '거래금액', '이용금액', '결제금액', '승인금액', '사용금액', '원화금액', 'amount'],
    out: ['출금', '출금액', '출금금액', '지출', '지출금액', '찾으신금액', '인출금액'],
    inn: ['입금', '입금액', '입금금액', '수입', '수입금액', '맡기신금액'],
    acc: ['자산', '결제수단', '계좌', '카드', '카드명', '결제수단(자산)', '출금자산', '보내는자산', '계좌명', '자산명'],
    to: ['받는자산', '입금자산', '받는계좌'],
    memo: ['내용', '메모', '적요', '가맹점', '가맹점명', '이용처', '사용처', '거래내용', '내역', '비고', '이용가맹점', '거래처', 'description', 'memo'],
    cur: ['통화'],
    famt: ['외화금액', '외화']
  };
  function normH(s) { return String(s == null ? '' : s).replace(/\s+/g, '').toLowerCase(); }
  function findHeader(rows) {
    for (var i = 0; i < Math.min(rows.length, 15); i++) {
      var map = {};
      (rows[i] || []).forEach(function (h, ci) {
        var n = normH(h);
        if (!n) return;
        Object.keys(IMPORT_COLS).forEach(function (k) {
          if (map[k] == null && IMPORT_COLS[k].some(function (c) { return normH(c) === n; })) map[k] = ci;
        });
      });
      if (map.date != null && (map.amount != null || map.out != null || map.inn != null)) return { row: i, map: map };
    }
    return null;
  }
  function parseDateCell(v) {
    if (typeof v === 'number') {
      if (v > 20000 && v < 80000) return { date: window.XLSXLite.serialToYmd(v), time: v % 1 ? window.XLSXLite.serialToHm(v) : '' };
      if (v >= 19000101 && v <= 21001231) { var s0 = String(Math.floor(v)); return { date: s0.slice(0, 4) + '-' + s0.slice(4, 6) + '-' + s0.slice(6, 8), time: '' }; }
      return null;
    }
    var s = String(v || '').trim(), m, d = null;
    if ((m = s.match(/(\d{4})\s*[.\-\/년]\s*(\d{1,2})\s*[.\-\/월]\s*(\d{1,2})/))) d = m[1] + '-' + pad(+m[2]) + '-' + pad(+m[3]);
    else if ((m = s.match(/^(\d{4})(\d{2})(\d{2})/))) d = m[1] + '-' + m[2] + '-' + m[3];
    else if ((m = s.match(/^(\d{2})[.\-\/](\d{1,2})[.\-\/](\d{1,2})/))) d = '20' + m[1] + '-' + pad(+m[2]) + '-' + pad(+m[3]);
    if (!d || +d.slice(5, 7) < 1 || +d.slice(5, 7) > 12 || +d.slice(8, 10) < 1 || +d.slice(8, 10) > 31) return null;
    var tm = s.match(/(\d{1,2}):(\d{2})/);
    return { date: d, time: tm ? pad(+tm[1]) + ':' + tm[2] : '' };
  }
  function parseAmt(v) {
    if (typeof v === 'number') return v;
    var s = String(v == null ? '' : v).trim();
    if (!s) return NaN;
    var neg = /^\(.*\)$/.test(s) || /^[-−]/.test(s);
    var n = parseFloat(s.replace(/[^\d.]/g, ''));
    return isFinite(n) ? (neg ? -n : n) : NaN;
  }
  function parseTimeCell(v) {
    if (typeof v === 'number' && v < 1) return window.XLSXLite.serialToHm(v);
    var m = String(v || '').match(/(\d{1,2}):(\d{2})/);
    return m ? pad(+m[1]) + ':' + m[2] : '';
  }
  function importType(v) {
    var s = String(v || '');
    if (/이체|송금/.test(s)) return 'transfer';
    if (/수입|입금/.test(s)) return 'income';
    if (/지출|출금|결제|사용|승인/.test(s)) return 'expense';
    return '';
  }
  function guessGroup(name) {
    var s = String(name || '');
    if (/카드|체크/.test(s)) return 'card';
    if (/증권|CMA|투자|주식|ISA|연금|IRP/i.test(s)) return 'invest';
    if (/대출|마이너스|할부금/.test(s)) return 'loan';
    if (/적금|저축|청약|도약|정기\s*예금/.test(s)) return 'saving';
    if (/현금|지갑/.test(s)) return 'cash';
    if (/페이|머니|포인트|상품권/.test(s)) return 'etc';
    return 'bank';
  }
  function findAccByName(name) {
    var k = normKey(name);
    if (!k) return null;
    var exact = DB.accounts.filter(function (a) { return normKey(a.name) === k; })[0];
    if (exact) return exact;
    return DB.accounts.filter(function (a) { return a.keys.some(function (x) { return normKey(x) === k; }); })[0] || null;
  }
  function planImport(sheets) {
    var pick = null;
    var ordered = sheets.filter(function (s) { return s.name === '내역'; }).concat(sheets.filter(function (s) { return s.name !== '내역'; }));
    for (var i = 0; i < ordered.length && !pick; i++) { var hd = findHeader(ordered[i].rows); if (hd) pick = { sheet: ordered[i], hd: hd }; }
    if (!pick) return null;
    var M = pick.hd.map, rows = pick.sheet.rows.slice(pick.hd.row + 1);
    var recs = [], skipped = 0;
    var cell = function (r, k) { return M[k] != null ? r[M[k]] : ''; };
    rows.forEach(function (r) {
      if (!r || !r.some(function (x) { return x !== '' && x != null; })) return;
      var d = parseDateCell(cell(r, 'date'));
      if (!d) { skipped++; return; }
      var type = importType(cell(r, 'type')), amt = NaN;
      if (M.amount != null) amt = parseAmt(cell(r, 'amount'));
      if (!isFinite(amt) || amt === 0) {
        var o = parseAmt(cell(r, 'out')), n = parseAmt(cell(r, 'inn'));
        if (o > 0) { amt = o; type = type || 'expense'; } else if (n > 0) { amt = n; type = type || 'income'; }
      }
      if (!isFinite(amt) || amt === 0) { skipped++; return; }
      if (!type) type = 'expense';
      var top = String(cell(r, 'cat') || '').trim(), sub = String(cell(r, 'sub') || '').trim();
      if (top && !sub) { var sp = top.split(/\s*(?:>|\/|·|-)\s*/); if (sp.length > 1) { top = sp[0]; sub = sp.slice(1).join(' '); } }
      recs.push({
        date: d.date, time: M.time != null ? parseTimeCell(cell(r, 'time')) || d.time : d.time, type: type, amount: Math.round(amt),
        top: top, sub: sub, acc: String(cell(r, 'acc') || '').trim(), to: String(cell(r, 'to') || '').trim(), memo: String(cell(r, 'memo') || '').trim(),
        cur: String(cell(r, 'cur') || '').trim().toUpperCase(), famt: parseAmt(cell(r, 'famt'))
      });
    });
    // 새로 만들 자산·분류, 중복
    var newAcc = {}, newCat = {}, have = {};
    DB.transactions.forEach(function (t) { have[t.date + '|' + t.type + '|' + Math.abs(Math.round(t.amount)) + '|' + normKey(t.memo)] = 1; });
    recs.forEach(function (x) {
      [x.acc, x.type === 'transfer' ? x.to : ''].forEach(function (nm) { if (nm && !findAccByName(nm)) newAcc[nm] = guessGroup(nm); });
      if (x.type !== 'transfer' && x.top) {
        var t = topCats(x.type).filter(function (c) { return c.name === x.top; })[0];
        if (!t) newCat[x.type + '|' + x.top + '|'] = 1;
        if (x.sub && !(t && subCats(t.id).some(function (c) { return c.name === x.sub; }))) newCat[x.type + '|' + x.top + '|' + x.sub] = 1;
      }
      x.dup = !!have[x.date + '|' + x.type + '|' + Math.abs(x.amount) + '|' + normKey(x.memo)];
    });
    return { sheet: pick.sheet.name, recs: recs, skipped: skipped, newAcc: newAcc, newCat: Object.keys(newCat), noAcc: recs.filter(function (x) { return !x.acc; }).length };
  }
  function importFlow() {
    if (typeof Native.openDataFile !== 'function') { toast('앱을 새 버전으로 업데이트해 주세요'); return; }
    onceNative('openData', function (d) {
      if (!d.ok) { if (d.msg) toast(d.msg); return; }
      var r = {};
      try { r = JSON.parse(nativeCall('takeResult', 'data') || '{}'); } catch (e) { r = {}; }
      if (!r.ok) { toast(r.msg || '파일을 읽지 못했어요'); return; }
      var sheets;
      try { sheets = r.kind === 'zip' ? window.XLSXLite.read(r.parts) : [{ name: 'CSV', rows: window.XLSXLite.parseCsv(r.text) }]; }
      catch (e) { toast(e.message || '엑셀 파일을 읽지 못했어요'); return; }
      var plan = planImport(sheets);
      if (!plan || !plan.recs.length) { toast('날짜와 금액이 있는 표를 찾지 못했어요. 첫 줄에 “날짜”, “금액” 같은 제목이 있어야 해요'); return; }
      openImportPreview(plan, r.name || '');
    });
    nativeCall('openDataFile');
  }
  function openImportPreview(plan, fileName) {
    var opt = { skipDup: true, defAcc: (accById(DB.settings.lastAcc.expense) && DB.settings.lastAcc.expense) || (sortedAccounts()[0] || {}).id || '' };
    openSheet({
      title: '가져오기 확인', full: true,
      render: function (api) {
        function draw() {
          var dup = plan.recs.filter(function (x) { return x.dup; }).length;
          var n = plan.recs.length - (opt.skipDup ? dup : 0);
          var h = '<div class="card"><h3>📄 ' + esc(fileName || '파일') + '</h3><p class="muted" style="margin:0">' + esc(plan.sheet) + ' 시트 · 내역 ' + plan.recs.length + '건' +
            (plan.skipped ? ' · 날짜·금액이 없어 뺀 줄 ' + plan.skipped + '개' : '') + '</p></div>';
          if (dup) h += '<label class="chk"><input type="checkbox" id="i-dup"' + (opt.skipDup ? ' checked' : '') + '> 이미 있는 것 같은 ' + dup + '건은 빼기 (같은 날짜·금액·내용)</label>';
          if (plan.noAcc) h += '<label class="fld"><span>자산 칸이 비어 있는 ' + plan.noAcc + '건은 이 자산으로</span><select id="i-acc" class="inp">' + accOptions(opt.defAcc, '자산을 골라 주세요') + '</select></label>';
          var na = Object.keys(plan.newAcc);
          if (na.length) h += '<div class="card"><h3>새로 만들 자산 ' + na.length + '개</h3><p class="muted" style="margin:0">' + na.map(function (k) { return esc(k) + ' (' + groupOf(plan.newAcc[k]).name + ')'; }).join(', ') + '</p></div>';
          if (plan.newCat.length) h += '<div class="card"><h3>새로 만들 분류 ' + plan.newCat.length + '개</h3><p class="muted" style="margin:0">' + plan.newCat.map(function (k) { var p = k.split('|'); return esc(p[1] + (p[2] ? ' · ' + p[2] : '')); }).join(', ') + '</p></div>';
          h += '<div class="card list">' + plan.recs.slice(0, 40).map(function (x) {
            return '<div class="imp-row' + (x.dup && opt.skipDup ? ' off' : '') + '"><span>' + esc(x.date.slice(5)) + '</span><span class="imp-m">' + esc(x.memo || x.top || '') + '<small>' + esc(TYPE_NAME[x.type]) + (x.top ? ' · ' + esc(x.top) + (x.sub ? ' · ' + esc(x.sub) : '') : '') + (x.acc ? ' · ' + esc(x.acc) : '') + '</small></span><b class="' + (x.type === 'income' ? 'inc' : x.type === 'expense' ? 'exp' : '') + '">' + won(x.amount) + '</b></div>';
          }).join('') + (plan.recs.length > 40 ? '<div class="empty small">… 외 ' + (plan.recs.length - 40) + '건</div>' : '') + '</div>';
          h += '<div class="form-btns"><button class="btn primary grow" data-act="go">' + n + '건 가져오기</button></div>';
          api.body.innerHTML = h;
          var cb = $('#i-dup', api.body); if (cb) cb.onchange = function () { opt.skipDup = cb.checked; draw(); };
          var sa = $('#i-acc', api.body); if (sa) sa.onchange = function () { opt.defAcc = sa.value; };
        }
        delegate(api.body, {
          go: function () {
            if (plan.noAcc && !accById(opt.defAcc)) { toast('자산이 비어 있는 내역을 넣을 자산을 골라 주세요'); return; }
            var accMap = {};
            Object.keys(plan.newAcc).forEach(function (nm) {
              var a = { id: uid(), name: nm, group: plan.newAcc[nm], initial: 0, keys: [], perfTarget: 0, hidden: false, order: DB.accounts.length, memo: '', currency: 'KRW', src: 'excel', created: today() };
              DB.accounts.push(a); accMap[nm] = a.id;
            });
            var accId = function (nm) { if (!nm) return opt.defAcc; var a = findAccByName(nm); return a ? a.id : (accMap[nm] || opt.defAcc); };
            var catId = function (kind, top, sub) {
              if (!top) return '';
              var t = topCats(kind).filter(function (c) { return c.name === top; })[0];
              if (!t) { t = { id: uid(), kind: kind, name: top, icon: '📁', parentId: null, order: topCats(kind).length }; DB.categories.push(t); }
              if (!sub) return t.id;
              var s = subCats(t.id).filter(function (c) { return c.name === sub; })[0];
              if (!s) { s = { id: uid(), kind: kind, name: sub, icon: '', parentId: t.id, order: subCats(t.id).length }; DB.categories.push(s); }
              return s.id;
            };
            var batch = 'imp-' + uid(), n = 0;
            plan.recs.forEach(function (x) {
              if (opt.skipDup && x.dup) return;
              var from = accId(x.acc), to = x.type === 'transfer' ? accId(x.to) : '';
              var type = x.type === 'transfer' && (!to || to === from) ? 'expense' : x.type;
              var rec = { id: uid(), type: type, amount: x.amount, date: x.date, time: x.time || '', accountId: from, toAccountId: type === 'transfer' ? to : '',
                categoryId: type === 'transfer' ? '' : catId(type, x.top, x.sub), memo: x.memo, source: 'import', imp: batch, created: Date.now() };
              if (x.cur && x.cur !== 'KRW' && isFinite(x.famt) && x.famt) { ensureCurrency(x.cur); rec.cur = x.cur; rec.famt = Math.abs(x.famt); }
              DB.transactions.push(rec); n++;
            });
            DB.settings.lastImport = { id: batch, n: n, at: today() + ' ' + hm(new Date()) };
            save(true); api.close(); refreshSuggestions(); render();
            toast(n + '건을 가져왔어요');
          }
        });
        draw();
      }
    });
  }

  // ================= 캡쳐 사진 글자 인식 =================
  var ocrWant = null;
  var OCR_KINDS = [{ k: 'budget', label: '💰 예산' }, { k: 'stocks', label: '📈 주식' }, { k: 'accounts', label: '🏦 계좌' }, { k: 'fixed', label: '📌 고정 지출' }];
  function startOcr(kind) {
    if (typeof Native.pickOcrImage !== 'function') { toast('앱을 새 버전으로 업데이트해 주세요'); return; }
    ocrWant = kind || null;
    window.__mockOcrKind = kind;
    nativeCall('pickOcrImage');
  }
  function takeOcr(src) {
    var raw = nativeCall('takeResult', 'ocr') || '';
    if (!raw) return;
    var r = {};
    try { r = JSON.parse(raw); } catch (e) { r = {}; }
    if (!r.ok) { toast(r.msg || '글자를 읽지 못했어요'); return; }
    var kind = src === 'share' ? null : ocrWant;
    ocrWant = null;
    openOcrReview(r, kind);
  }
  var CAT_SYN = {
    '식비': ['식사', '외식', '밥', '음식', '음식점', '식당', '점심', '저녁', '배달', '식료품'],
    '카페': ['커피', '간식', '디저트', '카페·간식', '음료'],
    '마트': ['편의점', '장보기', '생활', '생활비', '생필품', '식재료', '마트·편의점'],
    '의료': ['병원', '약국', '약', '건강', '보험', '보험료', '의료비', '병원비', '의료·건강'],
    '교통': ['교통비', '대중교통', '차량', '주유', '기름', '유류비', '택시', '자동차', '차량유지', '엔진오일'],
    '주거': ['주거비', '주거·통신', '통신', '통신비', '관리비', '월세', '전세', '대출이자', '공과금', '휴대폰', '핸드폰', '인터넷', '전기', '가스', '수도'],
    '쇼핑': ['의류', '패션', '온라인쇼핑', '옷', '미용', '생활용품', '물품'],
    '경조사': ['선물', '경조', '경조사비', '축의금', '부조', '기념일', '경조사·선물'],
    '여가': ['문화', '취미', '여행', '영화', '구독', '문화생활', '문화·여가', 'OTT', '놀이', '여가생활', '운동', '헬스', '스키', '골프', '레저'],
    '기타': ['미분류', '기타지출', '교육', '금융']
  };
  function matchExpenseCat(label) {
    var k = normKey(label);
    if (!k) return '';
    var tops = topCats('expense'), i, j;
    for (i = 0; i < tops.length; i++) if (normKey(tops[i].name) === k) return tops[i].id;
    for (i = 0; i < tops.length; i++) { var subs = subCats(tops[i].id); for (j = 0; j < subs.length; j++) if (normKey(subs[j].name) === k) return tops[i].id; }
    for (i = 0; i < tops.length; i++) { var tn = normKey(tops[i].name).replace(/·/g, ''); if (tn.length >= 2 && (k.indexOf(tn) >= 0 || tn.indexOf(k) >= 0)) return tops[i].id; }
    var best = '';
    Object.keys(CAT_SYN).forEach(function (name) {
      if (best) return;
      if (CAT_SYN[name].some(function (w) { var nw = normKey(w); return k === nw || (nw.length >= 2 && k.indexOf(nw) >= 0); })) {
        var t = tops.filter(function (c) { return c.name === name; })[0];
        if (t) best = t.id;
      }
    });
    return best;
  }
  /** 캡쳐 화면 전체에서 은행·증권사 이름과 계좌번호 찾기 */
  function ocrPageInfo(rows) {
    var text = rows.map(function (r) { return r.text; }).join('\n'), F = window.FinParser;
    var insts = F.findInsts(text.replace(/\n/g, ' '));
    var acct = F.findAcctNo(text);
    // 계좌 종류(ISA·연금…): 계좌번호 줄, 없으면 화면 맨 위에서
    var KW = /ISA|IRP|연금\s*저축|퇴직\s*연금|CMA/i, kw = '';
    rows.some(function (r) { var m = acct && r.text.indexOf(acct) >= 0 && r.text.match(KW); if (m) kw = m[0]; return !!m; });
    if (!kw) rows.slice(0, 6).some(function (r) { var m = r.text.match(KW); if (m) kw = m[0]; return !!m; });
    return { inst: (insts[0] || {}).name || '', kind: (insts[0] || {}).kind || '', acct: acct, kw: kw.replace(/\s+/g, '').toUpperCase(), text: text };
  }
  /** 이 계좌에 등록된 번호가 있는데 화면 번호와 모두 다르면 */
  function numConflict(a, no) {
    var ns = accNums(a);
    return !!no && ns.length > 0 && ns.every(function (n) { return AL.numScore(no, n) < 0; });
  }
  var LOOSE_INST = [
    [/KB|국민/, 'KB국민은행', 'KB국민카드'], [/신한|SOL/, '신한은행', '신한카드'], [/우리|WON/, '우리은행', '우리카드'],
    [/NH|농협/, 'NH농협은행', 'NH농협카드'], [/하나/, '하나은행', '하나카드'], [/IBK|기업/, 'IBK기업은행', ''],
    [/카카오/, '카카오뱅크', ''], [/토스/, '토스뱅크', ''], [/케이\s*뱅크|K\s*뱅크/, '케이뱅크', ''], [/우체국/, '우체국', ''], [/새마을|MG/, '새마을금고', ''],
    [/삼성/, '', '삼성카드'], [/현대/, '', '현대카드'], [/롯데/, '', '롯데카드'], [/BC|비씨/, '', 'BC카드']
  ];
  /** 캡쳐에 적힌 짧은 이름(예: KB국민 ONE통장)으로 은행·카드사 짐작 */
  function looseInst(name) {
    var hit = window.FinParser.findInsts(name || '')[0];
    if (hit) return hit.name;
    var card = /카드|체크/.test(name || '');
    for (var i = 0; i < LOOSE_INST.length; i++) if (LOOSE_INST[i][0].test(name || '')) return (card ? LOOSE_INST[i][2] : LOOSE_INST[i][1]) || '';
    return '';
  }
  /** 캡쳐의 계좌 한 줄 → 가계부 자산 (번호 > 은행 이름 > 비슷한 이름) */
  function matchOcrAccount(x) {
    var inst = looseInst(x.name);
    var kind = /카드|체크/.test(x.name || '') ? 'card' : 'bank';
    var mi = matchAccountInfo({ inst: inst, acct: x.num, tail: x.tail, text: x.name, kind: kind });
    if (mi.id && (mi.num || (inst && mi.sure))) return { id: mi.id, sure: mi.sure || mi.num };
    var k = normKey(x.name).replace(/통장|계좌|입출금|보통예금|예금|적금/g, '');
    var best = '', score = 0, seen = [x.num, x.tail].filter(Boolean);
    DB.accounts.forEach(function (a) {
      // 번호가 다르면 다른 계좌, 카드 화면이 아니면 카드는 빼요
      if (seen.length && accNums(a).length && seen.some(function (sv) { return accNums(a).every(function (n) { return AL.numScore(sv, n) < 0; }); })) return;
      if ((kind === 'card') !== (a.group === 'card')) return;
      if (inst && a.inst && a.inst !== inst) return;
      [a.name].concat(a.keys).forEach(function (cand) {
        var c = normKey(cand), n = 0;
        while (n < c.length && n < k.length && c[n] === k[n]) n++;
        var sc = n >= 2 ? n : 0;
        if (c && k && (k.indexOf(c) >= 0 || c.indexOf(k) >= 0)) sc = Math.max(sc, Math.min(c.length, k.length) + 1);
        if (sc && /카드/.test(x.name) === (a.group === 'card')) sc += 1;
        if (sc > score) { score = sc; best = a.id; }
      });
    });
    if (best) return { id: best, sure: false };
    return { id: mi.id || '', sure: false };
  }
  /** 화면 전체가 한 계좌 것일 때 (주식 잔고, 자동이체 목록) */
  function ocrPageAccount(page, want) {
    if (!page.inst && !page.acct && !(want === 'invest' && page.kw)) return '';
    var mi = page.inst || page.acct ? matchAccountInfo({ inst: page.inst, acct: page.acct, kind: want === 'invest' ? 'invest' : page.kind, text: page.text }) : {};
    var a = accById(mi.id);
    // ISA·연금 계좌 화면: 번호가 맞는 계좌 > 이름에 ISA 가 들어간 계좌 > (없으면 새로 만들게 비워 둬요)
    if (want === 'invest' && page.kw) {
      if (a && a.group === 'invest' && mi.num) return a.id;
      var kw = normKey(page.kw);
      var named = DB.accounts.filter(function (x) { return !x.hidden && x.group === 'invest' && normKey(x.name).indexOf(kw) >= 0 && !numConflict(x, page.acct); });
      if (named.length === 1) return named[0].id;
      if (a && normKey(a.name).indexOf(kw) < 0) return '';
    }
    if (!a) return '';
    if (want === 'invest' && a.group !== 'invest') return '';
    if (want === 'pay' && a.group === 'invest') return '';
    return (mi.sure || mi.num) ? a.id : '';
  }
  function buildOcrItems(kind, rows) {
    var O = window.OcrParse, page = ocrPageInfo(rows);
    if (kind === 'budget') return O.budget(rows).map(function (x) { var tg = x.total ? '_total' : matchExpenseCat(x.label); return { on: !!tg, label: x.label, amount: x.amount, target: tg }; });
    if (kind === 'stocks') return O.stocks(rows).map(function (x) {
      return { on: true, name: x.name, code: x.code, qty: x.qty, avg: x.avg, cur: x.cur, price: x.price || 0, eval: x.eval || 0, cost: x.cost || 0, pl: x.pl || 0, rate: x.rate || 0 };
    });
    if (kind === 'accounts') return O.accounts(rows).map(function (x) {
      var m = x.total ? { id: '', sure: true } : matchOcrAccount(x);
      if (!x.total && (!m.id || !m.sure) && /예수금|주문\s*가능|외화|달러|USD|원화|현금/.test(x.name)) {
        var pa = ocrPageAccount(page, 'invest');
        if (pa) m = { id: pa, sure: true };
      }
      return { on: !x.total && !!m.id, name: x.name, amount: x.amount, cur: x.cur, target: m.id || 'new', unsure: !!m.id && !m.sure, group: guessGroup(x.name), tail: x.tail, num: x.num || '' };
    });
    var defAcc = ocrPageAccount(page, 'pay') || (accById(DB.settings.lastAcc.expense) && DB.settings.lastAcc.expense) || '';
    return O.fixed(rows).map(function (x) {
      var dup = DB.fixed.some(function (f) { return normKey(f.name) === normKey(x.name); });
      var exact = DB.categories.filter(function (c) { return c.kind === 'expense' && normKey(c.name) === normKey(x.name); })[0];
      return { on: !dup, name: x.name, amount: x.amount, day: x.day || 0, categoryId: (exact && exact.id) || dictCategory(x.name, 'expense') || matchExpenseCat(x.name), accountId: defAcc, dup: dup };
    });
  }
  function blankOcrItem(kind) {
    if (kind === 'budget') return { on: true, label: '', amount: 0, target: '' };
    if (kind === 'stocks') return { on: true, name: '', code: '', qty: 0, avg: 0, cur: 'KRW' };
    if (kind === 'accounts') return { on: true, name: '', amount: 0, cur: 'KRW', target: 'new', group: 'bank' };
    return { on: true, name: '', amount: 0, day: 0, categoryId: '', accountId: (accById(DB.settings.lastAcc.expense) && DB.settings.lastAcc.expense) || '' };
  }
  function ocrRowHtml(kind, it, i) {
    var I = function (k) { return ' data-i="' + i + '" data-k="' + k + '"'; };
    var head = '<div class="ocr-row card' + (it.on ? '' : ' off') + '"><div class="ocr-top"><label class="chk small"><input type="checkbox"' + I('on') + (it.on ? ' checked' : '') + '> 넣기</label>' +
      '<button class="icon-btn small" data-act="delRow" data-row="' + i + '" aria-label="줄 지우기">✕</button></div>';
    var h = head;
    if (kind === 'budget') {
      h += (it.label ? '<small class="muted">읽은 이름: ' + esc(it.label) + '</small>' : '') +
        '<div class="row2"><select class="inp"' + I('target') + '><option value="">분류 고르기 (건너뛰기)</option><option value="_total"' + (it.target === '_total' ? ' selected' : '') + '>📊 전체 예산</option>' +
        topCats('expense').map(function (c) { return '<option value="' + c.id + '"' + (c.id === it.target ? ' selected' : '') + '>' + (c.icon || '') + ' ' + esc(c.name) + '</option>'; }).join('') +
        '</select><input class="inp" inputmode="numeric" data-dec="0"' + I('amount') + ' value="' + numStr(it.amount) + '" placeholder="금액"></div>';
    } else if (kind === 'stocks') {
      h += '<div class="row2"><input class="inp"' + I('name') + ' value="' + esc(it.name) + '" placeholder="종목 이름"><input class="inp"' + I('code') + ' value="' + esc(it.code) + '" placeholder="코드 (찾는 중…)"></div>' +
        '<div class="row3"><label><small>수량</small><input class="inp" inputmode="decimal" data-dec="4"' + I('qty') + ' value="' + numStr(it.qty, 4) + '"></label>' +
        '<label><small>평균 단가</small><input class="inp" inputmode="decimal" data-dec="4"' + I('avg') + ' value="' + numStr(it.avg, 4) + '"></label>' +
        '<label><small>통화</small><select class="inp"' + I('cur') + '>' + curOptions(it.cur, ['USD']) + '</select></label></div>';
      var seen = [];
      if (it.price > 0) seen.push('현재가 ' + fmtCur(it.price, it.cur));
      if (it.eval > 0) seen.push('평가 ' + fmtCur(it.eval, it.cur));
      if (it.pl) seen.push('손익 <span class="' + plCls(it.pl) + '">' + (it.pl > 0 ? '+' : '') + fmtCur(it.pl, it.cur) + (it.rate ? ' (' + pctText(it.rate) + ')' : '') + '</span>');
      if (seen.length) h += '<small class="muted">읽은 값: ' + seen.join(' · ') + '</small>';
      if (!(it.qty > 0) && it.eval > 0) h += '<small class="hint pc-note">이 화면에는 수량이 없어요. ' + (it.qGuess > 0 ? '지금 현재가로 계산하면 약 ' + numStr(it.qGuess, 2) + '주예요. ' : '') + '수량을 넣으면 평균 단가는 알아서 계산해요</small>';
      else if (it.qtyHow === 'price') h += '<small class="hint pc-note">수량은 지금 현재가(' + fmtCur(it.qPrice, it.cur) + ')로 짐작했어요. 맞는지 확인해 주세요</small>';
      else if (it.qtyHow === 'had') h += '<small class="hint pc-note">수량은 가계부에 있던 값이에요. 바뀌었으면 고쳐 주세요</small>';
    } else if (kind === 'accounts') {
      h += '<div class="row2"><input class="inp"' + I('name') + ' value="' + esc(it.name) + '" placeholder="이름"><input class="inp" inputmode="decimal" data-dec="2" data-neg="1"' + I('amount') + ' value="' + numStr(it.amount, 2) + '" placeholder="잔액"></div>' +
        (it.num ? '<small class="muted">계좌번호 ' + esc(it.num) + (it.target !== 'new' && accById(it.target) ? ' → ‘' + esc(accDisp(accById(it.target))) + '’' : '') + '</small>' : '') +
        (it.unsure ? '<small class="hint pc-note">같은 은행 계좌가 여러 개예요. 맞는 계좌인지 확인해 주세요</small>' : '') +
        (it.target === 'new' && !it.on ? '<small class="hint pc-note">가계부에 없는 계좌라 새로 만들지 않게 꺼 뒀어요. 내 계좌가 맞으면 ‘넣기’를 켜거나 아래에서 있는 계좌를 골라 주세요</small>' : '') +
        (it.target !== 'new' && accById(it.target) && it.cur && it.cur !== 'KRW' && it.cur !== (accById(it.target).currency || 'KRW') ? '<small class="hint pc-note">' + esc(it.cur) + ' 금액이라 이 계좌의 외화 예수금으로 넣어요</small>' : '') +
        '<div class="row2"><select class="inp"' + I('target') + '><option value="new"' + (it.target === 'new' ? ' selected' : '') + '>＋ 새 자산으로 추가</option>' +
        sortedAccounts(true).map(function (a) { return '<option value="' + a.id + '"' + (a.id === it.target ? ' selected' : '') + '>' + groupOf(a.group).icon + ' ' + esc(accDisp(a)) + (a.currency && a.currency !== 'KRW' ? ' (' + a.currency + ')' : '') + ' 잔액 바꾸기</option>'; }).join('') + '</select>' +
        (it.target === 'new' ? '<select class="inp"' + I('group') + '>' + GROUPS.map(function (g) { return '<option value="' + g.id + '"' + (g.id === it.group ? ' selected' : '') + '>' + g.icon + ' ' + g.name + '</option>'; }).join('') + '</select>' : '<span></span>') + '</div>' +
        (it.target === 'new' ? '<div class="row2"><select class="inp"' + I('cur') + '>' + curOptions(it.cur) + '</select><span></span></div>' : '');
    } else {
      var days = '<option value="0">날짜 모름</option>';
      for (var d = 1; d <= 31; d++) days += '<option value="' + d + '"' + (+it.day === d ? ' selected' : '') + '>매달 ' + (d === 31 ? '말일' : d + '일') + '</option>';
      h += (it.dup ? '<small class="muted">이미 같은 이름의 고정 지출이 있어요</small>' : '') +
        '<div class="row2"><input class="inp"' + I('name') + ' value="' + esc(it.name) + '" placeholder="이름"><input class="inp" inputmode="numeric" data-dec="0"' + I('amount') + ' value="' + numStr(it.amount) + '" placeholder="금액"></div>' +
        '<div class="row2"><select class="inp"' + I('day') + '>' + days + '</select><select class="inp"' + I('categoryId') + '>' + catOptions('expense', it.categoryId) + '</select></div>' +
        '<select class="inp"' + I('accountId') + '>' + accOptions(it.accountId, '결제 자산 (나중에 골라도 돼요)') + '</select>';
    }
    return h + '</div>';
  }
  function openOcrReview(res, kind) {
    var O = window.OcrParse;
    var rows = O.toRows(res.lines && res.lines.length ? res.lines : (res.text || ''));
    if (!rows.length) { toast('사진에서 글자를 찾지 못했어요'); return; }
    var st = { kind: kind || O.guessKind(rows), items: [], opt: { scope: 'base', mode: 'merge', acc: '' } };
    var invest = sortedAccounts().filter(function (a) { return a.group === 'invest'; });
    var page = ocrPageInfo(rows);
    st.page = page;
    st.opt.acc = ocrPageAccount(page, 'invest') || (page.kw ? '_new' : (invest[0] || {}).id || '');
    st.opt.newName = (page.inst ? page.inst + ' ' : '') + (page.kw ? page.kw + (page.inst ? '' : ' 계좌') : (page.inst ? '' : '새 증권 계좌'));
    st.opt.newName = st.opt.newName.trim();
    var P = lifePeriod(0);
    st.items = buildOcrItems(st.kind, rows);
    openSheet({
      title: '캡쳐 확인', full: true,
      render: function (api) {
        function collect() {
          $$('[data-i]', api.body).forEach(function (el) {
            var it = st.items[+el.getAttribute('data-i')], k = el.getAttribute('data-k');
            if (!it || !k) return;
            if (el.type === 'checkbox') it[k] = el.checked;
            else if (el.hasAttribute('data-dec')) it[k] = num(el.value);
            else it[k] = el.value;
          });
          $$('[data-o]', api.body).forEach(function (el) { st.opt[el.getAttribute('data-o')] = el.value; });
        }
        function draw() {
          var h = '<div class="seg small">' + OCR_KINDS.map(function (k) { return '<button data-act="kind" data-v="' + k.k + '" class="' + (st.kind === k.k ? 'on' : '') + '">' + k.label + '</button>'; }).join('') + '</div>';
          h += '<p class="hint">잘못 읽은 곳은 고치고, 필요 없는 줄은 <b>넣기</b> 체크를 빼세요. 아래 버튼을 누르기 전까지는 아무것도 바뀌지 않아요.</p>';
          var pa = st.kind === 'stocks' ? ocrPageAccount(page, 'invest') : st.kind === 'fixed' ? ocrPageAccount(page, 'pay') : '';
          if ((page.inst || page.acct || (st.kind === 'stocks' && page.kw)) && st.kind !== 'budget' && st.kind !== 'accounts') {
            var where = [page.inst, page.kw, page.acct].filter(Boolean).join(' ');
            h += '<p class="hint">🔎 화면에서 찾은 곳: <b>' + esc(where) + '</b>' + (pa ? ' → ‘' + esc(accDisp(accById(pa))) + '’로 골라 뒀어요' :
              st.kind === 'stocks' && page.kw ? ' → 가계부에 이 ' + esc(page.kw) + ' 계좌가 없어서 새 계좌로 넣을게요. 이미 있다면 아래에서 골라 주세요' : ' (맞는 자산이 없어서 직접 골라 주세요)') + '</p>';
          }
          if (res.thumb) h += '<details class="raw"><summary>사진 보기</summary><img class="ocr-img" src="' + res.thumb + '" alt="캡쳐 사진"></details>';
          h += '<details class="raw"><summary>읽은 글자 보기 (' + rows.length + '줄)</summary><pre>' + esc(rows.map(function (r) { return r.text; }).join('\n')) + '</pre></details>';
          if (!st.items.length) h += '<div class="empty small">이 화면에서 ' + OCR_KINDS.filter(function (k) { return k.k === st.kind; })[0].label.slice(3) + ' 정보를 찾지 못했어요.<br>위에서 종류를 바꾸거나 <b>＋ 줄 추가</b>로 직접 넣어 주세요.</div>';
          h += st.items.map(function (it, i) { return ocrRowHtml(st.kind, it, i); }).join('');
          h += '<button class="btn wide" data-act="addRow">＋ 줄 추가</button>';
          var label = '';
          if (st.kind === 'budget') {
            h += '<label class="fld"><span>어떻게 넣을까요?</span><select class="inp" data-o="scope"><option value="base"' + (st.opt.scope === 'base' ? ' selected' : '') + '>매달 예산으로</option><option value="month"' + (st.opt.scope === 'month' ? ' selected' : '') + '>' + P.label + '(' + md(P.start) + '~' + md(P.end) + ')에만</option></select></label>';
            label = '예산에 넣기';
          } else if (st.kind === 'stocks') {
            h += '<div class="row2"><label class="fld"><span>증권 계좌</span><select class="inp" data-o="acc">' + accOptions(st.opt.acc === '_new' ? '' : st.opt.acc, '계좌 미지정') +
              '<option value="_new"' + (st.opt.acc === '_new' ? ' selected' : '') + '>＋ 새 증권 계좌 만들기</option></select></label>' +
              '<label class="fld"><span>넣는 방법</span><select class="inp" data-o="mode"><option value="merge"' + (st.opt.mode === 'merge' ? ' selected' : '') + '>같은 종목은 새 값으로</option><option value="replace"' + (st.opt.mode === 'replace' ? ' selected' : '') + '>이 계좌 목록을 통째로 바꾸기</option></select></label></div>';
            if (st.opt.acc === '_new') h += '<label class="fld"><span>새 계좌 이름</span><input class="inp" data-o="newName" value="' + esc(st.opt.newName || '') + '" placeholder="예: 미래에셋 ISA"></label>';
            label = '보유 주식에 넣기';
          } else if (st.kind === 'accounts') label = '자산에 넣기';
          else label = '고정 지출에 넣기';
          h += '<div class="form-btns"><button class="btn primary grow" data-act="apply">' + label + ' (' + st.items.filter(function (x) { return x.on; }).length + ')</button></div>';
          api.body.innerHTML = h;
          $$('[data-dec]', api.body).forEach(function (el) { bindNumInput(el, +el.getAttribute('data-dec'), el.hasAttribute('data-neg')); });
        }
        api.body.onchange = function (e) {
          var el = e.target;
          if (el.getAttribute('data-k') === 'on' || (st.kind === 'accounts' && el.getAttribute('data-k') === 'target') || el.getAttribute('data-o') === 'acc') {
            collect();
            // 있는 계좌를 고르면 넣기를 켜요
            if (st.kind === 'accounts' && el.getAttribute('data-k') === 'target' && el.value !== 'new' && st.items[+el.getAttribute('data-i')]) st.items[+el.getAttribute('data-i')].on = true;
            draw(); return;
          }
          // 주식: 수량을 넣으면 평균 단가 = 산 돈 ÷ 수량
          if (st.kind === 'stocks' && el.getAttribute('data-k') === 'qty') {
            var it = st.items[+el.getAttribute('data-i')];
            collect();
            if (it && it.cost > 0 && it.qty > 0 && (!(it.avg > 0) || it.avg === it.avgAuto)) {
              it.avg = it.avgAuto = Math.round(it.cost / it.qty * 100) / 100;
              if (it.eval > 0) it.price = Math.round(it.eval / it.qty * 100) / 100;
              it.qtyHow = '';
              draw();
            }
          }
        };
        function lookupCodes() {
          if (st.kind !== 'stocks') return;
          var chain = Promise.resolve();
          st.items.forEach(function (it, i) {
            if (it.code || !it.name) return;
            chain = chain.then(function () {
              return searchStocks(it.name).then(function (list) {
                var hit = list.filter(function (r) { return normKey(r.name) === normKey(it.name); })[0] || list[0];
                if (!hit || it.code) return;
                it.code = hit.code;
                var el = $('[data-i="' + i + '"][data-k="code"]', api.body);
                if (el && !el.value) el.value = hit.code;
              }).catch(function () { /* 직접 넣으면 돼요 */ });
            });
          });
          chain.then(function () {
            $$('[data-k="code"]', api.body).forEach(function (el) { el.placeholder = '코드 (모르면 비워 두세요)'; });
            return guessQtys();
          });
        }
        /** 수량이 없는 화면(목록): 평가금액 ÷ 현재가, 또는 가계부에 있던 수량 */
        function guessQtys() {
          var chain = Promise.resolve(), changed = false;
          // 입력칸에도 바로 써 둬요 (다시 그릴 때 칸 값을 읽어 오니까)
          var put = function (i, k, v) { var el = $('[data-i="' + i + '"][data-k="' + k + '"]', api.body); if (el) el.value = numStr(v, 4); };
          st.items.forEach(function (it, i) {
            if (it.qty > 0 || !(it.eval > 0)) return;
            chain = chain.then(function () {
              var accSel = st.opt.acc && st.opt.acc !== '_new' ? st.opt.acc : undefined;
              var had = findStock(it.code, it.name, accSel) || findStock(it.code, it.name);
              var use = function (q, how, price) {
                var cur = $('[data-i="' + i + '"][data-k="qty"]', api.body);
                if (it.qty > 0 || (cur && num(cur.value) > 0)) return;   // 그사이 직접 넣었으면 그대로
                it.qty = q; it.qtyHow = how; it.qPrice = price || 0;
                put(i, 'qty', q);
                if (it.cost > 0) { it.avg = it.avgAuto = Math.round(it.cost / q * 100) / 100; put(i, 'avg', it.avg); }
                it.price = Math.round(it.eval / q * 100) / 100;
                changed = true;
              };
              var quote = it.code ? fetchQuote({ code: it.code, rcode: it.rcode || '' }) : Promise.reject(new Error('코드 없음'));
              return quote.then(function (qt) {
                if ((qt.cur || 'KRW') !== it.cur || !(qt.price > 0)) throw new Error('통화가 달라요');
                var ratio = it.eval / qt.price, q = Math.round(ratio);
                if (had && had.qty > 0 && Math.abs(it.eval / had.qty - qt.price) / qt.price < 0.08) return use(had.qty, 'had');
                if (q >= 1 && Math.abs(ratio - q) <= 0.25) return use(q, 'price', qt.price);
                it.qGuess = Math.round(ratio * 100) / 100; changed = true;
              }).catch(function () { if (had && had.qty > 0) use(had.qty, 'had'); });
            });
          });
          return chain.then(function () { if (changed && api.body.isConnected) { collect(); draw(); } });
        }
        delegate(api.body, {
          kind: function (t) { st.kind = t.getAttribute('data-v'); st.items = buildOcrItems(st.kind, rows); draw(); lookupCodes(); },
          addRow: function () { collect(); st.items.push(blankOcrItem(st.kind)); draw(); },
          delRow: function (t) { collect(); st.items.splice(+t.getAttribute('data-row'), 1); draw(); },
          apply: function () {
            collect();
            var n = applyOcr(st, P);
            if (n > 0) { api.close(); save(); render(); }
          }
        });
        draw();
        lookupCodes();
      }
    });
  }
  function applyOcr(st, P) {
    var items = st.items.filter(function (x) { return x.on; }), n = 0;
    if (!items.length) { toast('넣을 줄을 골라 주세요'); return 0; }
    if (st.kind === 'budget') {
      items.forEach(function (it) {
        if (!it.target || !(it.amount > 0)) return;
        var b = it.target === '_total' ? DB.budgets.total : (DB.budgets.cats[it.target] = DB.budgets.cats[it.target] || { base: 0, months: {} });
        b.months = b.months || {};
        if (st.opt.scope === 'month') b.months[P.key] = Math.round(it.amount); else b.base = Math.round(it.amount);
        n++;
      });
      if (!n) { toast('분류와 금액을 확인해 주세요'); return 0; }
      toast('예산 ' + n + '개를 넣었어요');
    } else if (st.kind === 'stocks') {
      var noQty = items.filter(function (it) { return (it.name || it.code) && !(it.qty > 0); });
      if (noQty.length) { toast('‘' + (noQty[0].name || noQty[0].code) + '’ 수량을 넣어 주세요'); return 0; }
      if (!items.some(function (it) { return it.name || it.code; })) { toast('종목 이름을 넣어 주세요'); return 0; }
      var acc = st.opt.acc || '', page = st.page || {};
      if (acc === '_new') {
        var na = { id: uid(), name: String(st.opt.newName || '').trim() || '새 증권 계좌', group: 'invest', initial: 0, keys: [], perfTarget: 0, hidden: false, order: DB.accounts.length, memo: '', currency: 'KRW', src: 'capture', created: today(),
          inst: page.kind === 'invest' ? page.inst : '', num: page.acct || '' };
        DB.accounts.push(na);
        acc = na.id;
      } else if (accById(acc)) {
        // 화면의 증권사·계좌번호를 배워 둬요 (다음 캡쳐부터 이 계좌로)
        var aa = accById(acc);
        if (page.acct && !accNums(aa).some(function (x) { return AL.numScore(page.acct, x) >= 2; })) aa.num = (aa.num ? aa.num + ', ' : '') + page.acct;
        if (!aa.inst && page.inst && page.kind === 'invest') aa.inst = page.inst;
      }
      if (st.opt.mode === 'replace') DB.stocks = DB.stocks.filter(function (x) { return (x.accountId || '') !== acc; });
      var added = [], stamp = today() + ' ' + hm(new Date());
      items.forEach(function (it) {
        if ((!it.name && !it.code) || !(it.qty > 0)) return;
        if (it.cur !== 'KRW') ensureCurrency(it.cur);
        var avg = it.avg > 0 ? it.avg : 0;
        // 평균 단가를 안 넣었거나 짐작한 그대로면: 산 돈 ÷ 수량
        if (it.cost > 0 && (!(avg > 0) || avg === it.avgAuto)) avg = Math.round(it.cost / it.qty * 100) / 100;
        var ex = findStock(it.code, it.name, acc);
        if (ex) Object.assign(ex, { qty: it.qty, avg: avg || ex.avg, cur: it.cur, curFixed: true, name: it.name || ex.name, code: it.code || ex.code });
        else { ex = { id: uid(), code: (it.code || '').toUpperCase(), name: it.name, qty: it.qty, avg: avg, cur: it.cur, curFixed: true, accountId: acc, price: 0, memo: '' }; DB.stocks.push(ex); }
        // 캡쳐에 보인 현재가 (인터넷으로 새 값을 받으면 바뀌어요)
        var shown = it.price > 0 ? it.price : (it.eval > 0 ? it.eval / it.qty : 0);
        if (shown > 0) { ex.price = Math.round(shown * 100) / 100; ex.pcur = it.cur; ex.priceAt = stamp; }
        added.push(ex); n++;
      });
      if (!n) { toast('종목과 수량을 확인해 주세요'); return 0; }
      toast('보유 주식 ' + n + '개를 넣었어요');
      fillCodes(added, function () { save(); refreshPrices(true); });
    } else if (st.kind === 'accounts') {
      var bal = computeBalances();
      items.forEach(function (it) {
        if (!it.name && it.target === 'new') return;
        var amt = Number(it.amount) || 0;
        if (it.target === 'new') {
          var g = it.group || 'bank', liab = groupOf(g).liability;
          var cur = it.cur && it.cur !== 'KRW' ? it.cur : 'KRW';
          if (cur !== 'KRW') ensureCurrency(cur);
          DB.accounts.push({ id: uid(), name: it.name, group: g, initial: liab ? -Math.abs(amt) : amt, keys: [], perfTarget: 0, hidden: false, order: DB.accounts.length, memo: '', currency: cur, src: 'capture', created: today(),
            inst: guessInst(it.name, g) || (st.page && instKindFor(g) === st.page.kind ? st.page.inst : ''), num: it.num || it.tail || '', cardKind: g === 'card' ? 'credit' : undefined });
        } else {
          var a = accById(it.target);
          if (!a) return;
          // 원화 계좌에 달러 줄을 넣으면: 외화 예수금으로 (잔액은 그대로)
          if (it.cur && it.cur !== 'KRW' && it.cur !== (a.currency || 'KRW')) {
            a.fx = a.fx && typeof a.fx === 'object' ? a.fx : {};
            a.fx[it.cur] = Math.round(amt * 100) / 100;
            ensureCurrency(it.cur);
            n++;
            return;
          }
          var target = groupOf(a.group).liability ? -Math.abs(amt) : amt;
          a.initial = (Number(a.initial) || 0) + (target - (bal[a.id] || 0));
          // 캡쳐에 보인 번호를 배워 둬요 (다음부터 이 번호는 이 계좌)
          var seenNo = it.num || it.tail;
          if (seenNo && !accNums(a).some(function (n) { return AL.numScore(seenNo, n) >= 2; })) a.num = (a.num ? a.num + ', ' : '') + seenNo;
          if (!a.inst) a.inst = guessInst(it.name, a.group);
        }
        n++;
      });
      if (!n) { toast('이름과 잔액을 확인해 주세요'); return 0; }
      toast('자산 ' + n + '개를 넣었어요');
      refreshSuggestions();
      if (DB.accounts.some(fxNoRate)) fetchRates(true).then(function () { render(); });
    } else {
      items.forEach(function (it) {
        if (!it.name || !(it.amount > 0)) return;
        DB.fixed.push({ id: uid(), name: it.name, amount: Math.round(it.amount), day: +it.day || 0, type: 'expense', accountId: it.accountId || '', categoryId: it.categoryId || '', memo: '', active: true, suggest: true, since: today() });
        n++;
      });
      if (!n) { toast('이름과 금액을 확인해 주세요'); return 0; }
      toast('고정 지출 ' + n + '개를 넣었어요');
      loadPending();
    }
    return n;
  }

  // ================= 시작 =================
  function init() {
    loadDB();
    delegate($('#view'), VIEW_ACTS);
    $$('#nav button').forEach(function (b) { b.onclick = function () { setTab(b.getAttribute('data-tab')); }; });
    $('#view').addEventListener('change', function (e) {
      if (e.target && e.target.classList && e.target.classList.contains('day-pick') && e.target.value) { calSel = e.target.value; render(); }
    });
    $('#qAdd').onclick = quickAdd;
    $('#fab').onclick = function () { openTxForm(null, calSel && calSel !== today() ? { date: calSel, time: '' } : {}); };
    $('#qInput').onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); quickAdd(); } };
    $('#qCam').onclick = function () {
      choiceBox('어떤 화면 캡쳐를 읽을까요?', OCR_KINDS.map(function (k) { return { label: k.label, value: k.k }; })).then(function (k) { if (k) startOcr(k); });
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
      checkLaunch();
      setTimeout(function () { maybeAutoBackup(false); }, 1500);
      setTimeout(autoRefreshQuotes, 2500);
      setTimeout(function () { checkUpdate(false); }, 4000);
      lastAlertJson = null; scheduleAlerts();
    });
    onNative('pause', function () { flushSave(); });
    if (!IS_APP) {
      document.addEventListener('click', function (e) {
        var el = e.target;
        if (el && el.tagName === 'INPUT' && (el.type === 'date' || el.type === 'time') && typeof el.showPicker === 'function') {
          try { el.showPicker(); } catch (x) { /* 이미 열려 있으면 그냥 둬요 */ }
        }
      });
    }
    onNative('ocr', function (d) { if (d.cancel) { ocrWant = null; return; } takeOcr(d.src); });
    onNative('launch', function () { checkLaunch(); });
    onNative('notifPerm', function (d) {
      if (!d.granted) confirmBox('휴대폰 알림이 꺼져 있어서 잔액 부족 알림을 보낼 수 없어요.\n설정에서 ‘알림’을 켜 주세요.', '설정 열기').then(function (ok) { if (ok) nativeCall('openNotifSettings'); });
      render();
    });
    document.addEventListener('visibilitychange', function () { if (document.hidden) flushSave(); });
    window.addEventListener('pagehide', flushSave);
    loadPending();
    render();
    checkLaunch();
    takeOcr('share');
    syncWidget();
    scheduleAlerts();
    setTimeout(function () { maybeAutoBackup(false); }, 2500);
    setTimeout(autoRefreshQuotes, 3500);
    setTimeout(function () { checkUpdate(false); }, 5000);
  }
  /** 위젯을 눌러서 열었으면 그 화면으로 */
  function checkLaunch() {
    var t = nativeCall('takeLaunchTab');
    if (t && ['ledger', 'assets', 'stats', 'settings', 'forecast'].indexOf(t) >= 0) {
      while (closeTopSheet()) { /* 열린 창 닫기 */ }
      setTab(t === 'forecast' ? 'assets' : t);
      if (t === 'forecast') openForecastSheet();
    }
  }
  /** 앱을 열 때 30분마다 한 번 현재가·환율을 조용히 새로 받아요 */
  var lastAutoQuote = 0;
  function autoRefreshQuotes() {
    if (!IS_APP || Date.now() - lastAutoQuote < 30 * 60 * 1000) return;
    lastAutoQuote = Date.now();
    if (DB.stocks.length) refreshPrices(true);
    else if (DB.currencies.length) fetchRates(true);
  }
  try { init(); } catch (e) {
    document.body.innerHTML = '<div style="padding:20px;font-size:15px">앱을 여는 중 오류가 났어요.<br><pre style="white-space:pre-wrap">' + esc(e && e.stack || e) + '</pre></div>';
  }
  window.__app = { get DB() { return DB; }, loadPending: loadPending, render: render, dictCategory: dictCategory, catLabel: catLabel, parseQuick: parseQuick };
})();
