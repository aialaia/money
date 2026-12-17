/* 화면 캡쳐 사진에서 읽은 글자를 가계부 정보로 바꿔요
 * 안드로이드(ML Kit)가 읽은 글자 줄과 위치를 받아서
 *  1) 같은 높이에 있는 글자를 한 줄(행)로 묶고
 *  2) 예산 / 주식 / 계좌 / 고정 지출 모양에 맞게 금액·이름을 골라냅니다.
 * 앱마다 화면이 달라서 완벽하지 않아요. 그래서 앱에서 꼭 확인·수정 화면을 거쳐요.
 */
(function (root) {
  'use strict';

  // ================= 줄 묶기 =================
  /**
   * @param lines [{t, x0, y0, x1, y1}] 또는 글자(여러 줄)
   * @return [{text, cells:[{t,x0,x1,y0,y1}], y, h}]
   */
  function toRows(lines) {
    if (typeof lines === 'string') {
      return lines.split(/\r?\n/).map(function (s, i) { return { text: s.trim(), cells: [{ t: s.trim(), x0: 0, x1: 0, y0: i * 10, y1: i * 10 + 9 }], y: i * 10, h: 9 }; })
        .filter(function (r) { return r.text; });
    }
    var ls = (lines || []).filter(function (l) { return l && String(l.t || '').trim(); }).map(function (l) {
      return { t: String(l.t).trim(), x0: +l.x0 || 0, x1: +l.x1 || 0, y0: +l.y0 || 0, y1: +l.y1 || 0 };
    });
    var noBox = ls.every(function (l) { return !l.y1 && !l.x1; });
    if (noBox) return toRows(ls.map(function (l) { return l.t; }).join('\n'));
    ls.sort(function (a, b) { return (a.y0 + a.y1) - (b.y0 + b.y1) || a.x0 - b.x0; });
    var rows = [];
    ls.forEach(function (l) {
      var cy = (l.y0 + l.y1) / 2, h = Math.max(1, l.y1 - l.y0);
      var r = rows[rows.length - 1];
      if (r) {
        var overlap = Math.min(r.y1, l.y1) - Math.max(r.y0, l.y0);
        var minH = Math.min(h, r.y1 - r.y0);
        if (overlap > minH * 0.45 || Math.abs(cy - r.cy) < Math.min(h, r.h) * 0.35) {
          r.cells.push(l);
          r.y0 = Math.min(r.y0, l.y0); r.y1 = Math.max(r.y1, l.y1);
          r.cy = (r.y0 + r.y1) / 2;
          return;
        }
      }
      rows.push({ cells: [l], y0: l.y0, y1: l.y1, cy: cy, h: h });
    });
    return rows.map(function (r) {
      r.cells.sort(function (a, b) { return a.x0 - b.x0; });
      return { text: r.cells.map(function (c) { return c.t; }).join(' '), cells: r.cells, y: r.cy, h: r.y1 - r.y0 };
    });
  }

  // ================= 숫자 찾기 =================
  function numOf(s, unit) {
    s = String(s).replace(/\s/g, '');
    var n;
    if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) n = parseFloat(s.replace(/,/g, ''));
    else if (/^\d{1,3}(\.\d{3}){2,}$/.test(s)) n = parseFloat(s.replace(/\./g, ''));        // 쉼표를 마침표로 잘못 읽은 경우
    else if (/^\d{1,3}\.\d{3}$/.test(s) && /원|만|억/.test(unit || '')) n = parseFloat(s.replace(/\./g, ''));
    else n = parseFloat(s.replace(/,/g, ''));
    if (!isFinite(n)) return NaN;
    if (/억/.test(unit || '')) n *= 100000000;
    else if (/만/.test(unit || '')) n *= 10000;
    return n;
  }
  // 날짜·시간·계좌번호처럼 금액이 아닌 숫자는 미리 지워요
  function stripNonMoney(s) {
    return String(s)
      .replace(/[▲△↑]/g, '+').replace(/[▼▽↓]/g, '-')
      .replace(/\d{2,6}-[\d*]{2,6}(-[\d*]{1,8})+|\d*\*+[\d*\-]*/g, ' ')
      .replace(/\d{1,2}:\d{2}(:\d{2})?/g, ' ')
      .replace(/(20\d{2}|\d{2})\s*[.\/-]\s*\d{1,2}\s*[.\/-]\s*\d{1,2}\.?/g, ' ')
      .replace(/(^|[^\d,.])\d{1,2}\s*[\/]\s*\d{1,2}(?![\d,])/g, ' ');
  }
  var TOKEN_RE = /([+\-−–]\s?)?(US\$|\$|₩|￦)?\s?(?<![A-Za-z&\d.,])(\d[\d,.]*\d|\d)\s*(억\s*\d[\d,]*\s*만\s*원?|억\s*원?|만\s*원|만(?![가-힣])|원|주(?![가-힣])|%|개월|일|시|분|년|월|USD|달러|KRW)?/g;
  /** 한 줄의 숫자들: [{v, kind:'won'|'usd'|'qty'|'pct'|'day'|'num'|'skip', neg, i}] */
  function tokens(text) {
    var s = stripNonMoney(text), out = [], m;
    TOKEN_RE.lastIndex = 0;
    while ((m = TOKEN_RE.exec(s))) {
      var sign = m[1] && /[\-−–]/.test(m[1]) ? -1 : 1, cur = m[2] || '', raw = m[3], unit = (m[4] || '').replace(/\s/g, '');
      var v, kind;
      var combo = unit.match(/^억(\d[\d,]*)만원?$/);
      if (combo) { v = numOf(raw) * 100000000 + numOf(combo[1]) * 10000; kind = 'won'; }
      else {
        v = numOf(raw, unit);
        if (unit === '주') kind = 'qty';
        else if (unit === '%') kind = 'pct';
        else if (unit === '일') kind = 'day';
        else if (/^(개월|시|분|년|월)$/.test(unit)) kind = 'skip';
        else if (cur === '$' || cur === 'US$' || unit === 'USD' || unit === '달러') kind = 'usd';
        else if (/원|만|억|KRW/.test(unit) || cur === '₩' || cur === '￦') kind = 'won';
        else kind = 'num';
      }
      if (!isFinite(v)) continue;
      out.push({ v: sign * v, kind: kind, neg: sign < 0, plus: !!(m[1] && /\+/.test(m[1])), i: m.index, raw: m[0] });
    }
    return out;
  }
  /** 금액으로 볼 만한 숫자 (원·달러, 또는 쉼표 있는 큰 숫자) */
  function moneyTokens(text) {
    return tokens(text).filter(function (t) {
      if (t.kind === 'won' || t.kind === 'usd') return true;
      return t.kind === 'num' && (/,/.test(t.raw) || Math.abs(t.v) >= 1000) && Math.abs(t.v) >= 100;
    });
  }

  // ================= 이름(글자) 다듬기 =================
  function clean(s) {
    return stripNonMoney(s)
      .replace(TOKEN_RE, ' ')
      .replace(/[|:：()\[\]{}<>·•,.\-_\/~!?*>›‹<+=#@"'`]+/g, ' ')
      .replace(/\s+/g, ' ').trim();
  }
  function hasName(s) { return (String(s).match(/[가-힣A-Za-z]/g) || []).length >= 2; }

  // ================= 예산 =================
  var BUDGET_TOTAL = /전체|총\s*예산|한\s*달\s*예산|월\s*예산|이번\s*달\s*예산|합계|총합|월간\s*예산/;
  var BUDGET_NOISE = /^(예산|남은|남음|남은\s*금액|잔여|사용|사용\s*금액|지출|초과|목표|한도|이번\s*달|원|금액|설정|편집|저장|추가|카테고리|분류|일|월|주)+$/;
  function budget(rows) {
    var out = [], lastLabel = '';
    rows.forEach(function (r) {
      var txt = r.text;
      var toks = moneyTokens(txt);
      var label = clean(txt).replace(/(예산|목표|한도|사용|지출|남은|남음|잔여|금액|원|매달|매월|이번\s*달)/g, ' ').replace(/\s+/g, ' ').trim();
      if (!toks.length) { if (hasName(label)) lastLabel = label; return; }
      var pick = null;
      var slash = txt.match(/([\d,.]+)\s*(원|만원)?\s*\/\s*([\d,.]+)\s*(만\s*원|원|만)?/);
      if (slash) pick = numOf(slash[3], slash[4] || slash[2] || '');
      if (pick == null || !isFinite(pick)) {
        var lm = txt.match(/(예산|목표|한도)\s*:?\s*([\d,.]+)\s*(만\s*원|원|만)?/);
        if (lm) pick = numOf(lm[2], lm[3] || '');
      }
      if (pick == null || !isFinite(pick)) pick = Math.max.apply(null, toks.map(function (t) { return Math.abs(t.v); }));
      if (!hasName(label)) label = lastLabel;
      lastLabel = '';
      if (!label || BUDGET_NOISE.test(label.replace(/\s/g, ''))) return;
      out.push({ label: label, amount: Math.round(pick), total: BUDGET_TOTAL.test(clean(txt)) });
    });
    return dedupe(out, function (x) { return x.label + '|' + x.amount; });
  }

  // ================= 계좌 =================
  var ACC_TOTAL = /총\s*자산|순\s*자산|자산\s*합계|합계|총액|총\s*잔액|전체\s*자산|내\s*자산|이번\s*달|지출|소비|수입/;
  var ACC_GENERIC = /^(잔액|출금\s*가능|출금\s*가능\s*금액|이체|송금|보내기|가져오기|채우기|원|계좌|통장|입출금|자세히|더보기|숨김|내역|조회|새로고침|받기|충전)+$/;
  function accounts(rows) {
    var out = [];
    var label = function (txt) {
      return clean(txt).replace(/(잔액|출금\s*가능\s*(금액)?|이체|송금|보내기|자세히|더보기|조회|원)(?=\s|$)/g, ' ').replace(/\s+/g, ' ').trim();
    };
    var lastMoney = -1;
    rows.forEach(function (r, i) {
      var toks = moneyTokens(r.text).filter(function (t) { return t.kind === 'won' || t.kind === 'usd' || /,/.test(t.raw); });
      if (!toks.length) return;
      var prevMoney = lastMoney;
      lastMoney = i;
      var name = label(r.text);
      // 이름이 위 줄에 따로 있는 화면 (이름 / 계좌번호 / 금액)
      for (var k = i - 1; (!hasName(name) || ACC_GENERIC.test(name.replace(/\s/g, ''))) && k >= Math.max(0, i - 3); k--) {
        if (moneyTokens(rows[k].text).length) break;
        var cand = label(rows[k].text);
        if (hasName(cand) && !ACC_GENERIC.test(cand.replace(/\s/g, ''))) name = cand;
      }
      if (!hasName(name) || ACC_GENERIC.test(name.replace(/\s/g, ''))) return;
      var t = toks[toks.length - 1];
      // 계좌번호 (가린 것 포함): 이름 위아래 줄에서 찾아요
      var tail = '', num = '';
      var nextFree = rows[i + 1] && !moneyTokens(rows[i + 1].text).length ? i + 1 : i;
      for (var j = Math.max(0, i - 2, prevMoney + 1); j <= nextFree && !num && !ACC_TOTAL.test(name); j++) {
        var am = rows[j].text.match(/\d{2,6}-[\d*]{2,8}(?:-[\d*]{1,8}){0,2}|\d{3,6}\*+\d{2,6}|\*{2,}\s*\d{3,6}/);
        if (am && /\d{2}[^\d]*$/.test(am[0]) && !/^20\d{2}-\d{1,2}-\d{1,2}$/.test(am[0])) {
          num = am[0].replace(/\s/g, '');
          var tm = num.match(/(\d{3,4})$/);
          tail = tm ? tm[1] : '';
        }
      }
      out.push({ name: name.slice(0, 30), amount: t.v, cur: t.kind === 'usd' ? 'USD' : 'KRW', tail: tail, num: num, total: ACC_TOTAL.test(name) });
    });
    return dedupe(out, function (x) { return x.name + '|' + x.amount; });
  }

  // ================= 고정 지출 =================
  function findDay(txt) {
    var m = txt.match(/매\s*(?:월|달)\s*(\d{1,2})\s*일/) || txt.match(/(\d{1,2})\s*일\s*(?:결제|출금|납부|이체|자동|예정|마다)/) ||
      txt.match(/(?:결제|출금|납부|이체)\s*일?\s*:?\s*(\d{1,2})\s*일/) || txt.match(/(?:^|[^\d])(\d{1,2})\s*일(?![가-힣\d])/);
    if (m && +m[1] >= 1 && +m[1] <= 31) return +m[1];
    m = txt.match(/(\d{1,2})\s*월\s*(\d{1,2})\s*일/) || txt.match(/(?:^|[^\d,.])(\d{1,2})\s*[.\/]\s*(\d{1,2})(?![\d,])/);
    if (m && +m[1] >= 1 && +m[1] <= 12 && +m[2] >= 1 && +m[2] <= 31) return +m[2];
    if (/말일/.test(txt)) return 31;
    return 0;
  }
  var FIXED_GENERIC = /^(자동\s*이체|정기\s*결제|구독|고정\s*지출|매달|매월|결제|예정|다음|결제일|출금일|납부일|금액|원|일|해지|관리|변경|전체|합계|총)+$/;
  function fixed(rows) {
    var out = [], lastLabel = '', lastDay = 0, used = -1;
    var label = function (txt) {
      return clean(txt.replace(/매\s*(월|달)\s*\d{1,2}\s*일|\d{1,2}\s*월\s*\d{1,2}\s*일|\d{1,2}\s*일|말일/g, ' '))
        .replace(/(자동\s*이체|정기\s*결제|다음\s*결제(일)?|결제\s*예정(일)?|결제일|출금일|납부일|예정|매달|매월|원)(?=\s|$)/g, ' ').replace(/\s+/g, ' ').trim();
    };
    rows.forEach(function (r, i) {
      var txt = r.text;
      var toks = moneyTokens(txt).filter(function (t) { return t.kind === 'won' || t.kind === 'usd' || /,/.test(t.raw); });
      var name = label(txt), day = findDay(txt);
      if (!toks.length) {
        if (i === used) return;   // 바로 위 항목의 날짜 줄
        if (hasName(name) && !FIXED_GENERIC.test(name.replace(/\s/g, ''))) { lastLabel = name; lastDay = day; }
        else if (day) lastDay = day;
        return;
      }
      if (!hasName(name) || FIXED_GENERIC.test(name.replace(/\s/g, ''))) name = lastLabel;
      if (!day) day = lastDay;
      if (!day && rows[i + 1] && !moneyTokens(rows[i + 1].text).length) { day = findDay(rows[i + 1].text); if (day) used = i + 1; }
      lastLabel = ''; lastDay = 0;
      if (!name || /합계|총\s*금액|이번\s*달\s*총/.test(name)) return;
      var t = toks[toks.length - 1];
      out.push({ name: name.slice(0, 30), amount: Math.abs(Math.round(t.v * (t.kind === 'usd' ? 100 : 1)) / (t.kind === 'usd' ? 100 : 1)), cur: t.kind === 'usd' ? 'USD' : 'KRW', day: day });
    });
    return dedupe(out, function (x) { return x.name + '|' + x.amount; });
  }

  // ================= 주식 =================
  var LABELS = [
    ['qty', /(보유|잔고|주문\s*가능|매도\s*가능)?\s*수량|보유\s*주식\s*수|주식\s*수/],
    ['avg', /평균\s*(매입|구매|매수)?\s*(단가|가격|가)|매입\s*(단가|가)|매수\s*(단가|가)|구매\s*단가|평단가?|1주\s*평균/],
    ['price', /현재\s*(가격|가)|시세|종가|1주\s*가격|현재\s*주가/],
    ['buy', /매입\s*금액|투자\s*원금|원금|매수\s*금액|구매\s*금액|투자\s*금액|총\s*매입/],
    ['eval', /평가\s*금액|평가액|보유\s*금액|총\s*평가|평가(?!\s*손익)/],
    ['pl', /평가\s*손익|손익\s*금액|수익\s*금액|수익금|손익(?!\s*률)/],
    ['rate', /수익률|손익률|등락률/],
    ['name', /종목\s*명?|종목\s*이름/]
  ];
  function labelOf(s) {
    for (var i = 0; i < LABELS.length; i++) if (LABELS[i][1].test(s)) return LABELS[i][0];
    return '';
  }
  var STOCK_GENERIC = /^(국내|해외|국내\s*주식|해외\s*주식|미국\s*주식|주식|전체|보유|보유\s*종목|보유\s*주식|종목|잔고|계좌|총|합계|평가|손익|정렬|최신순|이름순|평가금액순|수익률순|내\s*투자|투자|주문|매수|매도|현금|예수금|원화|달러|더보기|편집|관심|알림|홈|검색|메뉴|자산|오늘|어제|일간|실시간|조회|기준|원|주|증권|계좌\s*선택|주식\s*잔고|잔고\s*조회|거래소|코스피|코스닥|KOSPI|KOSDAQ|NASDAQ|NYSE|AMEX|USD|KRW|원화로\s*보기|달러로\s*보기)$/i;
  // 버튼·메뉴·제목처럼 종목 이름이 아닌 화면 글자 (미래에셋 '보유상품 상세', 'MY ISA' 등)
  var UI_WORD = /^(보유\s*상품|상품|상세|보유\s*상품\s*상세|종목\s*상세|매수\s*정보|매도\s*정보|상품\s*정보|종목\s*정보|계좌\s*정보|입금\s*계좌|출금\s*계좌|보유\s*현황|거래\s*현황|거래\s*내역|상품\s*전체|상품\s*매수|상품\s*매도|매수|매도|정정|취소|정정\s*취소|주문|호가|차트|관심|관심\s*종목|메뉴|홈|잔고|MY|ISA|IRP|연금|X|닫기|확인|분산\s*투자|국내\s*주식|해외\s*주식|ETF|ETN|ELS|DLS|펀드|채권|RP|리츠|발행\s*어음|중개형|신탁형|일임형|전체\s*보기)$/i;
  var UI_TAIL = /(조회|신청|계산|설정|안내|보기|현황|내역)$/;
  function chromeOnly(name) {
    var ws = String(name).split(/\s+/).filter(Boolean);
    return ws.length > 0 && ws.every(function (w) { return UI_WORD.test(w) || UI_TAIL.test(w) || STOCK_GENERIC.test(w); });
  }
  var KIND_TAG = /^(국내\s*|해외\s*)?(주식|ETF|ETN|ELS|DLS|펀드|채권|RP|리츠)$/i;
  var ACCT_NO = /\d{2,6}-[\d*]{2,6}-[\d*]{1,8}/;
  var NOT_STOCK_ROW = /예수금|주문\s*가능\s*(금액|현금)|출금\s*가능|총\s*평가|총\s*매입|총\s*손익|합계|계좌\s*번호|평가\s*금액\s*합계|총\s*자산|순\s*자산|내\s*투자|기준\s*환율|환율/;

  function stockName(txt) {
    var code = '';
    var cm = txt.match(/\(?\b(\d{6})\b\)?/) || txt.match(/\(([A-Z]{1,5}(?:\.[A-Z])?)\)/);
    if (cm) code = cm[1];
    var t = stripNonMoney(txt.replace(/\(\s*\d{6}\s*\)|\(\s*[A-Z]{1,5}(\.[A-Z])?\s*\)/g, ' '));
    // 금액·수량·% 는 지우고, 'KODEX 200' 처럼 이름에 들어 있는 숫자는 남겨요
    tokens(t).reverse().forEach(function (k) {
      if (k.kind === 'num' && !/[,.]/.test(k.raw) && Math.abs(k.v) < 1000 && !k.neg && !k.plus) return;
      t = t.slice(0, k.i) + ' ' + t.slice(k.i + k.raw.length);
    });
    var name = t.replace(/[|:：()\[\]{}<>·•,\-_\/~!?*>›‹<+=#@"'`]+/g, ' ');
    LABELS.forEach(function (l) { name = name.replace(new RegExp(l[1].source, 'g'), ' '); });
    name = name.replace(/(^|\s)(KOSPI|KOSDAQ|NASDAQ|NYSE|AMEX|코스피|코스닥|나스닥|국내|해외|보통주|주식|USD|KRW)(?=\s|$)/gi, ' ')
      .replace(/\s+/g, ' ').trim();
    return { name: name, code: code };
  }
  function isNameRow(r, i, rows) {
    if (NOT_STOCK_ROW.test(r.text) || ACCT_NO.test(r.text)) return false;
    var n = stockName(r.text).name;
    if (!hasName(n) || STOCK_GENERIC.test(n) || chromeOnly(n)) return false;
    // 계좌번호 바로 위 줄은 예금주 이름 (예: 홍길동 / 미래에셋증권 010-…). 종류 표시(주식) 바로 아래 줄은 빼고요
    if (rows && !/\d/.test(r.text) && !(rows[i - 1] && KIND_TAG.test(rows[i - 1].text.trim())) &&
      [1, 2].some(function (d) { return rows[i + d] && ACCT_NO.test(rows[i + d].text); })) return false;
    if (labelOf(r.text) && !moneyTokens(r.text).length && !/\d/.test(n)) {
      // 머리글 줄 (예: '평가금액 수익률')
      var leftover = r.text;
      LABELS.forEach(function (l) { leftover = leftover.replace(new RegExp(l[1].source, 'g'), ' '); });
      if (!hasName(clean(leftover))) return false;
    }
    return true;
  }
  function finishStock(s) {
    var q = s.qty, f = function (x) { return isFinite(x) && x > 0; };
    var close = function (a, b) { return Math.abs(a - b) <= Math.max(2, Math.abs(b) * 0.01); };
    // 산 돈(원금) = 평가금액 − 손익
    var cost = NaN;
    if (f(s.eval) && isFinite(s.pl) && s.pl != null && s.pl !== 0) cost = s.eval - s.pl;
    else if (f(s.eval) && isFinite(s.rate) && s.rate != null && s.rate > -100 && s.rate !== 0) cost = s.eval / (1 + s.rate / 100);
    if (!f(s.avg) && f(s.buy) && f(q)) {
      // 미래에셋처럼 '매입금액' 자리에 1주 값(평균 단가)을 보여 주는 화면도 있어요
      if (f(cost) && q !== 1 && close(s.buy * q, cost) && !close(s.buy, cost)) s.avg = s.buy;
      else s.avg = s.buy / q;
    }
    if (!f(cost) && f(s.buy)) cost = f(s.avg) && f(q) && s.avg === s.buy && q !== 1 ? s.buy * q : s.buy;
    if (!f(s.price) && f(s.eval) && f(q)) s.price = s.eval / q;
    if (!f(q) && f(s.eval) && f(s.price)) q = s.qty = Math.round(s.eval / s.price * 10000) / 10000;
    if (!f(s.avg) && f(s.eval) && isFinite(s.pl) && s.pl !== 0 && f(q)) s.avg = (s.eval - s.pl) / q;
    if (!f(s.avg) && f(s.eval) && isFinite(s.rate) && s.rate > -100 && f(q)) s.avg = s.eval / (1 + s.rate / 100) / q;
    var dec = s.cur === 'USD' ? 100 : 1;
    if (f(s.avg)) s.avg = Math.round(s.avg * dec) / dec;
    if (f(s.price)) s.price = Math.round(s.price * dec) / dec;
    if (!f(cost) && f(s.avg) && f(q)) cost = s.avg * q;
    return { name: s.name, code: s.code || '', qty: f(q) ? q : 0, avg: f(s.avg) ? s.avg : 0, price: f(s.price) ? s.price : 0, cur: s.cur, eval: f(s.eval) ? s.eval : 0,
      cost: f(cost) ? Math.round(cost * dec) / dec : 0, pl: isFinite(s.pl) && s.pl != null ? s.pl : (f(cost) && f(s.eval) ? Math.round((s.eval - cost) * dec) / dec : 0),
      rate: isFinite(s.rate) && s.rate != null ? s.rate : 0 };
  }
  /** 머리글(종목명·수량·평균단가…)이 있는 표 모양 화면 */
  function stocksTable(rows) {
    var hi = -1;
    for (var i = 0; i < rows.length; i++) {
      var kinds = {};
      rows[i].cells.forEach(function (c) {
        // 한 칸에 여러 머리글이 붙어 있으면 따로 봐요
        LABELS.forEach(function (l) { if (l[1].test(c.t)) kinds[l[0]] = 1; });
      });
      if (Object.keys(kinds).length >= 3 && !moneyTokens(rows[i].text).length) { hi = i; break; }
    }
    if (hi < 0) return null;
    var heads = [rows[hi]];
    if (rows[hi + 1] && !moneyTokens(rows[hi + 1].text).length && rows[hi + 1].cells.filter(function (c) { return labelOf(c.t); }).length >= 2) heads.push(rows[hi + 1]);
    var cols = heads.map(function (h) {
      var list = [];
      h.cells.forEach(function (c) {
        // '평가금액 수익률' 처럼 한 줄에 붙은 머리글은 글자 위치로 나눠요
        var parts = c.t.split(/\s{1,}/), pos = 0, len = c.t.length || 1;
        var acc = '', start = 0;
        parts.forEach(function (p, k) {
          var idx = c.t.indexOf(p, pos);
          if (!acc) start = idx;
          acc += (acc ? ' ' : '') + p;
          pos = idx + p.length;
          var lb = labelOf(acc);
          var nextJoin = parts[k + 1] && labelOf(acc + ' ' + parts[k + 1]) === lb && !labelOf(parts[k + 1]);
          if (lb && !nextJoin) {
            var x = c.x0 + (c.x1 - c.x0) * ((start + pos) / 2 / len);
            list.push({ kind: lb, x: x });
            acc = '';
          }
        });
      });
      return list;
    });
    var out = [];
    var n = heads.length;
    var i2 = hi + n;
    while (i2 < rows.length) {
      var group = rows.slice(i2, i2 + n);
      var s = { name: '', code: '', cur: 'KRW' };
      group.forEach(function (r, j) {
        var hc = cols[j] || cols[0];
        r.cells.forEach(function (c) {
          var toks = tokens(c.t).filter(function (t) { return t.kind !== 'skip' && t.kind !== 'day'; });
          var nm = stockName(c.t);
          if (!toks.length || (hasName(nm.name) && !STOCK_GENERIC.test(nm.name))) {
            if (hasName(nm.name) && !s.name) { s.name = nm.name; s.code = nm.code; }
            if (!toks.length) return;
          }
          var len = c.t.length || 1;
          toks.forEach(function (t) {
            var x = c.x0 + (c.x1 - c.x0) * ((t.i + t.raw.length / 2) / len);
            var best = null, bd = 1e9;
            hc.forEach(function (h) { var d = Math.abs(h.x - x); if (d < bd) { bd = d; best = h; } });
            if (!best || best.kind === 'name') return;
            if (t.kind === 'usd') s.cur = 'USD';
            if (best.kind === 'rate' || t.kind === 'pct') { if (s.rate == null) s.rate = t.v; return; }
            if (s[best.kind] == null) s[best.kind] = best.kind === 'pl' ? t.v : Math.abs(t.v);
          });
        });
      });
      if (s.name && !NOT_STOCK_ROW.test(s.name)) out.push(finishStock(s));
      i2 += n;
    }
    return out.filter(function (x) { return x.qty || x.eval; });
  }
  /** 종목마다 카드처럼 보여주는 화면 (토스증권·증권사 앱 '내 주식') */
  function stocksCards(rows) {
    var starts = [];
    rows.forEach(function (r, i) { if (isNameRow(r, i, rows)) starts.push(i); });
    // 종목마다 '주식'·'ETF' 표시가 붙은 화면(미래에셋)은 그 바로 아래 줄만 종목 이름
    var tags = [], tagged = [];
    rows.forEach(function (r, i) { if (KIND_TAG.test(r.text.trim())) { tags.push(i); if (starts.indexOf(i + 1) >= 0) tagged.push(i + 1); } });
    if (tagged.length && tagged.length === tags.length) starts = tagged;
    var out = [];
    starts.forEach(function (st, k) {
      // 이름표 붙은 숫자는 다음 종목 전까지 (상세 화면은 이름과 숫자 사이에 계좌 줄이 끼어 있어요)
      var end = Math.min(k + 1 < starts.length ? starts[k + 1] : rows.length, st + 16);
      for (var e = st + 1; e < end; e++) if (NOT_STOCK_ROW.test(rows[e].text)) { end = e; break; }
      var seg = rows.slice(st, end), near = rows.slice(st, Math.min(end, st + 5));
      var nm = stockName(rows[st].text);
      var s = { name: nm.name, code: nm.code, cur: 'KRW' };
      var joined = stripNonMoney(seg.map(function (r) { return r.text; }).join('\n'));
      if (/\$|USD|달러/.test(joined)) s.cur = 'USD';
      // 이름표가 붙은 숫자
      seg.forEach(function (r) {
        var txt = r.text;
        LABELS.forEach(function (l) {
          if (l[0] === 'name') return;
          var re = new RegExp('(' + l[1].source + ')\\s*:?\\s*([+\\-−]?\\s?(US\\$|\\$|₩)?\\s?\\d[\\d,.]*\\s*(주|원|%|USD)?)');
          var m = txt.match(re);
          if (!m) return;
          var tk = tokens(m[m.length - 3] || m[0]);
          var t = tk[tk.length - 1];
          if (!t) return;
          if (l[0] === 'rate') { if (s.rate == null) s.rate = t.v; return; }
          if (s[l[0]] == null) s[l[0]] = l[0] === 'pl' ? t.v : Math.abs(t.v);
        });
      });
      // 이름표 없는 숫자: 10주 → 수량, +3.2% → 수익률, +12,000원 → 손익, 처음 나온 금액 → 평가금액
      var labeled = function (txt, t) {
        var before = txt.slice(Math.max(0, t.i - 10), t.i);
        return !!labelOf(before);
      };
      near.forEach(function (r) {
        var txt = stripNonMoney(r.text);
        var tk = tokens(r.text);
        tk.forEach(function (t, j) {
          if (labeled(txt, t)) return;
          var money = t.kind === 'won' || t.kind === 'usd' || (t.kind === 'num' && /,|\./.test(t.raw));
          // '6,490원 (19.72%)' 처럼 바로 뒤에 % 가 붙은 금액은 손익 (부호는 % 를 따라요)
          var nx = tk[j + 1], pctNext = money && nx && nx.kind === 'pct' && /^[\s(]*$/.test(txt.slice(t.i + t.raw.length, nx.i).replace(/[+\-−]/g, ''));
          if (t.kind === 'qty') { if (s.qty == null) s.qty = Math.abs(t.v); }
          else if (t.kind === 'pct') { if (s.rate == null) s.rate = t.v; }
          else if (money && pctNext && !t.neg && !t.plus) { if (s.pl == null) s.pl = nx.v < 0 ? -Math.abs(t.v) : Math.abs(t.v); }
          else if (money && (t.neg || t.plus)) { if (s.pl == null) s.pl = t.v; }
          else if (t.kind === 'won' || t.kind === 'usd' || (t.kind === 'num' && /,/.test(t.raw))) { if (s.eval == null) s.eval = Math.abs(t.v); }
        });
      });
      var f = finishStock(s);
      if (f.qty || f.eval || (f.price && f.avg)) out.push(f);
    });
    return out;
  }
  function stocks(rows) {
    var t = stocksTable(rows);
    if (t && t.length) return t;
    return stocksCards(rows);
  }

  function dedupe(list, keyFn) {
    var seen = {};
    return list.filter(function (x) { var k = keyFn(x); if (seen[k]) return false; seen[k] = 1; return true; });
  }

  /** 어떤 화면인지 대충 짐작해요 (처음에 고를 종류 추천용) */
  function guessKind(rows) {
    var txt = rows.map(function (r) { return r.text; }).join('\n');
    var score = {
      stocks: (txt.match(/수익률|평가\s*손익|평균\s*단가|평단|보유\s*수량|현재가|매입\s*금액|보유\s*현황|보유\s*상품|\d\s*주(?![가-힣])/g) || []).length,
      budget: (txt.match(/예산|남은\s*금액|목표|한도/g) || []).length * 2,
      fixed: (txt.match(/자동\s*이체|정기\s*결제|구독|매\s*(월|달)|결제\s*예정|납부일|출금일/g) || []).length * 2,
      accounts: (txt.match(/통장|계좌|잔액|입출금|예금|적금|저축|CMA|은행|뱅크/g) || []).length
    };
    var best = 'accounts', bv = -1;
    Object.keys(score).forEach(function (k) { if (score[k] > bv) { bv = score[k]; best = k; } });
    return best;
  }

  var api = {
    toRows: toRows, tokens: tokens, moneyTokens: moneyTokens, numOf: numOf, clean: clean,
    budget: budget, accounts: accounts, fixed: fixed, stocks: stocks, stocksTable: stocksTable, stocksCards: stocksCards,
    findDay: findDay, guessKind: guessKind, stockName: stockName
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.OcrParse = api;
})(this);
