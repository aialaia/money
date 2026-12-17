/* 엑셀(.xlsx) 만들기·읽기
 * .xlsx 는 XML 파일 여러 개를 zip 으로 묶은 것이에요.
 * 여기서는 XML 부분만 만들고 읽어요. zip 으로 묶고 푸는 건 안드로이드(Java)가 해요.
 * (브라우저 미리보기에서는 아래 zipStore 로 압축 없이 묶어요)
 */
(function (root) {
  'use strict';

  var NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  var NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  var HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

  // 셀 모양 번호 (styles.xml 의 cellXfs 순서)
  var S = { normal: 0, date: 1, won: 2, head: 3, dec: 4, pct: 5 };

  function xmlEsc(s) {
    return String(s == null ? '' : s)
      .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/g, '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function xmlUnesc(s) {
    return String(s || '').replace(/&(#x[0-9a-fA-F]+|#\d+|lt|gt|amp|quot|apos);/g, function (m, e) {
      if (e === 'lt') return '<';
      if (e === 'gt') return '>';
      if (e === 'amp') return '&';
      if (e === 'quot') return '"';
      if (e === 'apos') return "'";
      var code = e.charAt(1) === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      try { return String.fromCodePoint(code); } catch (x) { return ''; }
    });
  }
  function colName(i) {
    var s = '';
    i += 1;
    while (i > 0) { var m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); }
    return s;
  }
  function colIndex(letters) {
    var n = 0;
    for (var i = 0; i < letters.length; i++) n = n * 26 + (letters.charCodeAt(i) - 64);
    return n - 1;
  }
  var EPOCH = Date.UTC(1899, 11, 30);
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function dateToSerial(ymd) {
    var p = String(ymd).split('-');
    return Math.round((Date.UTC(+p[0], +p[1] - 1, +p[2]) - EPOCH) / 86400000);
  }
  function serialToYmd(n) {
    var d = new Date(EPOCH + Math.floor(n) * 86400000);
    return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
  }
  function serialToHm(n) {
    var mins = Math.round((n - Math.floor(n)) * 1440);
    if (mins >= 1440) mins = 1439;
    return pad(Math.floor(mins / 60)) + ':' + pad(mins % 60);
  }
  function safeSheetName(name, used) {
    var n = String(name || 'Sheet').replace(/[\[\]:*?\/\\]/g, ' ').slice(0, 31).trim() || 'Sheet';
    var base = n, k = 2;
    while (used[n.toLowerCase()]) { n = (base.slice(0, 28) + ' ' + k++); }
    used[n.toLowerCase()] = 1;
    return n;
  }

  // ================= 만들기 =================
  /** 셀 하나: 숫자, 글자, {v, t:'date'|'won'|'dec'|'pct'} */
  function cellXml(ref, c, head) {
    if (c == null || c === '') return '';
    var style = head ? S.head : S.normal, v = c;
    if (typeof c === 'object') {
      v = c.v;
      if (v == null || v === '') return '';
      if (c.t === 'date') {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v))) return '<c r="' + ref + '" t="inlineStr"><is><t>' + xmlEsc(v) + '</t></is></c>';
        return '<c r="' + ref + '" s="' + S.date + '"><v>' + dateToSerial(v) + '</v></c>';
      }
      style = S[c.t] != null ? S[c.t] : S.normal;
    }
    if (typeof v === 'number' && isFinite(v)) return '<c r="' + ref + '"' + (style ? ' s="' + style + '"' : '') + '><v>' + v + '</v></c>';
    var str = String(v);
    var sp = /^\s|\s$|\n/.test(str) ? ' xml:space="preserve"' : '';
    return '<c r="' + ref + '" t="inlineStr"' + (style ? ' s="' + style + '"' : '') + '><is><t' + sp + '>' + xmlEsc(str) + '</t></is></c>';
  }
  function sheetXml(sh) {
    var rows = sh.rows || [];
    var ncol = 0;
    rows.forEach(function (r) { if (r.length > ncol) ncol = r.length; });
    var h = HEAD + '<worksheet xmlns="' + NS + '" xmlns:r="' + NS_R + '">';
    if (ncol && rows.length) h += '<dimension ref="A1:' + colName(ncol - 1) + rows.length + '"/>';
    h += '<sheetViews><sheetView workbookViewId="0"' + (sh.freeze !== false && rows.length > 1 ? '><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft"/></sheetView>' : '/>') + '</sheetViews>';
    h += '<sheetFormatPr defaultRowHeight="16.5"/>';
    if (sh.widths && sh.widths.length) {
      h += '<cols>' + sh.widths.map(function (w, i) { return '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>'; }).join('') + '</cols>';
    }
    h += '<sheetData>';
    rows.forEach(function (r, ri) {
      var cells = '';
      for (var ci = 0; ci < r.length; ci++) cells += cellXml(colName(ci) + (ri + 1), r[ci], ri === 0 && sh.header !== false);
      h += '<row r="' + (ri + 1) + '">' + cells + '</row>';
    });
    h += '</sheetData>';
    if (sh.filter !== false && ncol && rows.length > 1 && sh.header !== false) h += '<autoFilter ref="A1:' + colName(ncol - 1) + rows.length + '"/>';
    h += '<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/></worksheet>';
    return h;
  }
  function stylesXml() {
    return HEAD + '<styleSheet xmlns="' + NS + '">' +
      '<numFmts count="1"><numFmt numFmtId="164" formatCode="0.00&quot;%&quot;"/></numFmts>' +
      '<fonts count="2"><font><sz val="11"/><name val="맑은 고딕"/><family val="2"/></font><font><b/><sz val="11"/><name val="맑은 고딕"/><family val="2"/></font></fonts>' +
      '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>' +
      '<fill><patternFill patternType="solid"><fgColor rgb="FFE8EFFF"/><bgColor indexed="64"/></patternFill></fill></fills>' +
      '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      '<cellXfs count="6">' +
      '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
      '<xf numFmtId="14" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
      '<xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
      '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>' +
      '<xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
      '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
      '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  }
  /**
   * @param sheets [{name, rows:[[셀...]], widths:[열 너비...]}]
   * @return [[경로, 내용], ...]  (zip 으로 묶을 순서)
   */
  function build(sheets) {
    var used = {};
    var names = sheets.map(function (s) { return safeSheetName(s.name, used); });
    var parts = [];
    parts.push(['[Content_Types].xml', HEAD + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      names.map(function (n, i) { return '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'; }).join('') +
      '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>' +
      '</Types>']);
    parts.push(['_rels/.rels', HEAD + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
      '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>' +
      '</Relationships>']);
    parts.push(['docProps/app.xml', HEAD + '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>가계부</Application></Properties>']);
    parts.push(['xl/workbook.xml', HEAD + '<workbook xmlns="' + NS + '" xmlns:r="' + NS_R + '"><bookViews><workbookView/></bookViews><sheets>' +
      names.map(function (n, i) { return '<sheet name="' + xmlEsc(n) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>'; }).join('') +
      '</sheets>' + definedNames(sheets, names) + '</workbook>']);
    parts.push(['xl/_rels/workbook.xml.rels', HEAD + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      names.map(function (n, i) { return '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>'; }).join('') +
      '<Relationship Id="rId' + (names.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
      '</Relationships>']);
    parts.push(['xl/styles.xml', stylesXml()]);
    sheets.forEach(function (s, i) { parts.push(['xl/worksheets/sheet' + (i + 1) + '.xml', sheetXml(s)]); });
    return parts;
  }
  // 자동 필터를 쓰려면 엑셀이 이 이름을 기대해요
  function definedNames(sheets, names) {
    var out = '';
    sheets.forEach(function (sh, i) {
      var rows = sh.rows || [], ncol = 0;
      rows.forEach(function (r) { if (r.length > ncol) ncol = r.length; });
      if (sh.filter === false || sh.header === false || !ncol || rows.length < 2) return;
      out += '<definedName name="_xlnm._FilterDatabase" localSheetId="' + i + '" hidden="1">\'' + xmlEsc(names[i].replace(/'/g, "''")) + '\'!$A$1:$' + colName(ncol - 1) + '$' + rows.length + '</definedName>';
    });
    return out ? '<definedNames>' + out + '</definedNames>' : '';
  }

  // ================= 읽기 =================
  function attrs(tag) {
    var o = {}, re = /([\w:]+)\s*=\s*("([^"]*)"|'([^']*)')/g, m;
    while ((m = re.exec(tag))) {
      var k = m[1], v = xmlUnesc(m[3] != null ? m[3] : m[4]);
      o[k] = v;
      var c = k.indexOf(':');
      if (c >= 0 && o[k.slice(c + 1)] == null) o[k.slice(c + 1)] = v;
    }
    return o;
  }
  function textOf(xml) {
    // <t> 안의 글자를 모두 이어 붙여요 (일본어 읽기 표시 <rPh> 는 빼요)
    xml = xml.replace(/<(\w+:)?rPh\b[\s\S]*?<\/(\w+:)?rPh>/g, '');
    var out = '', re = /<(?:\w+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?t>|<(?:\w+:)?t\s*\/>/g, m;
    while ((m = re.exec(xml))) out += m[1] != null ? xmlUnesc(m[1]) : '';
    return out;
  }
  function resolvePath(base, target) {
    if (target.charAt(0) === '/') return target.slice(1);
    var parts = base.split('/');
    parts.pop();
    target.split('/').forEach(function (p) { if (p === '..') parts.pop(); else if (p && p !== '.') parts.push(p); });
    return parts.join('/');
  }
  var DATE_IDS = { 14: 1, 15: 1, 16: 1, 17: 1, 22: 1, 27: 1, 30: 1, 36: 1, 50: 1, 57: 1 };
  var TIME_IDS = { 18: 1, 19: 1, 20: 1, 21: 1, 45: 1, 46: 1, 47: 1 };
  function styleKinds(stylesXml) {
    // 셀 모양 번호 → 'date' | 'time' | 'datetime' | ''
    var kinds = [];
    if (!stylesXml) return kinds;
    var custom = {};
    var nf = /<(?:\w+:)?numFmt\b([^>]*)\/?>/g, m;
    while ((m = nf.exec(stylesXml))) {
      var a = attrs(m[1]);
      var code = String(a.formatCode || '').replace(/"[^"]*"|\[[^\]]*\]|\\./g, '').toLowerCase();
      var hasD = /[yd]/.test(code) || /(^|[^h:])m{3,}/.test(code), hasT = /h|s/.test(code);
      if (/^[ymd]+([\-\/.\s]+[ymd]+)*$/.test(code.replace(/\s/g, '')) || hasD) custom[a.numFmtId] = hasT ? 'datetime' : 'date';
      else if (hasT) custom[a.numFmtId] = 'time';
    }
    var cx = stylesXml.match(/<(?:\w+:)?cellXfs\b[^>]*>([\s\S]*?)<\/(?:\w+:)?cellXfs>/);
    if (!cx) return kinds;
    var xf = /<(?:\w+:)?xf\b([^>]*?)(\/>|>)/g;
    while ((m = xf.exec(cx[1]))) {
      var id = +(attrs(m[1]).numFmtId || 0);
      kinds.push(DATE_IDS[id] ? 'date' : TIME_IDS[id] ? 'time' : id === 22 ? 'datetime' : (custom[id] || ''));
    }
    return kinds;
  }
  function readSheet(xml, shared, kinds) {
    var rows = [];
    var rowRe = /<(?:\w+:)?row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?row>)/g, rm, next = 0;
    while ((rm = rowRe.exec(xml))) {
      var ra = attrs(rm[1]);
      var ri = ra.r ? (+ra.r - 1) : next;
      next = ri + 1;
      var row = [];
      var body = rm[2] || '';
      var cellRe = /<(?:\w+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g, cm, col = 0;
      while ((cm = cellRe.exec(body))) {
        var ca = attrs(cm[1]);
        var ci = col;
        if (ca.r) { var lm = ca.r.match(/^([A-Z]+)/); if (lm) ci = colIndex(lm[1]); }
        col = ci + 1;
        var inner = cm[2] || '';
        var t = ca.t || 'n', v = null;
        var vm = inner.match(/<(?:\w+:)?v(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?v>/);
        var raw = vm ? xmlUnesc(vm[1]) : null;
        if (t === 's') v = raw == null ? '' : (shared[+raw] != null ? shared[+raw] : '');
        else if (t === 'inlineStr') v = textOf(inner);
        else if (t === 'str' || t === 'e') v = raw == null ? '' : raw;
        else if (t === 'b') v = raw === '1';
        else if (t === 'd') v = raw == null ? '' : raw.slice(0, 10);
        else if (raw != null && raw !== '') {
          var n = Number(raw);
          v = isFinite(n) ? n : raw;
          var kind = ca.s != null ? kinds[+ca.s] : '';
          if (typeof v === 'number' && kind) {
            if (kind === 'date') v = serialToYmd(v);
            else if (kind === 'time') v = serialToHm(v);
            else if (kind === 'datetime') v = serialToYmd(v) + ' ' + serialToHm(v);
          }
        }
        if (v !== null) row[ci] = v;
      }
      for (var k = 0; k < row.length; k++) if (row[k] === undefined) row[k] = '';
      rows[ri] = row;
    }
    for (var j = 0; j < rows.length; j++) if (!rows[j]) rows[j] = [];
    return rows;
  }
  /**
   * @param parts {경로: XML 글자} (zip 안의 파일들)
   * @return [{name, rows:[[값...]]}]  날짜 모양 셀은 'YYYY-MM-DD' 글자로 바꿔 줘요
   */
  function read(parts) {
    var wbPath = 'xl/workbook.xml';
    var rootRels = parts['_rels/.rels'];
    if (rootRels) {
      var rm = rootRels.match(/<Relationship\b[^>]*officeDocument[^>]*>/);
      if (rm) { var ta = attrs(rm[0]); if (ta.Target) wbPath = resolvePath('', ta.Target); }
    }
    var wb = parts[wbPath];
    if (!wb) throw new Error('엑셀 파일이 아니에요');
    var relPath = wbPath.replace(/[^\/]+$/, '_rels/') + wbPath.split('/').pop() + '.rels';
    var rels = {}, relXml = parts[relPath] || '';
    var re = /<(?:\w+:)?Relationship\b([^>]*)\/?>/g, m;
    while ((m = re.exec(relXml))) { var a = attrs(m[1]); rels[a.Id] = { target: resolvePath(wbPath, a.Target || ''), type: a.Type || '' }; }
    var shared = [];
    var ssPath = Object.keys(rels).map(function (k) { return rels[k]; }).filter(function (r) { return /sharedStrings$/.test(r.type); }).map(function (r) { return r.target; })[0] || 'xl/sharedStrings.xml';
    var ss = parts[ssPath];
    if (ss) {
      var siRe = /<(?:\w+:)?si\b[^>]*>([\s\S]*?)<\/(?:\w+:)?si>|<(?:\w+:)?si\s*\/>/g;
      while ((m = siRe.exec(ss))) shared.push(m[1] != null ? textOf(m[1]) : '');
    }
    var stPath = Object.keys(rels).map(function (k) { return rels[k]; }).filter(function (r) { return /\/styles$/.test(r.type); }).map(function (r) { return r.target; })[0] || 'xl/styles.xml';
    var kinds = styleKinds(parts[stPath]);
    var out = [];
    var shRe = /<(?:\w+:)?sheet\b([^>]*)\/?>/g;
    while ((m = shRe.exec(wb))) {
      var sa = attrs(m[1]);
      var rid = sa['r:id'] || sa.id;
      var path = rels[rid] ? rels[rid].target : '';
      if (!path || !parts[path]) continue;
      out.push({ name: sa.name || ('Sheet' + (out.length + 1)), rows: readSheet(parts[path], shared, kinds) });
    }
    return out;
  }

  // ================= CSV =================
  function parseCsv(text) {
    text = String(text || '').replace(/^\uFEFF/, '');
    var first = text.split(/\r?\n/)[0] || '';
    var delim = ',';
    var counts = { ',': (first.match(/,/g) || []).length, '\t': (first.match(/\t/g) || []).length, ';': (first.match(/;/g) || []).length };
    if (counts['\t'] > counts[delim]) delim = '\t';
    if (counts[';'] > counts[delim]) delim = ';';
    var rows = [], row = [], cell = '', q = false;
    for (var i = 0; i < text.length; i++) {
      var ch = text.charAt(i);
      if (q) {
        if (ch === '"') { if (text.charAt(i + 1) === '"') { cell += '"'; i++; } else q = false; }
        else cell += ch;
      } else if (ch === '"' && cell === '') q = true;
      else if (ch === delim) { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text.charAt(i + 1) === '\n') i++;
        row.push(cell); rows.push(row); row = []; cell = '';
      } else cell += ch;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows;
  }

  // ================= 압축 없는 zip (브라우저 미리보기·테스트용) =================
  var CRC = null;
  function crc32(bytes) {
    if (!CRC) {
      CRC = [];
      for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; CRC[n] = c >>> 0; }
    }
    var crc = 0xFFFFFFFF;
    for (var i = 0; i < bytes.length; i++) crc = CRC[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }
  function zipStore(parts) {
    var enc = new TextEncoder();
    var files = parts.map(function (p) { return { name: enc.encode(p[0]), data: enc.encode(p[1]) }; });
    var size = 22;
    files.forEach(function (f) { size += 30 + f.name.length + f.data.length + 46 + f.name.length; });
    var buf = new Uint8Array(size), dv = new DataView(buf.buffer), o = 0, central = [];
    files.forEach(function (f) {
      var crc = crc32(f.data);
      central.push({ f: f, crc: crc, off: o });
      dv.setUint32(o, 0x04034b50, true); dv.setUint16(o + 4, 20, true); dv.setUint16(o + 6, 0x0800, true); dv.setUint16(o + 8, 0, true);
      dv.setUint16(o + 10, 0, true); dv.setUint16(o + 12, 0x21, true); dv.setUint32(o + 14, crc, true);
      dv.setUint32(o + 18, f.data.length, true); dv.setUint32(o + 22, f.data.length, true);
      dv.setUint16(o + 26, f.name.length, true); dv.setUint16(o + 28, 0, true);
      buf.set(f.name, o + 30); buf.set(f.data, o + 30 + f.name.length);
      o += 30 + f.name.length + f.data.length;
    });
    var cdStart = o;
    central.forEach(function (c) {
      var f = c.f;
      dv.setUint32(o, 0x02014b50, true); dv.setUint16(o + 4, 20, true); dv.setUint16(o + 6, 20, true); dv.setUint16(o + 8, 0x0800, true);
      dv.setUint16(o + 10, 0, true); dv.setUint16(o + 12, 0, true); dv.setUint16(o + 14, 0x21, true); dv.setUint32(o + 16, c.crc, true);
      dv.setUint32(o + 20, f.data.length, true); dv.setUint32(o + 24, f.data.length, true); dv.setUint16(o + 28, f.name.length, true);
      dv.setUint16(o + 30, 0, true); dv.setUint16(o + 32, 0, true); dv.setUint16(o + 34, 0, true); dv.setUint16(o + 36, 0, true);
      dv.setUint32(o + 38, 0, true); dv.setUint32(o + 42, c.off, true);
      buf.set(f.name, o + 46);
      o += 46 + f.name.length;
    });
    dv.setUint32(o, 0x06054b50, true); dv.setUint16(o + 4, 0, true); dv.setUint16(o + 6, 0, true);
    dv.setUint16(o + 8, files.length, true); dv.setUint16(o + 10, files.length, true);
    dv.setUint32(o + 12, o - cdStart, true); dv.setUint32(o + 16, cdStart, true); dv.setUint16(o + 20, 0, true);
    return buf;
  }

  var api = {
    build: build, read: read, parseCsv: parseCsv, zipStore: zipStore,
    dateToSerial: dateToSerial, serialToYmd: serialToYmd, serialToHm: serialToHm, colName: colName, colIndex: colIndex,
    MIME: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.XLSXLite = api;
})(this);
