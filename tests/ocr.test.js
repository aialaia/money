// node tests/ocr.test.js — 화면 캡쳐 글자 인식 결과 → 예산·주식·계좌·고정 지출
// ML Kit 이 돌려주는 것처럼 [글자, x, y] 로 화면을 흉내 내서 시험해요.
const O = require('../app/src/main/assets/www/ocr.js');
const assert = require('assert');

let fail = 0;
function t(name, fn) {
  try { fn(); console.log('✓', name); } catch (e) { fail++; console.log('✗', name, '\n   ', e.message); }
}
// [[글자, x, y], ...] → ML Kit 줄 모양
function screen(items) {
  return items.map(([text, x, y, w]) => ({ t: text, x0: x, y0: y, x1: x + (w || text.length * 22), y1: y + 34 }));
}
function near(a, b, eps) { return Math.abs(a - b) <= (eps || 0.01); }

t('줄 묶기: 같은 높이 글자는 왼쪽부터 한 줄', () => {
  const rows = O.toRows(screen([['1,234,567원', 700, 102], ['토스뱅크 통장', 60, 100], ['KB국민 ONE통장', 60, 180]]));
  assert.strictEqual(rows.length, 2);
  assert.strictEqual(rows[0].text, '토스뱅크 통장 1,234,567원');
});

t('계좌: 은행 앱 홈 화면', () => {
  const rows = O.toRows(screen([
    ['14:17', 30, 10], ['LTE 95%', 800, 10],
    ['토스뱅크 통장', 60, 100], ['1,234,567원', 700, 100],
    ['KB국민 ONE통장', 60, 180], ['523,000원', 700, 182],
    ['우리은행', 60, 300], ['1002-***-123456', 60, 340], ['3,450,000원', 700, 380], ['이체', 900, 380],
    ['총 자산', 60, 460], ['5,207,567원', 700, 460],
    ['카카오뱅크 입출금통장 잔액 88,000원', 60, 540, 800],
    ['외화통장 (USD)', 60, 620], ['$1,250.30', 700, 620],
  ]));
  const r = O.accounts(rows);
  const by = Object.fromEntries(r.map(x => [x.name, x]));
  assert.strictEqual(by['토스뱅크 통장'].amount, 1234567);
  assert.strictEqual(by['KB국민 ONE통장'].amount, 523000);
  assert.strictEqual(by['우리은행'].amount, 3450000);
  assert.strictEqual(by['우리은행'].tail, '3456');
  assert.strictEqual(by['우리은행'].num, '1002-***-123456');
  assert.strictEqual(by['토스뱅크 통장'].num, '');
  assert.strictEqual(by['총 자산'].total, true);
  assert.strictEqual(by['카카오뱅크 입출금통장'].amount, 88000);
  assert.ok(near(by['외화통장 USD'].amount, 1250.3));
  assert.strictEqual(by['외화통장 USD'].cur, 'USD');
  assert.strictEqual(r.length, 6);
});

t('예산: 가계부 앱 예산 화면', () => {
  const rows = O.toRows(screen([
    ['12월 예산', 60, 40],
    ['전체 예산', 60, 100], ['1,500,000원', 700, 100],
    ['식비', 60, 180], ['120,000 / 300,000원', 600, 180],
    ['교통', 60, 260], ['예산 100,000원', 400, 260], ['사용 30,000원', 700, 260],
    ['카페', 60, 340], ['50,000원', 60, 390],
    ['남은 금액 820,000원', 60, 470, 500],
    ['문화생활', 60, 550], ['10만원', 700, 550],
  ]));
  const r = O.budget(rows);
  assert.deepStrictEqual(r.map(x => [x.label, x.amount, x.total]), [
    ['전체', 1500000, true], ['식비', 300000, false], ['교통', 100000, false], ['카페', 50000, false], ['문화생활', 100000, false],
  ]);
});

t('고정 지출: 자동이체·정기결제 목록', () => {
  const rows = O.toRows(screen([
    ['정기 결제', 60, 30],
    ['넷플릭스', 60, 100], ['13,500원', 700, 100], ['매월 15일 결제', 60, 140],
    ['관리비 매달 25일', 60, 220], ['150,000원', 700, 220],
    ['통신비', 60, 300], ['55,000원', 700, 300], ['12.20 결제 예정', 60, 340],
    ['유튜브 프리미엄', 60, 420], ['5일', 500, 420], ['14,900원', 700, 420],
    ['월세', 60, 500], ['말일', 500, 500], ['600,000원', 700, 500],
    ['합계', 60, 580], ['833,400원', 700, 580],
  ]));
  const r = O.fixed(rows);
  assert.deepStrictEqual(r.map(x => [x.name, x.amount, x.day]), [
    ['넷플릭스', 13500, 15], ['관리비', 150000, 25], ['통신비', 55000, 20], ['유튜브 프리미엄', 14900, 5], ['월세', 600000, 31],
  ]);
});

t('고정 지출: 날짜 줄은 바로 위 항목 것 (다음 항목으로 넘어가지 않아요)', () => {
  const rows = O.toRows(screen([
    ['통신비', 60, 100], ['55,000원', 700, 100], ['12.20 결제 예정', 60, 140],
    ['유튜브 프리미엄', 60, 220], ['14,900원', 700, 220],
  ]));
  assert.deepStrictEqual(O.fixed(rows).map(x => [x.name, x.day]), [['통신비', 20], ['유튜브 프리미엄', 0]]);
});

t('주식: 종목 카드 모양 (토스증권 같은 화면)', () => {
  const rows = O.toRows(screen([
    ['내 투자', 60, 20], ['총 평가 2,109,650원', 60, 60, 400],
    ['삼성전자', 60, 120], ['725,000원', 700, 120],
    ['10주', 60, 160], ['+25,000원 (3.5%)', 640, 160],
    ['애플', 60, 240], ['$1,150.20', 700, 240],
    ['5주', 60, 280], ['-$32.10 (-2.7%)', 640, 280],
    ['TIGER 미국S&P500', 60, 360], ['1,234,500원', 700, 360],
    ['50주', 60, 400], ['+134,500원 (12.2%)', 640, 400],
    ['주문가능금액 1,000,000원', 60, 480, 500],
  ]));
  const r = O.stocks(rows);
  const by = Object.fromEntries(r.map(x => [x.name, x]));
  assert.deepStrictEqual(Object.keys(by), ['삼성전자', '애플', 'TIGER 미국S&P500']);
  assert.strictEqual(by['삼성전자'].qty, 10);
  assert.strictEqual(by['삼성전자'].avg, 70000);
  assert.strictEqual(by['삼성전자'].price, 72500);
  assert.strictEqual(by['애플'].cur, 'USD');
  assert.ok(near(by['애플'].avg, 236.46), by['애플'].avg);
  assert.ok(near(by['애플'].price, 230.04), by['애플'].price);
  assert.strictEqual(by['TIGER 미국S&P500'].avg, 22000);
});

t('주식: 증권사 잔고 표 (머리글 두 줄)', () => {
  const rows = O.toRows(screen([
    ['종목명', 20, 100], ['평가손익', 300, 100], ['잔고수량', 520, 100], ['매입가', 760, 100],
    ['평가금액', 300, 140], ['수익률', 520, 140], ['현재가', 760, 140],
    ['삼성전자', 20, 200], ['+25,000', 300, 200], ['10', 520, 200], ['70,000', 760, 200],
    ['725,000', 300, 240], ['3.57%', 520, 240], ['72,500', 760, 240],
    ['SK하이닉스', 20, 300], ['-15,000', 300, 300], ['3', 520, 300], ['185,500', 760, 300],
    ['541,500', 300, 340], ['-2.70%', 520, 340], ['180,500', 760, 340],
  ]));
  const r = O.stocks(rows);
  assert.deepStrictEqual(r.map(x => [x.name, x.qty, x.avg, x.price]), [
    ['삼성전자', 10, 70000, 72500], ['SK하이닉스', 3, 185500, 180500],
  ]);
});

t('주식: 이름표가 붙은 화면 (보유수량·평균단가·현재가)', () => {
  const rows = O.toRows(screen([
    ['KODEX 200 (069500)', 40, 100],
    ['보유수량 15주', 40, 150], ['평균단가 33,800원', 500, 150],
    ['현재가 35,200원', 40, 200], ['수익률 +4.14%', 500, 200],
    ['카카오', 40, 280],
    ['보유수량 7주', 40, 330], ['평균단가 52,000원', 500, 330],
    ['평가금액 287,000원', 40, 380],
  ]));
  const r = O.stocks(rows);
  assert.deepStrictEqual(r.map(x => [x.name, x.code, x.qty, x.avg, x.price]), [
    ['KODEX 200', '069500', 15, 33800, 35200], ['카카오', '', 7, 52000, 41000],
  ]);
});

t('글자만 있을 때 (위치 없음)', () => {
  const r = O.budget(O.toRows('식비 300,000원\n교통 100,000원'));
  assert.deepStrictEqual(r.map(x => [x.label, x.amount]), [['식비', 300000], ['교통', 100000]]);
});

t('어떤 화면인지 짐작', () => {
  assert.strictEqual(O.guessKind(O.toRows('보유수량 10주\n평균단가 70,000원\n수익률 3%')), 'stocks');
  assert.strictEqual(O.guessKind(O.toRows('식비 예산 300,000원\n남은 금액 100,000원')), 'budget');
  assert.strictEqual(O.guessKind(O.toRows('넷플릭스 매월 15일\n자동이체 관리비')), 'fixed');
  assert.strictEqual(O.guessKind(O.toRows('토스뱅크 통장 잔액 100,000원')), 'accounts');
});

t('금액 읽기: 만·억, 쉼표를 마침표로 잘못 읽은 경우', () => {
  const v = s => O.moneyTokens(s).map(x => x.v);
  assert.deepStrictEqual(v('30만원'), [300000]);
  assert.deepStrictEqual(v('1억 2,000만원'), [120000000]);
  assert.deepStrictEqual(v('1.234.567원'), [1234567]);
  assert.deepStrictEqual(v('2026.12.17 14:30 1002-123-456789 12,000원'), [12000]);
});

console.log(fail ? `\n${fail}개 실패` : '\n모두 통과');
process.exit(fail ? 1 : 0);
