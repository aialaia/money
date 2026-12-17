/* 계좌·카드 계산
 * - 문자에 보이는 계좌·카드 번호(가린 것 포함)와 저장한 번호가 같은지 비교
 * - 신용카드 결제일 → 이용 기간, 결제 금액(할부 포함) 계산
 * 화면과 상관없는 계산만 모아 두어 tests/acct.test.js 로 확인해요.
 */
(function (root) {
  'use strict';

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parseYmd(s) { var p = String(s).split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function addDays(d, n) { var x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() + n); return x; }
  function daysInMonth(y, m) { return new Date(y, m, 0).getDate(); }
  function nextYM(y, m, k) { var t = y * 12 + (m - 1) + k, ny = Math.floor(t / 12); return { y: ny, m: t - ny * 12 + 1 }; }
  /** 한 달씩 더하기 (31일 → 그 달 말일) */
  function addMonths(d, k) {
    var n = nextYM(d.getFullYear(), d.getMonth() + 1, k);
    return new Date(n.y, n.m - 1, Math.min(d.getDate(), daysInMonth(n.y, n.m)));
  }

  // ================= 번호 비교 =================
  /** 숫자와 가린 자리(*)만 남겨요. x, #, ●도 가린 자리로 봐요 */
  function maskOf(s) { return String(s == null ? '' : s).replace(/[xX#•●○]/g, '*').replace(/[^\d*]/g, ''); }
  function groupsOf(s) { return String(s == null ? '' : s).replace(/[xX#•●○]/g, '*').split(/[^\d]+/).filter(function (g) { return g.length >= 3; }); }

  /**
   * 문자에서 본 번호(seen)와 저장한 번호(stored)가 같은 계좌·카드인지.
   * @return 맞는 숫자 개수(2 이상이면 같은 것), 0 = 알 수 없음, -1 = 다른 번호
   */
  function numScore(seen, stored) {
    var a = maskOf(seen), b = maskOf(stored);
    var aVis = a.replace(/\*/g, ''), bVis = b.replace(/\*/g, '');
    if (!aVis || !bVis) return 0;
    var match = 0, bad = false, i, x, y;
    var cmp = function (p, q) { if (p === '*' || q === '*') return; if (p === q) match++; else bad = true; };
    if (a.length <= 6) {
      // 짧은 표시 (카드 끝자리 1234, 1*2*): 자리 그대로 오른쪽 끝을 맞춰요
      for (i = 0; i < Math.min(a.length, b.length); i++) cmp(a.charAt(a.length - 1 - i), b.charAt(b.length - 1 - i));
    } else {
      // 긴 계좌번호: 가린 자리(*) 개수가 실제와 다를 수 있어서, 별표 전까지만 끝과 앞을 맞춰요
      for (i = 0; i < Math.min(a.length, b.length); i++) {
        x = a.charAt(a.length - 1 - i); y = b.charAt(b.length - 1 - i);
        if (x === '*' || y === '*') break;
        cmp(x, y);
      }
      if (/^\d/.test(a) && /^\d/.test(b) && bVis.length >= 8) {
        for (i = 0; i < Math.min(a.length, b.length); i++) {
          x = a.charAt(i); y = b.charAt(i);
          if (x === '*' || y === '*') break;
          cmp(x, y);
        }
      }
    }
    if (!bad && match >= 2) return match;
    // 저장한 번호가 전체 번호인데 다르면 다른 계좌예요
    if (bad && bVis.length > 6) return -1;
    // 일부만 적어 둔 번호(예: 가운데 1234)가 문자에 그대로 보이면 같은 계좌
    var best = 0;
    groupsOf(stored).forEach(function (g) {
      groupsOf(seen).forEach(function (h) { if (h.indexOf(g) >= 0 && g.length > best) best = g.length; });
    });
    if (best) return best;
    return bad ? -1 : 0;
  }
  /** 저장한 번호 칸: "110-123-456789, 5678" 처럼 쉼표로 여러 개 */
  function splitNums(s) { return String(s || '').split(/[,，\/]|\s{2,}/).map(function (x) { return x.trim(); }).filter(function (x) { return maskOf(x).replace(/\*/g, '').length >= 2; }); }
  /** 번호를 짧게: 끝 4자리 */
  function shortNum(s) {
    var first = splitNums(s)[0];
    if (!first) return '';
    var m = maskOf(first);
    return m.length > 4 ? m.slice(-4) : m;
  }

  // ================= 신용카드 결제일·이용 기간 =================
  function payDayOf(a) { return Math.max(0, Math.min(31, parseInt(a && a.payDay, 10) || 0)); }
  function hasCutDay(a) { return a && a.cutDay !== '' && a.cutDay != null && !isNaN(parseInt(a.cutDay, 10)); }
  /** 그 달의 결제일 (주말 조정 전) */
  function payDate(a, y, m) { return new Date(y, m - 1, Math.min(payDayOf(a), daysInMonth(y, m))); }
  /** 토·일이면 다음 월요일 (공휴일은 휴대폰이 몰라서 그대로) */
  function bizDay(d) { var w = d.getDay(); return w === 6 ? addDays(d, 2) : w === 0 ? addDays(d, 1) : d; }
  /**
   * 이용 기간이 끝나는 날(매달 N일, 0 = 말일)을 결제일로 짐작해요.
   * 대부분 카드사: 14일 결제 → 전월 1일~말일, 25일 → 전월 12일~당월 11일, 1일 → 전전월 18일~전월 17일
   */
  function autoCut(payDay) {
    var d = parseInt(payDay, 10) || 0;
    if (d === 14) return 0;
    return d > 14 ? d - 14 : d + 16;
  }
  function cutDayOf(a) { return hasCutDay(a) ? parseInt(a.cutDay, 10) : autoCut(payDayOf(a)); }
  /** 그 결제일에 내는 이용 기간의 마지막 날: 결제일보다 7일 이상 앞선 '매달 N일' */
  function cutDate(a, payNominal) {
    var c = cutDayOf(a);
    var lim = addDays(payNominal, -7), y = lim.getFullYear(), m = lim.getMonth() + 1;
    for (var k = 0; k < 3; k++) {
      var dd = c <= 0 ? daysInMonth(y, m) : Math.min(c, daysInMonth(y, m));
      var E = new Date(y, m - 1, dd);
      if (E <= lim) return E;
      var p = nextYM(y, m, -1); y = p.y; m = p.m;
    }
    return addDays(payNominal, -14);
  }
  /** y년 m월 결제분: {key, pay(실제 빠지는 날), payNominal, start, end} */
  function cardCycle(a, y, m) {
    var P = payDate(a, y, m), pv = nextYM(y, m, -1), Pp = payDate(a, pv.y, pv.m);
    return { key: y + '-' + pad(m), pay: ymd(bizDay(P)), payNominal: ymd(P), start: ymd(addDays(cutDate(a, Pp), 1)), end: ymd(cutDate(a, P)) };
  }
  /** 그 날짜 이후(포함) 첫 결제 (from 부터 n번) */
  function nextCycles(a, from, n) {
    if (!payDayOf(a)) return [];
    var d = parseYmd(from), out = [];
    for (var k = -1; k <= 13 && out.length < (n || 1); k++) {
      var c = nextYM(d.getFullYear(), d.getMonth() + 1, k), cy = cardCycle(a, c.y, c.m);
      if (cy.pay >= from) out.push(cy);
    }
    return out;
  }
  /** 이 날짜에 쓴 돈은 언제 결제되나 */
  function cycleOfUse(a, date) {
    if (!payDayOf(a)) return null;
    var d = parseYmd(date);
    for (var k = 0; k <= 3; k++) {
      var c = nextYM(d.getFullYear(), d.getMonth() + 1, k), cy = cardCycle(a, c.y, c.m);
      if (date >= cy.start && date <= cy.end) return cy;
    }
    return null;
  }

  /**
   * 할부 내역이 그 기간 결제에 얼마나 들어가나.
   * 할부는 산 날부터 한 달씩 나눠 내요 (첫 달에 나머지 원 단위를 더해요)
   */
  function shareIn(t, start, end) {
    var amt = Number(t.amount) || 0, n = Math.max(1, Math.min(36, parseInt(t.months, 10) || 1));
    if (n === 1) return (t.date >= start && t.date <= end) ? amt : 0;
    var abs = Math.abs(amt), per = Math.floor(abs / n), first = abs - per * (n - 1), sign = amt < 0 ? -1 : 1, s = 0;
    var d = parseYmd(t.date);
    for (var k = 0; k < n; k++) {
      var dk = ymd(addMonths(d, k));
      if (dk >= start && dk <= end) s += sign * (k === 0 ? first : per);
    }
    return s;
  }
  /** 그 기간에 이 카드로 쓴 돈 (취소는 빼요) */
  function cycleAmount(cardId, cy, txs) {
    var s = 0;
    (txs || []).forEach(function (t) {
      if (t.type !== 'expense' || t.accountId !== cardId) return;
      s += shareIn(t, cy.start, cy.end);
    });
    return Math.max(0, Math.round(s));
  }
  /** 결제가 끝났는지: 이용 기간이 끝난 뒤 이 카드로 들어온 이체(카드값)가 있으면 */
  function cyclePaid(cardId, cy, txs, todayStr) {
    var from = ymd(addDays(parseYmd(cy.end), 1)), to = ymd(addDays(parseYmd(cy.pay), 3));
    return (txs || []).some(function (t) {
      return t.type === 'transfer' && t.toAccountId === cardId && t.date >= from && t.date <= to && (!todayStr || t.date <= todayStr);
    });
  }
  /** 화면에 보일 이용 기간 설명: "11월 1일 ~ 11월 30일 쓴 돈 → 12월 14일" */
  function cycleText(cy) {
    var md = function (s) { var p = s.split('-'); return (+p[1]) + '월 ' + (+p[2]) + '일'; };
    return md(cy.start) + ' ~ ' + md(cy.end) + ' 쓴 돈 → ' + md(cy.pay) + ' 결제';
  }

  var api = {
    maskOf: maskOf, numScore: numScore, splitNums: splitNums, shortNum: shortNum,
    autoCut: autoCut, cutDayOf: cutDayOf, payDate: payDate, bizDay: bizDay, cutDate: cutDate, cardCycle: cardCycle, nextCycles: nextCycles, cycleOfUse: cycleOfUse,
    shareIn: shareIn, cycleAmount: cycleAmount, cyclePaid: cyclePaid, cycleText: cycleText,
    addMonths: addMonths, ymd: ymd, parseYmd: parseYmd, addDays: addDays, daysInMonth: daysInMonth
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.AcctLib = api;
})(this);
