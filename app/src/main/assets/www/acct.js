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

  // ================= 계좌 종류 =================
  /** 자산 종류(group)마다 고를 수 있는 계좌 종류 */
  var ACC_TYPES = {
    bank: ['입출금', '파킹통장', '외화통장'],
    saving: ['자유적금', '정기적금', '적금', '정기예금', '주택청약', '청년도약계좌', '청년희망적금', '연금저축'],
    invest: ['주식 종합', 'ISA', '연금저축', 'IRP', 'CMA'],
    loan: ['신용대출', '주택담보대출', '전세자금대출', '마이너스통장', '학자금대출', '자동차 할부', '보험계약대출']
  };
  // 통장 안 주머니 (토스 나눠모으기, 카카오뱅크 세이프박스·저금통 등): [종류, 자산 종류]
  var POCKET_TYPES = [['나눠모으기', 'saving'], ['세이프박스', 'bank'], ['저금통', 'saving'], ['비상금', 'bank'], ['목표 모으기', 'saving'], ['적금', 'saving']];
  // 같은 은행 안에서 보여 줄 순서
  var TYPE_ORDER = ['입출금', '세이프박스', '비상금', '나눠모으기', '저금통', '목표 모으기', '파킹통장', '외화통장', '자유적금', '정기적금', '적금', '정기예금', '주택청약', '청년도약계좌', '청년희망적금', '연금저축', 'ISA', 'IRP', '주식 종합', 'CMA',
    '전세자금대출', '주택담보대출', '신용대출', '마이너스통장', '학자금대출', '자동차 할부', '보험계약대출'];
  var TYPE_GUESS = [
    [/청약/, '주택청약'], [/도약/, '청년도약계좌'], [/희망\s*적금/, '청년희망적금'],
    [/IRP|퇴직\s*연금/i, 'IRP'], [/ISA/i, 'ISA'], [/CMA/i, 'CMA'], [/연금/, '연금저축'],
    [/마이너스/, '마이너스통장'], [/전세/, '전세자금대출'], [/주택\s*담보|주담대|모기지|보금자리|디딤돌/, '주택담보대출'], [/학자금/, '학자금대출'],
    [/신용\s*대출|직장인\s*대출/, '신용대출'], [/약관|보험\s*계약/, '보험계약대출'], [/자동차|오토\s*론|차\s*할부/, '자동차 할부'],
    [/보통\s*예금|저축\s*예금|자유\s*입출|입출금|월급|급여|생활비/, '입출금'],
    [/자유\s*적금/, '자유적금'], [/정기\s*적금/, '정기적금'], [/적금/, '적금'], [/정기\s*예금|예금/, '정기예금'],
    [/세이프\s*박스/, '세이프박스'], [/저금통/, '저금통'], [/나눠\s*모으기/, '나눠모으기'], [/비상금/, '비상금'],
    [/파킹|모으기|플러스\s*박스/, '파킹통장'], [/외화|달러/, '외화통장'],
    [/종합|위탁|주식/, '주식 종합']
  ];
  /** 이름으로 계좌 종류 짐작 (모르면 '') */
  function guessAccType(name, group) {
    var s = String(name || '');
    for (var i = 0; i < TYPE_GUESS.length; i++) if (TYPE_GUESS[i][0].test(s)) return TYPE_GUESS[i][1];
    if (group === 'bank') return '입출금';
    return '';
  }
  /** 이 계좌 종류가 어느 자산 종류(group)에 들어가는지 */
  function groupOfType(t, cur) {
    if (cur && ACC_TYPES[cur] && ACC_TYPES[cur].indexOf(t) >= 0) return cur;
    var gs = ['bank', 'saving', 'invest', 'loan'];
    for (var i = 0; i < gs.length; i++) if (ACC_TYPES[gs[i]].indexOf(t) >= 0) return gs[i];
    for (var j = 0; j < POCKET_TYPES.length; j++) if (POCKET_TYPES[j][0] === t) return POCKET_TYPES[j][1];
    return cur || '';
  }
  function typeRank(t) { var i = TYPE_ORDER.indexOf(t); return i < 0 ? 50 : i; }

  // ================= 대출 =================
  var HOUSING_LOANS = ['전세자금대출', '주택담보대출'];
  /** 오늘부터 만기까지 남은 달 수 (만기를 모르면 0) */
  function monthsLeft(maturity, today) {
    if (!maturity) return 0;
    var d0 = parseYmd(today), d1 = parseYmd(maturity);
    if (isNaN(d1) || d1 <= d0) return isNaN(d1) ? 0 : 1;
    return Math.max(1, (d1.getFullYear() - d0.getFullYear()) * 12 + (d1.getMonth() - d0.getMonth()));
  }
  /**
   * 이자 내는 날 낼 돈 (대략): 남은 원금 debt, 연 이자율 L.rate(%), 상환 방식 L.repay
   *  interest 매달 이자만 / annuity 원리금 균등 / equal 원금 균등. L.monthly 를 적으면 은행이 알려 준 금액으로 계산해요.
   *  이자일(L.day)을 알면 이자는 실제 일수로: 원금 × 연 이자율 × (전 이자일 ~ 이번 이자일 일수) ÷ 365
   * @param due 어느 이자일 것인지 (없으면 이번 달, 이번 달 냈으면 다음 달)
   * @return {debt, interest, principal, total, months, needMat 만기를 알아야 원금을 계산, exact 은행 금액, days 이자 일수, due}
   */
  function loanPlan(L, debt, today, due) {
    L = L || {};
    var B = Math.max(0, Number(debt) || 0), rate = (Number(L.rate) || 0) / 100, r = rate / 12, m = Math.round(Number(L.monthly) || 0);
    var n = monthsLeft(L.maturity, today), principal = 0, exact = false, days = 0;
    if (L.paidNow && n > 1) n -= 1;   // 이번 달 낸 뒤에는 다음 달 것
    if (L.day > 0 && today) {
      if (!due) {
        var t = parseYmd(today), y = t.getFullYear(), mo = t.getMonth() + 1;
        if (L.paidNow) { var nx = nextYM(y, mo, 1); y = nx.y; mo = nx.m; }
        due = loanDue(L, y, mo);
      }
      var dd = parseYmd(due), pv = nextYM(dd.getFullYear(), dd.getMonth() + 1, -1);
      days = Math.round((dd - parseYmd(loanDue(L, pv.y, pv.m))) / 864e5);
    }
    var interest = days ? Math.round(B * rate * days / 365) : Math.round(B * r);
    var amort = L.repay === 'annuity' || L.repay === 'equal';
    if (amort) {
      if (m > 0) { principal = Math.max(0, m - interest); exact = true; }
      else if (n > 0) {
        // 원리금 균등: 매달 내는 돈은 같고, 그 안의 이자가 일수에 따라 달라져요
        if (L.repay === 'annuity') principal = Math.max(0, (r > 0 ? Math.round(B * r / (1 - Math.pow(1 + r, -n))) : Math.round(B / n)) - interest);
        else principal = Math.round(B / n);
      }
      principal = Math.min(principal, B);
    } else if (m > 0) { interest = m; exact = true; }
    return { debt: B, interest: interest, principal: principal, total: interest + principal, months: n, needMat: amort && !m && !n, exact: exact, days: days, due: due || '' };
  }
  /** 이 달 이자 내는 날 */
  function loanDue(L, y, m) { var d = Math.max(1, Math.min(Number((L || {}).day) || 1, daysInMonth(y, m))); return y + '-' + pad(m) + '-' + pad(d); }

  var api = {
    maskOf: maskOf, numScore: numScore, splitNums: splitNums, shortNum: shortNum,
    autoCut: autoCut, cutDayOf: cutDayOf, payDate: payDate, bizDay: bizDay, cutDate: cutDate, cardCycle: cardCycle, nextCycles: nextCycles, cycleOfUse: cycleOfUse,
    shareIn: shareIn, cycleAmount: cycleAmount, cyclePaid: cyclePaid, cycleText: cycleText,
    addMonths: addMonths, ymd: ymd, parseYmd: parseYmd, addDays: addDays, daysInMonth: daysInMonth,
    ACC_TYPES: ACC_TYPES, POCKET_TYPES: POCKET_TYPES, TYPE_ORDER: TYPE_ORDER, guessAccType: guessAccType, groupOfType: groupOfType, typeRank: typeRank,
    HOUSING_LOANS: HOUSING_LOANS, monthsLeft: monthsLeft, loanPlan: loanPlan, loanDue: loanDue
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.AcctLib = api;
})(this);
