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
    { re: /토스\s*증권/, name: '토스증권', kind: 'invest' },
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

  /**
   * 문자에 보이는 계좌번호 (가린 것 포함): 352-****-1234-12, 110-***-123456, 1002***123456, ***123456
   * 날짜·전화번호는 빼요
   */
  function findAcctNo(text) {
    var s = String(text || ''), m, re;
    re = /[\d*][\d*\-]{4,22}[\d*]/g;
    while ((m = re.exec(s))) {
      var t = m[0], digits = t.replace(/[^\d]/g, '').length;
      if (t.indexOf('*') < 0 || digits < 3 || t.length < 6) continue;
      if (/^\d\*\d\*$/.test(t)) continue;
      return t;
    }
    re = /\d[\d\-]{6,22}\d/g;
    while ((m = re.exec(s))) {
      var u = m[0], hy = (u.match(/-/g) || []).length;
      if (hy < 2 || u.replace(/[^\d]/g, '').length < 9) continue;
      if (/^20\d{2}-\d{1,2}-\d{1,2}$/.test(u)) continue;
      if (/^0\d{1,2}-\d{3,4}-\d{4}$/.test(u)) continue;
      return u;
    }
    return '';
  }

  // 할부 개월 (일시불이면 1)
  function findMonths(flat) {
    if (/일시불/.test(flat)) return 1;
    var m = flat.match(/할부\s*\(?\s*(\d{1,2})\s*(?:개월|\)|회)?/) || flat.match(/\(?\s*(\d{1,2})\s*개월\s*\)?/);
    if (m) { var n = +m[1]; if (n >= 2 && n <= 36) return n; }
    return 1;
  }

  // 입출금·결제 내용인지 (이 말이 하나도 없으면 금융 안내·광고로 보고 넣지 않아요)
  var TX_RE = /승인|출금|입금|이체|결제|취소|환불|납부|인출|지급|매수|매도|체결|급여|사용|구매|판매|송금|보냈|받았|충전|들어왔|나갔/;
  // 계좌 이름 속 '입출금'(카카오뱅크 입출금통장 등)은 입금·출금 판단에서 빼요
  var ACCT_WORD_RE = /자유\s*입출금|입출금\s*(통장|계좌|예금|알림|내역)|입출금/g;
  // 받은 돈: 입금·급여·이자 / 토스·카카오 말투 (들어왔어요, 받았어요, ○○님이 보냈어요)
  var IN_RE = /입금|급여|환급|이자\s*지급|캐시백\s*지급|들어\s*왔|받았|님이\s*(\S+\s*)?보냈|님이\s*(\S+\s*)?보내\s*왔|에게서|로부터/;
  // 나간 돈: 출금·결제 / 말투 (나갔어요, 보냈어요, 결제했어요)
  var OUT_RE = /출금|승인|결제|사용|지급|납부|자동\s*이체|인출|구매|나갔|보냈|송금|빠져\s*나/;
  // 통장 안 주머니 (카카오뱅크 세이프박스·저금통, 토스 나눠모으기 등)로 옮긴 돈
  var POCKET_RE = /세이프\s*박스|저금통|나눠\s*모으기|모으기\s*통장|비상금\s*통장|주머니/;
  var POCKET_MOVE_RE = /옮겼|옮김|옮기기|이동|모았|모였|모으기\s*완료|채웠|채우기|꺼내|꺼냈|빼기|뺐|넣었|넣기|입금|출금|이체/;
  // 카드사 결제 예정(청구) 안내
  var BILL_RE = /결제\s*예정|청구\s*(금액|예정|서)|이용\s*대금\s*(안내|명세)|명세서|결제하실\s*금액|결제\s*금액\s*안내|결제일\s*안내|출금\s*예정\s*금액/;
  // 은행에서 카드값이 빠져나간 문자
  var CARD_PAY_RE = /(카드|체크)\s*(대금|값)|결제\s*대금|카드\s*결제\s*(출금|대금)/;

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

  // 외화 금액 (해외 결제): "USD 12.50", "12.50 USD", "$12.50", "JPY 1,200", "1,200엔"
  var FX_CODES = 'USD|JPY|EUR|CNY|GBP|HKD|TWD|VND|THB|SGD|AUD|CAD|PHP|CHF|NZD|MYR|IDR|MOP';
  var FX_SYMBOL = { '$': 'USD', 'US$': 'USD', '€': 'EUR', '£': 'GBP', '¥': 'JPY', '달러': 'USD', '엔': 'JPY', '유로': 'EUR', '위안': 'CNY', '파운드': 'GBP', '바트': 'THB', '동': 'VND' };
  var FX_RES = [
    { re: new RegExp('(?:^|[^A-Z])(' + FX_CODES + ')\\s*([\\d,]+(?:\\.\\d+)?)'), c: 1, a: 2 },
    { re: new RegExp('([\\d,]*\\d(?:\\.\\d+)?)\\s*(' + FX_CODES + ')(?![A-Z])'), c: 2, a: 1 },
    { re: /(US\$|\$|€|£|¥)\s*([\d,]+(?:\.\d+)?)/, c: 1, a: 2 },
    { re: /([\d,]*\d(?:\.\d+)?)\s*(달러|엔|유로|위안|파운드|바트)(?![가-힣])/, c: 2, a: 1 }
  ];
  function findForeign(flat) {
    for (var i = 0; i < FX_RES.length; i++) {
      var m = flat.match(FX_RES[i].re);
      if (!m) continue;
      var code = m[FX_RES[i].c], amt = parseFloat(String(m[FX_RES[i].a]).replace(/,/g, ''));
      code = FX_SYMBOL[code] || code;
      if (amt > 0 && isFinite(amt)) return { cur: code, amount: amt, text: m[0] };
    }
    return null;
  }

  // 주식 체결 알림: 종목·수량·단가
  var NUM = '(\\d[\\d,]*(?:\\.\\d+)?)';
  var QTY_RE = new RegExp(NUM + '\\s*주(?![식문가권])');
  function toNum(s) { var n = parseFloat(String(s || '').replace(/,/g, '')); return isFinite(n) ? n : 0; }
  function cleanStockName(s) {
    if (!s) return '';
    s = s.replace(/\[[^\]]{0,16}\]/g, ' ')
      .replace(new RegExp(NUM + '\\s*주(?![식문가권])', 'g'), ' ')
      .replace(/\d+(-[\d*]+)+/g, ' ')
      .replace(/(US\$|\$|€|£|¥)\s*\d[\d,]*(\.\d+)?/g, ' ')
      .replace(/\d[\d,]*(\.\d+)?\s*(원|USD|달러)/g, ' ')
      .replace(/\d{1,3}(,\d{3})+(\.\d+)?/g, ' ')
      .replace(/(^|\s)\d{1,2}[\/.]\d{1,2}(\s|$)|\d{1,2}:\d{2}(:\d{2})?/g, ' ');
    for (var i = 0; i < INSTS.length; i++) s = s.replace(new RegExp(INSTS[i].re.source, 'g'), ' ');
    s = s.replace(/증권|투자증권|주식\s*체결|체결\s*안내|체결|매수|매도|구매|판매|주문|완료|안내|알림|정정|취소|평균|단가|주당|금액|수량|계좌|종목명?|시장가|지정가|해외|국내|Web\s*발신|했어요|했습니다|되었습니다/g, ' ')
      .replace(/[|:()\[\]{}<>·•,.\-_\/~!?*]+/g, ' ')
      .replace(/\s+/g, ' ').trim();
    return s.slice(0, 30);
  }
  function findTrade(text, flat) {
    var t = { side: /매도|판매/.test(flat) && !/매수|구매/.test(flat) ? 'sell' : 'buy', name: '', qty: 0, price: 0, cur: 'KRW' };
    if (/매수|매도/.test(flat) && /매도/.test(flat) && /매수/.test(flat)) t.side = flat.indexOf('매도') < flat.indexOf('매수') ? 'sell' : 'buy';
    var q = flat.match(QTY_RE);
    if (q) t.qty = toNum(q[1]);
    var pm = flat.match(new RegExp('(체결\\s*단가|체결\\s*가격?|단가|주당|평균\\s*단가|1주\\s*가격)\\s*:?\\s*(US\\$|\\$)?\\s*' + NUM));
    if (pm) { t.price = toNum(pm[3]); if (pm[2]) t.cur = 'USD'; }
    if (!t.price) {
      var tm = flat.match(new RegExp('(체결\\s*금액|총\\s*금액|거래\\s*금액|주문\\s*금액)\\s*:?\\s*(US\\$|\\$)?\\s*' + NUM));
      if (tm && t.qty) { t.price = Math.round(toNum(tm[3]) / t.qty * 10000) / 10000; if (tm[2]) t.cur = 'USD'; }
    }
    if (!t.price) {
      var won = flat.match(/(\d[\d,]*)\s*원/);
      if (won) t.price = toNum(won[1]);
    }
    if (/\$|USD|달러/.test(flat)) t.cur = 'USD';
    var lm = text.match(/종목(?:명)?\s*[:：]\s*([^\n]+)/);
    if (lm) t.name = cleanStockName(lm[1]);
    if (!t.name) {
      var lines = text.split('\n'), qi = -1, i;
      for (i = 0; i < lines.length; i++) if (QTY_RE.test(lines[i])) { qi = i; break; }
      if (qi >= 0) {
        t.name = cleanStockName(lines[qi]);
        for (i = qi - 1; !t.name && i >= 0; i--) t.name = cleanStockName(lines[i]);
        for (i = qi + 1; !t.name && i < lines.length; i++) t.name = cleanStockName(lines[i]);
      } else {
        for (i = 0; !t.name && i < lines.length; i++) t.name = cleanStockName(lines[i]);
      }
    }
    return t;
  }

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
      .replace(/\(\s*\d{3,4}\s*\)/g, ' ')
      .replace(new RegExp('(^|[^A-Z])(' + FX_CODES + ')(?![A-Z])', 'g'), ' ')
      .replace(/(US\$|\$|€|£|¥)\s*[\d,.]+/g, ' ')
      .replace(/\d+\.\d+/g, ' ');
    for (var i = 0; i < INSTS.length; i++) {
      s = s.replace(new RegExp(INSTS[i].re.source, 'g'), ' ');
    }
    // 토스·카카오 말투: '홍길동님이 보냈어요' → 홍길동, '내 통장에 들어왔어요' → (없음)
    s = s.replace(/님\s*(이|에게서|에게|께서|께|한테서|한테|으로부터)(?=\s|$)/g, ' ')
      .replace(/(을|를|이|가)?\s*(보냈|보내\s*왔|받았|들어\s*왔|나갔|빠져\s*나갔|결제했|썼|모았|옮겼)(어요|습니다|다)?/g, ' ')
      .replace(/(^|\s)(내|(입출금|자유입출금)?\s*통장(에서|에)?|계좌(에서|에)?|입출금|에서|에|으로|로|이|가|을|를)(?=\s|$)/g, ' ');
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
      counterInst: '', merchant: '', hash: hash(raw),
      fcur: '', famt: 0, tradeInfo: null,
      acct: '', months: 1, bill: false, cardPay: false, cardInst: ''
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
    res.acct = findAcctNo(flat);

    res.cancel = /취소/.test(flat) && !/취소\s*(가능|시)/.test(flat);
    res.trade = /매수|매도|체결/.test(flat) || (/구매|판매/.test(flat) && QTY_RE.test(flat) && /증권|주당|주식/.test(flat + ' ' + senderText));
    var kw = flat.replace(ACCT_WORD_RE, function (m) { return new Array(m.length + 1).join('·'); });
    var ki = firstIndex(kw, IN_RE);
    var ke = firstIndex(kw, OUT_RE);
    if (ki >= 0 && (ke < 0 || ki < ke)) res.type = 'income';
    else res.type = 'expense';

    var fx = findForeign(flat);
    if (fx) { res.fcur = fx.cur; res.famt = fx.amount; }
    var a = findAmount(fx ? flat.replace(fx.text, ' ') : flat);
    res.amount = a.amount; res.balance = a.balance;
    var dt = findDateTime(flat, ts);
    res.date = dt.date; res.time = dt.time;
    res.merchant = findMerchant(text);
    if (res.counterInst && res.merchant === '') res.merchant = res.counterInst;
    if (res.trade) res.tradeInfo = findTrade(text, flat);
    var cardI = insts.filter(function (x) { return x.kind === 'card'; })[0];
    var bankI = insts.filter(function (x) { return x.kind === 'bank'; })[0];
    // 카드값 출금: 은행 문자에 카드사 이름 + 출금 (또는 카드사 '결제대금 출금' 안내)
    if (cardI && !res.trade && !/승인|사용/.test(flat) && /출금|자동\s*이체|인출|결제\s*되었|결제\s*완료/.test(flat) &&
        (bankI || CARD_PAY_RE.test(flat)) && !/예정/.test(flat)) {
      res.cardPay = true; res.cardInst = cardI.name; res.type = 'expense'; res.cancel = false;
      if (bankI) { res.inst = bankI.name; res.instKind = 'bank'; res.counterInst = cardI.name; }
      else { res.inst = cardI.name; res.instKind = 'card'; res.counterInst = ''; }
    }
    // 카드 결제 예정 안내 (아직 빠져나간 돈이 아니에요)
    if (!res.cardPay && !res.trade && BILL_RE.test(flat) && !/승인(?!\s*금액)|사용\s*승인/.test(flat)) {
      res.bill = true; res.type = 'expense'; res.cancel = false;
      if (cardI) { res.cardInst = cardI.name; res.inst = cardI.name; res.instKind = 'card'; }
      if (!/\d{1,2}\s*[\/.]\s*\d{1,2}|\d{1,2}\s*월\s*\d{1,2}\s*일|20\d{2}\s*[.\/-]/.test(flat)) res.date = '';
    }
    if (res.instKind === 'card' && res.type === 'expense' && !res.bill && !res.cardPay) res.months = findMonths(flat);
    var pk = flat.match(POCKET_RE);
    if (pk && !res.ignore && !res.cardPay && !res.bill && !res.trade && res.amount > 0 && POCKET_MOVE_RE.test(flat)) {
      var pkName = pk[0].replace(/\s+/g, '');
      var out = new RegExp(pk[0].replace(/\s+/g, '\\s*') + '\\s*(에서|으로부터)').test(flat) || /꺼내|꺼냈|빼기|뺐/.test(flat);
      res.pocket = { name: pkName, dir: out ? 'out' : 'in' };
      res.pocketTx = TX_RE.test(flat);   // 출금·입금 같은 말이 있으면 주머니가 없어도 보통 내역으로 보여요
      res.type = out ? 'income' : 'expense'; res.cancel = false;
    }
    if (!res.ignore && !res.bill && !res.pocket && !TX_RE.test(flat)) { res.ignore = true; res.reason = '입출금 내용이 아니에요'; }
    if (!res.ignore && !res.bill && /예정/.test(flat) && !/승인|출금\s*(되었|됐|완료)|입금\s*(되었|됐|완료)|체결/.test(flat) && /(출금|이체|납부|결제)\s*예정/.test(flat)) {
      res.ignore = true; res.reason = '아직 빠져나가지 않은 예정 안내예요';
    }
    res.ok = (res.amount > 0 || res.famt > 0 || (res.tradeInfo && res.tradeInfo.qty > 0)) && !res.ignore;
    if (!res.amount && !res.ignore) res.reason = res.famt ? '외화 금액이에요 (환율로 원화를 계산해요)' : '금액을 찾지 못했어요';
    return res;
  }

  var api = { parse: parse, hash: hash, cleanMerchant: cleanMerchant, findForeign: findForeign, findTrade: findTrade, findInsts: findInsts, findAcctNo: findAcctNo, findTail: findTail, INSTS: INSTS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.FinParser = api;
})(this);
