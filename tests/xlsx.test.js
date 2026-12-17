// node tests/xlsx.test.js — 엑셀(.xlsx) 만들기·읽기, CSV 읽기 테스트
const X = require('../app/src/main/assets/www/xlsx.js');
const assert = require('assert');

let fail = 0;
function t(name, fn) {
  try { fn(); console.log('✓', name); } catch (e) { fail++; console.log('✗', name, '\n   ', e.message); }
}
const toObj = parts => { const o = {}; parts.forEach(p => { o[p[0]] = p[1]; }); return o; };

t('만든 엑셀을 다시 읽으면 같은 값', () => {
  const parts = X.build([{ name: '내역', rows: [
    ['날짜', '금액', '내용'],
    [{ v: '2026-12-17', t: 'date' }, { v: 12000, t: 'won' }, '스타벅스 & <카페> "강남"'],
    [{ v: '2026-01-01', t: 'date' }, -5000, ' 앞뒤 공백 '],
    ['', 0.5, '줄\n바꿈'],
  ] }, { name: '두 번째', rows: [['x']] }]);
  const r = X.read(toObj(parts));
  assert.strictEqual(r.length, 2);
  assert.deepStrictEqual(r[0].rows[1], ['2026-12-17', 12000, '스타벅스 & <카페> "강남"']);
  assert.deepStrictEqual(r[0].rows[2], ['2026-01-01', -5000, ' 앞뒤 공백 ']);
  assert.deepStrictEqual(r[0].rows[3], ['', 0.5, '줄\n바꿈']);
  assert.strictEqual(r[1].name, '두 번째');
});

t('시트 이름에 못 쓰는 글자·중복 정리', () => {
  const parts = X.build([{ name: 'a/b[1]', rows: [['1']] }, { name: 'a b 1', rows: [['2']] }]);
  const names = X.read(toObj(parts)).map(s => s.name);
  assert.strictEqual(names[0], 'a b 1');
  assert.notStrictEqual(names[1], names[0]);
});

t('openpyxl 로 만든 파일 읽기 (날짜 셀·사용자 날짜 모양·빈 줄)', () => {
  const r = X.read(require('./fixtures/openpyxl-sample.json'));
  const rows = r[0].rows;
  assert.strictEqual(r[0].name, '가계부 내역');
  assert.deepStrictEqual(rows[0], ['거래일시', '적요', '출금액', '입금액', '결제수단', '카테고리']);
  assert.strictEqual(rows[1][0], '2026-12-03 14:25');
  assert.strictEqual(rows[2][0], '2026-12-04');
  assert.strictEqual(rows[2][3], 3200000);
  assert.strictEqual(rows[4][0], '2025-12-09');
  assert.deepStrictEqual(rows[5], []);
  assert.strictEqual(rows[6][5], '중간 빈 줄 다음');
  assert.strictEqual(r[1].rows[1][1], '09:30');
});

t('엑셀이 저장한 모양 (공유 문자열·서식 있는 글자·접두어·r 없는 셀)', () => {
  const parts = {
    '_rels/.rels': '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="/xl/workbook.xml"/></Relationships>',
    'xl/workbook.xml': '<x:workbook xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><x:sheets><x:sheet name="Sheet1" sheetId="1" r:id="rId3"/></x:sheets></x:workbook>',
    'xl/_rels/workbook.xml.rels': '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId9" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/><Relationship Id="rId8" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
    'xl/sharedStrings.xml': '<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="4" uniqueCount="4"><si><t>날짜</t></si><si><r><rPr><b/></rPr><t>배달</t></r><r><t xml:space="preserve">의 민족</t></r></si><si><t>A&amp;B</t><rPh sb="0" eb="1"><t>えい</t></rPh></si><si/></sst>',
    'xl/styles.xml': '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="176" formatCode="yyyy&quot;-&quot;mm&quot;-&quot;dd;@"/></numFmts><cellXfs count="3"><xf numFmtId="0" fontId="0"/><xf numFmtId="176" fontId="0" applyNumberFormat="1"/><xf numFmtId="3" fontId="0"/></cellXfs></styleSheet>',
    'xl/worksheets/sheet1.xml': '<x:worksheet xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><x:sheetData>' +
      '<x:row r="1"><x:c r="A1" t="s"><x:v>0</x:v></x:c><x:c r="C1" t="s"><x:v>1</x:v></x:c></x:row>' +
      '<x:row><x:c s="1"><x:v>46373</x:v></x:c><x:c t="s"><x:v>2</x:v></x:c><x:c s="2"><x:v>12000</x:v></x:c><x:c t="s"><x:v>3</x:v></x:c></x:row>' +
      '<x:row r="4"><x:c r="B4" t="str"><x:f>A1</x:f><x:v>날짜</x:v></x:c><x:c r="C4" t="b"><x:v>1</x:v></x:c></x:row>' +
      '</x:sheetData></x:worksheet>',
  };
  const rows = X.read(parts)[0].rows;
  assert.deepStrictEqual(rows[0], ['날짜', '', '배달의 민족']);
  assert.deepStrictEqual(rows[1], ['2026-12-17', 'A&B', 12000, '']);
  assert.deepStrictEqual(rows[2], []);
  assert.deepStrictEqual(rows[3], ['', '날짜', true]);
});

t('엑셀 날짜 번호 ↔ 날짜', () => {
  assert.strictEqual(X.dateToSerial('2026-12-17'), 46373);
  assert.strictEqual(X.serialToYmd(46373), '2026-12-17');
  assert.strictEqual(X.serialToYmd(46373.75), '2026-12-17');
  assert.strictEqual(X.serialToHm(46373.75), '18:00');
  assert.strictEqual(X.colName(0), 'A');
  assert.strictEqual(X.colName(27), 'AB');
  assert.strictEqual(X.colIndex('AB'), 27);
});

t('zip 묶기 (압축 없이) 구조와 CRC', () => {
  const parts = X.build([{ name: 'S', rows: [['한글', 1]] }]);
  const buf = Buffer.from(X.zipStore(parts));
  const eocd = buf.length - 22;
  assert.strictEqual(buf.readUInt32LE(eocd), 0x06054b50);
  assert.strictEqual(buf.readUInt16LE(eocd + 10), parts.length);
  const zlib = require('zlib');
  let o = 0;
  for (const [name, content] of parts) {
    assert.strictEqual(buf.readUInt32LE(o), 0x04034b50);
    const nlen = buf.readUInt16LE(o + 26), size = buf.readUInt32LE(o + 18), crc = buf.readUInt32LE(o + 14);
    assert.strictEqual(buf.slice(o + 30, o + 30 + nlen).toString(), name);
    const data = buf.slice(o + 30 + nlen, o + 30 + nlen + size);
    assert.strictEqual(data.toString('utf8'), content);
    if (zlib.crc32) assert.strictEqual(zlib.crc32(data) >>> 0, crc);
    o += 30 + nlen + size;
  }
});

t('CSV 읽기 (BOM·따옴표·줄바꿈·탭)', () => {
  const rows = X.parseCsv('\uFEFF날짜,금액,내용\r\n2026-12-17,"12,000","스타벅스 ""강남"""\r\n2026-12-18,500,"줄\n바꿈"\n');
  assert.deepStrictEqual(rows, [['날짜', '금액', '내용'], ['2026-12-17', '12,000', '스타벅스 "강남"'], ['2026-12-18', '500', '줄\n바꿈']]);
  assert.deepStrictEqual(X.parseCsv('a\tb\n1\t2'), [['a', 'b'], ['1', '2']]);
});

console.log(fail ? `\n${fail}개 실패` : '\n모두 통과');
process.exit(fail ? 1 : 0);
