// node tests/parser.test.js
const P = require('../app/src/main/assets/www/parser.js');
const TS = new Date(2026, 11, 17, 12, 31).getTime();

const cases = [
  ['신한카드 한 줄', '[Web발신]\n신한카드(1234)승인 홍*동 12,000원(일시불)12/17 12:30 스타벅스 누적1,234,567원', '',
    { type: 'expense', amount: 12000, date: '2026-12-17', time: '12:30', inst: '신한카드', tail: '1234', merchant: '스타벅스' }],
  ['KB국민카드 여러 줄', '[Web발신]\nKB국민카드1234승인\n홍*동님\n12,000원 일시불\n12/17 12:30\n스타벅스강남점\n누적1,234,567원', '',
    { amount: 12000, inst: 'KB국민카드', tail: '1234', merchant: '스타벅스강남점' }],
  ['우리카드', '[Web발신]\n우리(1234)승인\n홍*동님\n45,000원 일시불\n12/17 19:05\n이마트 성수점\n누적512,300원', '',
    { amount: 45000, inst: '우리카드', tail: '1234', merchant: '이마트 성수점', time: '19:05' }],
  ['NH카드', '[Web발신]\nNH카드1*2*승인\n홍*동\n8,500원 일시불\n12/17 08:12\nGS25역삼점\n총누적123,000원', '',
    { amount: 8500, inst: 'NH농협카드', tail: '1*2*', merchant: 'GS25역삼점' }],
  ['NH카드 취소', '[Web발신]\nNH카드1*2*승인취소\n홍*동\n8,500원\n12/17 09:00\nGS25역삼점', '',
    { amount: 8500, cancel: true, inst: 'NH농협카드', merchant: 'GS25역삼점' }],
  ['할부', '[Web발신]\n신한카드(5678)승인 홍*동 360,000원(03개월)12/16 20:11 쿠팡 누적1,594,567원', '',
    { amount: 360000, tail: '5678', merchant: '쿠팡', date: '2026-12-16' }],
  ['KB은행 체크 출금', '[Web발신]\n[KB]12/17 12:30\n123456**789\n스타벅스\n체크카드출금\n12,000\n잔액1,234,567', '',
    { type: 'expense', amount: 12000, inst: 'KB국민은행', tail: '789', merchant: '스타벅스' }],
  ['KB은행 입금', '[Web발신]\n[KB]12/25 09:00\n123456**789\n(주)회사이름\n입금\n3,000,000\n잔액4,234,567', '',
    { type: 'income', amount: 3000000, inst: 'KB국민은행', date: '2026-12-25', merchant: '주 회사이름' }],
  ['농협 출금', '[Web발신]\n농협 출금12,000원\n12/17 12:30 351-****-1234-53\n스타벅스\n잔액1,234,567원', '',
    { type: 'expense', amount: 12000, inst: 'NH농협은행', merchant: '스타벅스' }],
  ['우리은행 카드대금', '[Web발신]\n우리 12/17 12:30\n*123456\n출금 50,000원\n신한카드\n잔액 1,234,567원', '',
    { type: 'expense', amount: 50000, inst: '우리은행', counterInst: '신한카드', merchant: '신한카드' }],
  ['신한은행', '[Web발신]\n신한12/17 12:30 110-***-123456 출금 30,000 잔액 1,234,567 관리비', '',
    { type: 'expense', amount: 30000, inst: '신한은행', tail: '3456', merchant: '관리비' }],
  ['토스뱅크 알림', '토스뱅크\n4,500원 결제\n메가MGC커피 역삼점', '토스뱅크',
    { amount: 4500, inst: '토스뱅크', merchant: '메가MGC커피 역삼점' }],
  ['카카오뱅크 출금 알림', '출금 15,000원\n홍길동 | 잔액 100,000원', '카카오뱅크',
    { type: 'expense', amount: 15000, inst: '카카오뱅크', merchant: '홍길동' }],
  ['카카오뱅크 입금 알림', '입금 1,000,000원\n엄마 | 잔액 1,100,000원', '카카오뱅크',
    { type: 'income', amount: 1000000, merchant: '엄마' }],
  ['카카오뱅크 입출금통장 입금 (통장 이름 속 출금 글자)', '입출금통장(1234)\n입금 50,000원 홍길동', '카카오뱅크',
    { type: 'income', amount: 50000, merchant: '홍길동' }],
  ['카카오뱅크 한 줄 입금', '[카카오뱅크] 입출금통장(1234) 입금 50,000원 홍길동 잔액 120,000원', '',
    { type: 'income', amount: 50000, inst: '카카오뱅크', merchant: '홍길동' }],
  ['카카오뱅크 보냈어요', '카카오뱅크\n홍길동님께 30,000원을 보냈어요', '카카오뱅크',
    { type: 'expense', amount: 30000, merchant: '홍길동' }],
  ['토스 들어왔어요', '토스뱅크\n내 토스뱅크 통장에 50,000원이 들어왔어요', '토스',
    { type: 'income', amount: 50000, inst: '토스뱅크' }],
  ['토스 받았어요 (님이 보냈어요)', '50,000원 받았어요\n홍길동님이 보냈어요', '토스뱅크',
    { type: 'income', amount: 50000, merchant: '홍길동' }],
  ['토스 나갔어요', '토스뱅크 통장에서 30,000원이 나갔어요', '토스',
    { type: 'expense', amount: 30000 }],
  ['토스 보냈어요 (님에게)', '홍길동님에게 30,000원을 보냈어요', '토스뱅크',
    { type: 'expense', amount: 30000, merchant: '홍길동' }],
  ['토스 이자 들어왔어요', '[토스뱅크] 이자 1,234원이 들어왔어요', '',
    { type: 'income', amount: 1234, merchant: '이자' }],
  ['토스 결제했어요', '토스뱅크 체크카드\n스타벅스에서 4,500원 결제했어요', '토스',
    { type: 'expense', amount: 4500, merchant: '스타벅스' }],
  ['카톡 알림톡', '신한카드\n[신한카드] 승인 홍*동님 23,800원 일시불 12/17 13:02 배달의민족 누적 1,258,367원', '카카오톡',
    { amount: 23800, inst: '신한카드', merchant: '배달의민족', time: '13:02' }],
  ['미래에셋 체결', '[Web발신]\n[미래에셋증권] 매수체결\n삼성전자 10주\n체결단가 70,000원', '',
    { trade: true, inst: '미래에셋증권' }],
  ['광고', '(광고)[신한카드] 연말 최대 50,000원 캐시백! 무료거부 0801234567', '', { ignore: true }],
  ['승인거절', '[Web발신]\n신한카드(1234) 승인거절 잔액부족 12,000원 12/17 12:30 스타벅스', '', { ignore: true }],
  ['해외', '[Web발신]\nKB국민카드1234 해외승인 홍*동님 USD 12.50 12/17 12:30 AMAZON', '',
    { amount: 0, inst: 'KB국민카드' }],
  ['해외 JPY (원화 없음)', '[Web발신]\n신한카드(1234)해외승인 홍*동 JPY 1,200 12/17 12:30 LAWSON 누적1,234,567원', '',
    { amount: 0, fcur: 'JPY', famt: 1200, merchant: 'LAWSON' }],
  ['해외 USD (원화 같이)', '[Web발신]\n신한카드(1234)해외승인 홍*동 12.99 USD(원화 18,050원) 12/17 12:30 NETFLIX.COM', '',
    { amount: 18050, fcur: 'USD', famt: 12.99 }],
  ['해외 USD 금액', '[Web발신]\nKB국민카드1234 해외승인 홍*동님 USD 12.50 12/17 12:30 AMAZON', '',
    { fcur: 'USD', famt: 12.5, merchant: 'AMAZON' }],
  ['작년 12월 문자를 1월에', '[Web발신]\n신한카드(1234)승인 홍*동 9,900원(일시불)12/31 23:50 넷플릭스 누적1원', '',
    { date: '2025-12-31', merchant: '넷플릭스' }, new Date(2026, 0, 2).getTime()],
  // 계좌번호 (같은 은행의 여러 계좌 구별)
  ['농협 계좌번호', '[Web발신]\n농협 출금12,000원\n12/17 12:30 351-****-1234-53\n스타벅스\n잔액1,234,567원', '',
    { acct: '351-****-1234-53', balance: 1234567 }],
  ['신한 계좌번호', '[Web발신]\n신한12/17 12:30 110-***-123456 출금 30,000 잔액 1,234,567 관리비', '', { acct: '110-***-123456' }],
  ['KB 계좌번호', '[Web발신]\n[KB]12/17 12:30\n123456**789\n스타벅스\n체크카드출금\n12,000\n잔액1,234,567', '', { acct: '123456**789' }],
  ['날짜·전화는 계좌 아님', '[Web발신]\n신한카드(1234)승인 홍*동 12,000원 2026-12-17 12:30 스타벅스 문의 02-123-4567', '', { acct: '' }],
  // 할부
  ['할부 03개월', '[Web발신]\n신한카드(5678)승인 홍*동 360,000원(03개월)12/16 20:11 쿠팡 누적1,594,567원', '', { months: 3 }],
  ['KB 3개월', '[Web발신]\nKB국민카드1234승인\n홍*동님\n120,000원 3개월\n12/17 12:30\n하이마트', '', { months: 3, amount: 120000 }],
  ['일시불은 1', '[Web발신]\n신한카드(1234)승인 홍*동 12,000원(일시불)12/17 12:30 스타벅스 누적1,234,567원', '', { months: 1 }],
  // 카드값 출금 → 은행에서 카드로 이체
  ['은행 문자 카드값', '[Web발신]\n우리 12/17 12:30\n*123456\n출금 50,000원\n신한카드\n잔액 1,234,567원', '',
    { cardPay: true, inst: '우리은행', cardInst: '신한카드' }],
  ['KB 카드값', '[Web발신]\n[KB]12/14 09:01\n123456**789\n삼성카드\n출금\n345,000\n잔액1,000,000', '',
    { cardPay: true, inst: 'KB국민은행', cardInst: '삼성카드', amount: 345000 }],
  ['카드사 결제대금 출금', '[Web발신]\n[삼성카드] 12월 결제대금 345,000원이 출금되었습니다', '',
    { cardPay: true, inst: '삼성카드', instKind: 'card', amount: 345000 }],
  ['체크카드 승인은 카드값 아님', '[Web발신]\nNH농협체크승인\n홍*동\n8,500원\n12/17 08:12\nGS25역삼점', '', { cardPay: false, type: 'expense' }],
  // 결제 예정 안내 (아직 빠진 돈 아님)
  ['신한 결제 예정', '[Web발신]\n[신한카드] 홍*동님 12/14 결제예정금액 345,000원 (결제계좌 우리은행)', '',
    { bill: true, cardInst: '신한카드', amount: 345000, date: '2026-12-14' }],
  ['KB 출금 예정 금액', '[KB국민카드] 홍*동님 출금예정금액 450,000원 안내드립니다', '',
    { bill: true, cardPay: false, amount: 450000, date: '' }],
  // 입출금이 아닌 금융 안내
  ['포인트 안내는 무시', '[KB국민카드] 홍*동님 이번 달 포인트 1,200점 적립 안내 잔여 15,000원', '', { ignore: true }],
  ['이체 예정 안내는 무시', '[Web발신]\n[국민은행] 12/25 관리비 자동이체 예정 250,000원', '', { ignore: true }],
  ['토스 송금', '홍길동님에게 10,000원을 보냈어요', '토스', { ignore: false, amount: 10000, type: 'expense' }],
];

// 통장 안 주머니로 옮긴 돈 (카카오뱅크 세이프박스·저금통, 토스 나눠모으기)
const pockets = [
  ['세이프박스로 옮김', '[카카오뱅크] 입출금통장(1234)에서 세이프박스로 100,000원을 옮겼어요', { name: '세이프박스', dir: 'in', amount: 100000 }],
  ['세이프박스에서 꺼냄', '[카카오뱅크] 세이프박스에서 50,000원 꺼내기 완료', { name: '세이프박스', dir: 'out', amount: 50000 }],
  ['저금통', '[카카오뱅크] 저금통에 1,234원이 모였어요', { name: '저금통', dir: 'in', amount: 1234 }],
  ['토스 나눠모으기', '[토스뱅크] 나눠모으기 통장에 30,000원 모았어요', { name: '나눠모으기', dir: 'in', amount: 30000 }],
  ['세이프박스 이자는 주머니 이동 아님', '[카카오뱅크] 세이프박스 이자 1,234원', null],
];
for (const [name, body, exp] of pockets) {
  const r = P.parse(body, TS, '');
  const got = r.pocket ? { name: r.pocket.name, dir: r.pocket.dir, amount: r.amount } : null;
  if (JSON.stringify(got) !== JSON.stringify(exp)) { console.log('✗', name, '기대=', JSON.stringify(exp), '결과=', JSON.stringify(got)); process.exitCode = 1; }
  else console.log('✓', name, JSON.stringify(got));
}

// 주식 체결 알림 → 종목·수량·단가
const trades = [
  ['미래에셋 매수', '[Web발신]\n[미래에셋증권] 매수체결\n삼성전자 10주\n체결단가 70,000원', '', { side: 'buy', name: '삼성전자', qty: 10, price: 70000, cur: 'KRW' }],
  ['미래에셋 매도 (종목: 줄)', '[미래에셋증권]체결안내\n계좌:123-45-678901\n종목:SK하이닉스\n매도 3주\n단가:180,500원', '', { side: 'sell', name: 'SK하이닉스', qty: 3, price: 180500 }],
  ['ETF 한 줄', '[Web발신]\n[미래에셋] KODEX 200 매수 체결 15주 35,200원', '', { side: 'buy', name: 'KODEX 200', qty: 15, price: 35200 }],
  ['토스증권 구매', '삼성전자 10주 구매 완료\n주당 70,000원', '토스증권', { side: 'buy', name: '삼성전자', qty: 10, price: 70000 }],
  ['토스증권 해외 판매', '애플 0.5주 판매 완료\n주당 $230.12', '토스증권', { side: 'sell', name: '애플', qty: 0.5, price: 230.12, cur: 'USD' }],
  ['체결 금액으로 단가 계산', '[미래에셋증권] 매수체결 TIGER 미국S&P500 4주 체결금액 80,000원', '', { name: 'TIGER 미국S&P500', qty: 4, price: 20000 }],
];
for (const [name, body, sender, exp] of trades) {
  const r = P.parse(body, TS, sender);
  cases.push([name, body, sender, { trade: true }]);
  const ti = r.tradeInfo || {};
  const bad = Object.keys(exp).filter(k => ti[k] !== exp[k]);
  if (bad.length) {
    console.log('✗', name, bad.map(k => `${k}: 기대=${JSON.stringify(exp[k])} 결과=${JSON.stringify(ti[k])}`).join(' / '));
    process.exitCode = 1;
  } else console.log('✓', name, `| ${ti.side} ${ti.name} ${ti.qty}주 @${ti.price} ${ti.cur}`);
}

let fail = 0;
for (const [name, body, sender, exp, ts] of cases) {
  const r = P.parse(body, ts || TS, sender);
  const bad = Object.keys(exp).filter(k => r[k] !== exp[k]);
  if (bad.length) {
    fail++;
    console.log('✗', name, bad.map(k => `${k}: 기대=${JSON.stringify(exp[k])} 결과=${JSON.stringify(r[k])}`).join(' / '));
  } else console.log('✓', name, `| ${r.type} ${r.amount} ${r.date} ${r.time} ${r.inst}#${r.tail} "${r.merchant}"`);
}
if (process.exitCode) fail++;
console.log(fail ? `\n${fail}개 실패` : '\n모두 통과');
process.exit(fail ? 1 : 0);
