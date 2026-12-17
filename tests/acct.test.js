// node tests/acct.test.js — 계좌·카드 번호 비교, 신용카드 결제일·이용 기간·할부 계산
const A = require('../app/src/main/assets/www/acct.js');

let fail = 0;
function eq(name, got, exp) {
  const ok = JSON.stringify(got) === JSON.stringify(exp);
  if (!ok) { fail++; console.log('✗', name, '기대=', JSON.stringify(exp), '결과=', JSON.stringify(got)); }
  else console.log('✓', name, JSON.stringify(got));
}
const same = (s, t) => A.numScore(s, t) >= 2;
const diff = (s, t) => A.numScore(s, t) < 0;

// ---------- 번호 비교 ----------
eq('농협 가린 번호 = 전체 번호', same('352-****-1234-12', '352-0123-1234-12'), true);
eq('농협 가린 번호 = 가운데만 적은 번호', same('352-****-1234-12', '1234'), true);
eq('농협 끝이 다르면 다른 계좌', diff('352-****-1234-12', '352-0123-1234-99'), true);
eq('농협 앞이 다르면 다른 계좌', diff('352-****-1234-12', '351-0123-1234-12'), true);
eq('가운데만 적은 번호가 다르면 다른 계좌', diff('352-****-1234-12', '5678'), true);
eq('KB 별표가 줄어든 번호', same('123456**789', '123456-78-901789'), true);
eq('KB 다른 계좌', diff('123456**789', '123456-78-901456'), true);
eq('신한 110-***-123456', same('110-***-123456', '110-987-123456'), true);
eq('우리 *123456 = 끝자리 3456', same('*123456', '3456'), true);
eq('카드 끝자리 (1234) = 전체 카드번호', same('1234', '9410-1111-2222-1234'), true);
eq('카드 끝자리 다르면 다른 카드', diff('1234', '9410-1111-2222-5678'), true);
eq('NH 1*2* = 1324', same('1*2*', '1324'), true);
eq('NH 1*2* ≠ 1234', diff('1*2*', '1234'), true);
eq('배운 가린 번호끼리', same('1*2*', '1*2*'), true);
eq('번호가 없으면 모름', A.numScore('', '1234'), 0);
eq('여러 번호 나누기', A.splitNums('110-123-456789, 5678'), ['110-123-456789', '5678']);
eq('끝 4자리', A.shortNum('110-123-456789'), '6789');

// ---------- 신용카드 이용 기간 ----------
const c14 = { payDay: 14 };
eq('14일 결제 → 자동 마감 말일', A.autoCut(14), 0);
eq('25일 결제 → 11일', A.autoCut(25), 11);
eq('1일 결제 → 17일', A.autoCut(1), 17);
const cy = A.cardCycle(c14, 2026, 12);
eq('14일 결제: 12월분 = 11/1~11/30', [cy.start, cy.end, cy.payNominal], ['2026-11-01', '2026-11-30', '2026-12-14']);
const cy25 = A.cardCycle({ payDay: 25 }, 2026, 12);
eq('25일 결제: 12월분 = 11/12~12/11', [cy25.start, cy25.end], ['2026-11-12', '2026-12-11']);
const cy1 = A.cardCycle({ payDay: 1 }, 2027, 1);
eq('1일 결제: 1월분 = 11/18~12/17', [cy1.start, cy1.end], ['2026-11-18', '2026-12-17']);
const cyMar = A.cardCycle({ payDay: 13 }, 2027, 3);
eq('13일 결제: 3월분 (2월은 28일까지)', [cyMar.start, cyMar.end], ['2027-01-30', '2027-02-28']);
const cyFix = A.cardCycle({ payDay: 10, cutDay: 0 }, 2026, 12);
eq('직접 정한 마감(말일)', [cyFix.start, cyFix.end], ['2026-11-01', '2026-11-30']);
// 2027-02-14 는 일요일 → 15일(월)에 빠져요
eq('결제일이 일요일이면 월요일', A.cardCycle(c14, 2027, 2).pay, '2027-02-15');
eq('결제일이 토요일이면 월요일', A.cardCycle(c14, 2026, 11).pay, '2026-11-16');
eq('31일 결제는 그 달 말일', A.cardCycle({ payDay: 31 }, 2027, 2).payNominal, '2027-02-28');
const nx = A.nextCycles(c14, '2026-12-17', 2);
eq('오늘(12/17) 다음 결제 2번', nx.map(x => x.key + ' ' + x.start + '~' + x.end), ['2027-01 2026-12-01~2026-12-31', '2027-02 2027-01-01~2027-01-31']);
eq('12/14 당일은 이번 결제', A.nextCycles(c14, '2026-12-14', 1)[0].key, '2026-12');
eq('12/17에 쓴 돈은 1월 결제', A.cycleOfUse(c14, '2026-12-17').key, '2027-01');
eq('결제일 없으면 계산 안 함', A.nextCycles({ payDay: 0 }, '2026-12-17', 1), []);

// ---------- 할부·결제 금액 ----------
const inst3 = { type: 'expense', accountId: 'c', amount: 360000, months: 3, date: '2026-12-16' };
eq('3개월 할부 12월 몫', A.shareIn(inst3, '2026-12-01', '2026-12-31'), 120000);
eq('3개월 할부 2월 몫', A.shareIn(inst3, '2027-02-01', '2027-02-28'), 120000);
eq('3개월 할부 3월은 끝', A.shareIn(inst3, '2027-03-01', '2027-03-31'), 0);
eq('나누어 떨어지지 않으면 첫 달에', A.shareIn({ amount: 100000, months: 3, date: '2026-12-01' }, '2026-12-01', '2026-12-31'), 33334);
eq('1월 31일 할부 → 2월 말일', A.shareIn({ amount: 20000, months: 2, date: '2027-01-31' }, '2027-02-28', '2027-02-28'), 10000);
const txs = [
  { type: 'expense', accountId: 'c', amount: 50000, date: '2026-12-03' },
  { type: 'expense', accountId: 'c', amount: -10000, date: '2026-12-05' },
  { type: 'expense', accountId: 'c', amount: 30000, date: '2026-11-30' },
  { type: 'expense', accountId: 'x', amount: 99999, date: '2026-12-03' },
  inst3
];
const jan = A.cardCycle(c14, 2027, 1);
eq('1월 결제 금액 (취소 빼고, 할부 몫 더해서)', A.cycleAmount('c', jan, txs), 50000 - 10000 + 120000);
eq('12월 결제 금액', A.cycleAmount('c', cy, txs), 30000);
eq('카드값 안 냈으면', A.cyclePaid('c', jan, txs, '2027-01-14'), false);
eq('카드값 냈으면', A.cyclePaid('c', jan, txs.concat([{ type: 'transfer', accountId: 'b', toAccountId: 'c', amount: 160000, date: '2027-01-14' }]), '2027-01-14'), true);
eq('설명 문구', A.cycleText(jan), '12월 1일 ~ 12월 31일 쓴 돈 → 1월 14일 결제');

// ---------- 계좌 종류 ----------
eq('종류 짐작: 주택청약', A.guessAccType('KB 주택청약종합저축', 'saving'), '주택청약');
eq('종류 짐작: 청년도약계좌', A.guessAccType('청년도약계좌', 'bank'), '청년도약계좌');
eq('종류 짐작: 월급통장 = 입출금', A.guessAccType('월급통장', 'bank'), '입출금');
eq('종류 짐작: 은행 이름만 있으면 입출금', A.guessAccType('토스뱅크', 'bank'), '입출금');
eq('종류 짐작: 자유적금 / 적금 / 정기예금', [A.guessAccType('토스뱅크 자유적금', 'saving'), A.guessAccType('26주적금', 'saving'), A.guessAccType('정기예금 12개월', 'saving')], ['자유적금', '적금', '정기예금']);
eq('종류 짐작: 주머니', [A.guessAccType('세이프박스', 'bank'), A.guessAccType('비상금', 'saving'), A.guessAccType('저금통', 'saving')], ['세이프박스', '비상금', '저금통']);
eq('종류 짐작: 보통예금은 입출금', A.guessAccType('저축예금', 'bank'), '입출금');
eq('종류 짐작: 대출', [A.guessAccType('전세대출', 'loan'), A.guessAccType('마이너스통장', 'loan'), A.guessAccType('KB 직장인 신용대출', 'loan')], ['전세자금대출', '마이너스통장', '신용대출']);
eq('종류 짐작: 모르면 빈칸', A.guessAccType('KB국민은행', 'loan'), '');
eq('종류 → 자산 종류', [A.groupOfType('주택청약', 'bank'), A.groupOfType('입출금', 'saving'), A.groupOfType('연금저축', 'invest'), A.groupOfType('연금저축', 'bank')], ['saving', 'bank', 'invest', 'saving']);
eq('같은 은행 안 순서', ['주택청약', '입출금', '전세자금대출', '적금'].sort((x, y) => A.typeRank(x) - A.typeRank(y)), ['입출금', '적금', '주택청약', '전세자금대출']);

// ---------- 대출 ----------
eq('남은 달', [A.monthsLeft('2027-12-10', '2026-12-17'), A.monthsLeft('', '2026-12-17'), A.monthsLeft('2026-12-01', '2026-12-17')], [12, 0, 1]);
eq('이자만: 2억 4.2% → 매달 70만', A.loanPlan({ rate: 4.2, repay: 'interest' }, 200000000, '2026-12-17'),
  { debt: 200000000, interest: 700000, principal: 0, total: 700000, months: 0, needMat: false, exact: false, days: 0, due: '' });
eq('이자만: 은행이 알려 준 금액', A.loanPlan({ rate: 4.2, repay: 'interest', monthly: 695000 }, 200000000, '2026-12-17').total, 695000);
eq('원리금 균등: 1,200만 6% 12개월', A.loanPlan({ rate: 6, repay: 'annuity', maturity: '2027-12-17' }, 12000000, '2026-12-17'),
  { debt: 12000000, interest: 60000, principal: 972797, total: 1032797, months: 12, needMat: false, exact: false, days: 0, due: '' });
eq('원금 균등: 1,200만 6% 12개월', A.loanPlan({ rate: 6, repay: 'equal', maturity: '2027-12-17' }, 12000000, '2026-12-17').total, 1060000);
eq('원리금: 매달 금액을 적으면 원금 = 금액 − 이자', A.loanPlan({ rate: 6, repay: 'annuity', monthly: 500000 }, 12000000, '2026-12-17'),
  { debt: 12000000, interest: 60000, principal: 440000, total: 500000, months: 0, needMat: false, exact: true, days: 0, due: '' });
eq('원리금: 만기도 금액도 모르면 이자만', A.loanPlan({ rate: 6, repay: 'annuity' }, 12000000, '2026-12-17').needMat, true);
eq('마지막 달: 원금은 남은 만큼만', A.loanPlan({ rate: 0, repay: 'equal', maturity: '2027-01-10' }, 300000, '2026-12-17').principal, 300000);
// 실제 일수: 2억 4.2%, 매달 15일
const jl = { rate: 4.2, day: 15 };
eq('일수: 이번 달(11/15~12/15, 30일)', [A.loanPlan(jl, 200000000, '2026-12-17').days, A.loanPlan(jl, 200000000, '2026-12-17').interest, A.loanPlan(jl, 200000000, '2026-12-17').due], [30, 690411, '2026-12-15']);
eq('일수: 이번 달 냈으면 다음 달(12/15~1/15, 31일)', [A.loanPlan(Object.assign({ paidNow: true }, jl), 200000000, '2026-12-17').days, A.loanPlan(Object.assign({ paidNow: true }, jl), 200000000, '2026-12-17').interest], [31, 713425]);
eq('일수: 3월은 2월이라 28일', [A.loanPlan(jl, 200000000, '2026-12-17', '2027-03-15').days, A.loanPlan(jl, 200000000, '2026-12-17', '2027-03-15').interest], [28, 644384]);
eq('일수: 원리금 균등은 내는 돈이 같고 이자·원금 몫만 달라요', [A.loanPlan({ rate: 6, day: 25, repay: 'annuity', maturity: '2027-12-25' }, 12000000, '2026-12-17', '2027-03-25').total, A.loanPlan({ rate: 6, day: 25, repay: 'annuity', maturity: '2027-12-25' }, 12000000, '2026-12-17', '2027-03-25').interest], [1032797, 55233]);
eq('이자일 (말일 넘으면 말일)', [A.loanDue({ day: 31 }, 2027, 2), A.loanDue({ day: 15 }, 2026, 12)], ['2027-02-28', '2026-12-15']);

console.log(fail ? `\n${fail}개 실패` : '\n모두 통과');
process.exit(fail ? 1 : 0);
