/* 금융 문자·알림 자동 인식 파서
 * 카드 승인 문자, 은행 입출금 문자, 은행/카카오톡 알림 등에서
 * 금액·날짜·시간·기관·카드번호 뒷자리·가맹점(내용)을 뽑아냅니다.
 * 기관별 정해진 양식에 의존하지 않고, 공통 규칙으로 찾습니다.
 */
(function (root) {
  'use strict';

  // 기관 이름 찾기 (문장에서 가장 먼저 나오는 기관이 보낸 곳)
  var INSTS = [
    { re: /KB\s*국민\s*(카드|체크)|국민\s*카드|KB\s*카드|KB\s*체크/, name: 'KB국민카드', kind: 'card' },
    { re: /신한\s*(카드|체크)|신한\s*\(\s*\d{3,4}\s*\)|신한\d{4}\s*(승인|취소)/, name: '신한카드', kind: 'card' },
    { re: /우리\s*(카드|체크)|우리\s*\(\s*\d{3,4}\s*\)|우리\d{4}\s*(승인|취소)/, name: '우리카드', kind: 'card' },
    { re: /NH\s*농협\s*(카드|체크)|NH\s*(카드|체크)|농협\s*(카드|체크)|NH\d[\d*]{1,4}\s*(승인|취소)/, name: 'NH농협카드', kind: 'card' },
    { re: /삼성\s*(카드|체크)|삼성\s*\(?\d{4}\)?\s*(승인|취소)/, name: '삼성카드', kind: 'card' },
    { re: /현대\s*(카드|체크)/, name: '현대카드', kind: 'card' },
    { re: /롯데\s*(카드|체크)/, name: '롯데카드', kind: 'card' },
    { re: /하나\s*(카드|체크)|하나\s*\(\s*\d{4}\s*\)/, name: '하나카드', kind: 'card' },
    { re: /BC\s*(카드|체크)|비씨\s*카드|BC\s*\(\s*\d/, name: 'BC카드', kind: 'card' },
    { re: /씨티\s*카드/, name: '씨티카드', kind: 'card' },
    { re: /토스\s*뱅크/, name: '토스뱅크', kind: 'bank' },
    { re: /카카오\s*뱅크/, name: '카카오뱅크', kind: 'bank' },
    { re: /케이\s*뱅크/, name: '케이뱅크', kind: 'bank' },
    { re: /미래에셋/, name: '미래에셋증권', kind: 'invest' },
    { re: /KB\s*국민\s*은행|국민\s*은행|\[\s*KB\s*\]|KB\s*스타|KB\s*\d{1,2}\/\d{1,2}/, name: 'KB국민은행', kind: 'bank' },
    { re: /우리\s*은행|\[\s*우리\s*\]|우리\s*WON|우리\s*\d{1,2}\/\d{1,2}/, name: '우리은행', kind: 'bank' },
    { re: /농협|NH\s*(뱅크|은행|올원|스마트)|\[\s*NH\s*\]/, name: 'NH농협은행', kind: 'bank' },
    { re: /신한\s*은행|\[\s*신한\s*\]|신한\s*SOL|신한\s*\d{1,2}\/\d{1,2}/, name: '신한은행', kind: 'bank' },
    { re: /하나\s*은행|\[\s*하나\s*\]/, name: '하나은행', kind: 'bank' },
    { re: /IBK|기업\s*은행/, name: 'IBK기업은행', kind: 'bank' },
    { re: /SC\s*제일|제일\s*은행/, name: 'SC제일은행', kind: 'bank' },
    { re: /새마을\s*금고|MG\s*새마을/, name: '새마을금고', kind: 'bank' },
    { re: /우체국/, name: '우체국', kind: 'bank' },
    { re: /카카오\s*페이/, name: '카카오페이', kind: 'bank' },
    { re: /네이버\s*페이/, name: '네이버페이', kind: 'bank' },
    { re: /토스(?![트뱅])/, name: '토스', kind: 'bank' }
  ];

  var STRIP_WORDS = /(일시불|할부\s*\d*\s*(개월)?|\d+\s*개월|체크\s*카드|신용\s*카드|승인\s*취소|승인|취소|출금|입금|결제|사용|지급|납부|자동\s*이체|이체|잔액|누적|해외|국내|알림|안내|입출금|거래|내역|Web\s*발신|에서|으로|로부터|했어요|했습니다|되었습니다|됐어요|되었어요|하였습니다|완료|님(?=\s|$))/g;

  function firstIndex(text, re) {
    var m = text.match(re);
    return m ? m.index : -1;
  }

  function findInsts(text) {
    var found = [];
    for (var i = 0; i < INSTS.length; i++) {
      var m = text.match(INSTS[i].re);
      if (m) found.push({ name: INSTS[i].name, kind: INSTS[i].kind, index: m.index, order: i });
    }
    found.sort(function (a, b) { return a.index - b.index || a.order - b.order; });
    // 같은 이름 중복 제거
    var seen = {}, out = [];
    found.forEach(function (f) { if (!seen[f.name]) { seen[f.name] = 1; out.push(f); } });
    return out;
  }

  function findTail(text) {
    var m = text.match(/\(\s*(\d{3,4})\s*\)/);
    if (m) return m[1];
    m = text.match(/(?:카드|체크)\s*(\d{4})\s*(?:승인|취소)/);
    if (m) return m[1];
    m = text.match(/(\d\*\d\*)/);
    if (m) return m[1];
    m = text.match(/(?:^|[^\d,])(\d{4})\s*(?:승인|취소)/);
    if (m) return m[1];
    // 계좌번호 끝자리 (가려진 계좌)
    m = text.match(/\d{2,6}[-*]*\*+[-*\d]*?(\d{3,4})(?!\d)/);
    if (m) return m[1];
    m = text.match(/\d{3,6}-\d{2,6}-(\d{3,6})/);
    if (m) return m[1].slice(-4);
    return '';
  }

  function findAmount(flat) {
    var re = /(\d{1,3}(?:,\d{3})+|\d+)(\s*원)?/g;
    var m, cands = [], balance = null;
    while ((m = re.exec(flat))) {
      var s = m[1], i = m.index, after = flat.slice(i + s.length);
      var prevCh = flat.charAt(i - 1), nextCh = flat.charAt(i + s.length);
      var hasWon = !!m[2], hasComma = s.indexOf(',') >= 0;
      var v = parseInt(s.replace(/,/g, ''), 10);
      if (/[\/:*\-]/.test(prevCh) || /[\/:*\-]/.test(nextCh)) continue;
      if (prevCh === '.' && /\d/.test(flat.charAt(i - 2))) continue;
      if (nextCh === '.' && /\d/.test(flat.charAt(i + s.length + 1))) continue;
      var before = flat.slice(Math.max(0, i - 8), i);
      if (/(잔액|누적|한도|잔여|포인트|가능|잔고|총액|합계|적립|잔금)\s*:?\s*$/.test(before)) {
        if (balance === null && /잔액|잔고/.test(before)) balance = v;
        continue;
      }
      if (/^\s*(개월|회|주|%|건|일|시|분|명|매|좌|년|월)/.test(after)) continue;
      if (!hasWon && !hasComma) {
        if (s.length >= 4 && /^\s*(해외)?\s*(승인|취소|\)|님)/.test(after)) continue;
        if (/(카드|체크|NH|KB)\s*$/.test(before)) continue;
        if (prevCh === '(') continue;
        if (s.length >= 6) continue;
        if (v < 100) continue;
        if (/^20\d{2}$/.test(s)) continue;
      }
      cands.push({ v: v, hasWon: hasWon, hasComma: hasComma });
    }
    var pick = null, k;
    for (k = 0; k < cands.length && !pick; k++) if (cands[k].hasWon) pick = cands[k];
    for (k = 0; k < cands.length && !pick; k++) if (cands[k].hasComma) pick = cands[k];
    if (!pick && cands.length) pick = cands[0];
    return { amount: pick ? pick.v : 0, balance: balance };
  }

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  function findDateTime(flat, ts) {
    var rec = new Date(ts || Date.now());
    var y = rec.getFullYear(), mo = 0, d = 0, hh = -1, mi = -1, m;
    m = flat.match(/(20\d{2})\s*[.\/-]\s*(\d{1,2})\s*[.\/-]\s*(\d{1,2})/);
    if (m) { y = +m[1]; mo = +m[2]; d = +m[3]; }
    if (!mo) {
      m = flat.match(/(?:^|[^\d,.])(\d{1,2})\s*[\/.]\s*(\d{1,2})(?![\d,]|\s*원)/);
      if (m && +m[1] >= 1 && +m[1] <= 12 && +m[2] >= 1 && +m[2] <= 31) { mo = +m[1]; d = +m[2]; }
    }
    if (!mo) {
      m = flat.match(/(\d{1,2})\s*월\s*(\d{1,2})\s*일/);
      if (m && +m[1] >= 1 && +m[1] <= 12 && +m[2] >= 1 && +m[2] <= 31) { mo = +m[1]; d = +m[2]; }
    }
    m = flat.match(/(?:^|[^\d])(\d{1,2}):(\d{2})(?::\d{2})?(?!\d)/);
    if (m && +m[1] < 24 && +m[2] < 60) { hh = +m[1]; mi = +m[2]; }
    else {
      m = flat.match(/(\d{1,2})\s*시\s*(\d{1,2})\s*분/);
      if (m && +m[1] < 24 && +m[2] < 60) { hh = +m[1]; mi = +m[2]; }
    }
    var recM = rec.getMonth() + 1;
    if (mo && !/(20\d{2})\s*[.\/-]/.test(flat)) {
      if (mo > recM && mo - recM > 6) y -= 1;
      else if (recM > mo && recM - mo > 6) y += 1;
    }
    var date, time = '';
    if (mo) date = y + '-' + pad(mo) + '-' + pad(d);
    else date = rec.getFullYear() + '-' + pad(recM) + '-' + pad(rec.getDate());
    if (hh >= 0) time = pad(hh) + ':' + pad(mi);
    else if (!mo || date === rec.getFullYear() + '-' + pad(recM) + '-' + pad(rec.getDate())) time = pad(rec.getHours()) + ':' + pad(rec.getMinutes());
    return { date: date, time: time };
  }

  function cleanMerchant(s) {
    if (!s) return '';
    s = s.replace(/\[[^\]]{0,14}\]/g, ' ')
      .replace(/[가-힣A-Za-z]\*[가-힣A-Za-z*]{0,3}\s*님?/g, ' ')
      .replace(/(잔액|누적|총누적|한도|잔여|이용\s*가능|가능|잔고)\s*:?\s*[\d,]+\s*원?/g, ' ')
      .replace(/[\d,]+\s*원/g, ' ')
      .replace(/\d{1,3}(,\d{3})+/g, ' ')
      .replace(/\d*[\d*]*\*+[\d*\-]*/g, ' ')
      .replace(/\d+(-[\d*]+)+/g, ' ')
      .replace(/\d{1,2}\s*[\/.]\s*\d{1,2}/g, ' ')
      .replace(/\d{1,2}:\d{2}(:\d{2})?/g, ' ')
      .replace(/\(\s*\d{3,4}\s*\)/g, ' ');
    for (var i = 0; i < INSTS.length; i++) {
      s = s.replace(new RegExp(INSTS[i].re.source, 'g'), ' ');
    }
    s = s.replace(STRIP_WORDS, ' ')
      .replace(/(^|\s)(카드|은행|뱅크|SOL|체크|님|우리|신한|국민|농협|하나|KB|NH|기업|토스|카카오|삼성|현대|롯데|BC)(?=\s|$)/g, ' ')
      .replace(/[|()\[\]{}<>:·•,.\-_\/~!?]+/g, ' ')
      .replace(/(^|\s)\d+(?=\s|$)/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return s.slice(0, 30).trim();
  }

  function findMerchant(text) {
    var tm = text.match(/\d{1,2}\s*[\/.]\s*\d{1,2}\s+\d{1,2}:\d{2}(?::\d{2})?|\d{1,2}:\d{2}(?::\d{2})?/);
    var after = tm ? text.slice(tm.index + tm[0].length) : '';
    var before = tm ? text.slice(0, tm.index) : text;
    // 줄 단위로 보고, 처음으로 남는 글자가 있는 줄을 고릅니다
    var lines = after.split('\n'), i, c;
    for (i = 0; i < lines.length; i++) { c = cleanMerchant(lines[i]); if (c) return c; }
    lines = before.split('\n');
    for (i = lines.length - 1; i >= 0; i--) { c = cleanMerchant(lines[i]); if (c) return c; }
    return '';
  }

  function hash(str) {
    var s = String(str || '').replace(/\s+/g, '');
    var h = 5381;
    for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36);
  }

  /**
   * @param {string} body  문자/알림 본문
   * @param {number} ts    받은 시각(ms)
   * @param {string} sender 보낸 사람(전화번호) 또는 알림을 띄운 앱 이름
   */
  function parse(body, ts, sender) {
    var raw = String(body || '');
    var text = raw.replace(/\r/g, '').replace(/\[\s*Web\s*발신\s*\]/g, '\n').replace(/\n{2,}/g, '\n').trim();
    var flat = text.replace(/\s*\n\s*/g, ' ');
    var senderText = sender && !/^[\d\s+\-#]+$/.test(sender) ? String(sender) : '';
    var res = {
      ok: false, type: 'expense', cancel: false, ignore: false, reason: '', trade: false,
      amount: 0, balance: null, date: '', time: '', inst: '', instKind: '', tail: '',
      counterInst: '', merchant: '', hash: hash(raw)
    };

    if (/\(광고\)|\[광고\]|광고\s*\)/.test(flat)) { res.ignore = true; res.reason = '광고 문자'; }
    if (/거절|승인\s*실패|한도\s*초과|잔액\s*부족/.test(flat)) { res.ignore = true; res.reason = '승인 거절'; }
    if (/인증\s*번호|인증\s*코드|OTP/.test(flat) && !/원/.test(flat)) { res.ignore = true; res.reason = '인증 문자'; }

    var insts = findInsts(flat);
    if (!insts.length && senderText) insts = findInsts(senderText);
    if (insts.length) {
      res.inst = insts[0].name; res.instKind = insts[0].kind;
      if (insts.length > 1) res.counterInst = insts[1].name;
    }
    res.tail = findTail(flat);

    res.cancel = /취소/.test(flat) && !/취소\s*(가능|시)/.test(flat);
    res.trade = /매수|매도|체결/.test(flat);
    var ki = firstIndex(flat, /입금|급여|환급|이자\s*지급|캐시백\s*지급/);
    var ke = firstIndex(flat, /출금|승인|결제|사용|지급|납부|자동\s*이체|인출|구매/);
    if (ki >= 0 && (ke < 0 || ki < ke)) res.type = 'income';
    else res.type = 'expense';

    var a = findAmount(flat);
    res.amount = a.amount; res.balance = a.balance;
    var dt = findDateTime(flat, ts);
    res.date = dt.date; res.time = dt.time;
    res.merchant = findMerchant(text);
    if (res.counterInst && res.merchant === '') res.merchant = res.counterInst;
    res.ok = res.amount > 0 && !res.ignore;
    if (!res.amount && !res.ignore) res.reason = '금액을 찾지 못했어요';
    return res;
  }

  var api = { parse: parse, hash: hash, cleanMerchant: cleanMerchant, INSTS: INSTS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.FinParser = api;
})(this);
