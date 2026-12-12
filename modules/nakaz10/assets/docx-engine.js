(function (global) {
  'use strict';

  var W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  var W14_NS = 'http://schemas.microsoft.com/office/word/2010/wordml';
  var XML_NS = 'http://www.w3.org/XML/1998/namespace';

  var UK_MONTHS_GEN = [
    'січня', 'лютого', 'березня', 'квітня', 'травня', 'червня',
    'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня'
  ];

  var DOC_META = {
    titul: {
      baseName: 'Титульний_аркуш_Досьє'
    },
    dodatok1: {
      baseName: 'Додаток_1_Протокол_узгодження'
    },
    dodatok2: {
      baseName: 'Додаток_2_Акт_приймання_передавання'
    },
    dodatok3: {
      baseName: 'Додаток_3_Анкета_зворотного_звязку'
    },
    dodatok4: {
      baseName: 'Додаток_4_Звіт_БВПД'
    }
  };

  function pad2(num) {
    return num < 10 ? '0' + num : String(num);
  }

  function formatDateDot(iso) {
    if (!iso || typeof iso !== 'string') return '';
    var m = iso.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return iso.trim();
    return m[3] + '.' + m[2] + '.' + m[1];
  }

  function formatDateSlash(iso) {
    if (!iso || typeof iso !== 'string') return '';
    var m = iso.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return iso.trim();
    return m[3] + ' / ' + m[2] + ' / ' + m[1];
  }

  function formatDateUkParts(iso) {
    if (!iso || typeof iso !== 'string') return null;
    var m = iso.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return null;
    var monthIdx = parseInt(m[2], 10) - 1;
    if (monthIdx < 0 || monthIdx > 11) return null;
    return {
      day: m[3],
      monthGen: UK_MONTHS_GEN[monthIdx],
      year2: m[1].slice(2),
      year4: m[1]
    };
  }

  function formatDateUkFull(iso) {
    var parts = formatDateUkParts(iso);
    if (!parts) return '«___» ___________ 20___';
    return '«' + parts.day + '» ' + parts.monthGen + ' ' + parts.year4;
  }

  function formatDateUkQuoted(iso) {
    var parts = formatDateUkParts(iso);
    if (!parts) return '“____”____________ 20____';
    return '“' + parts.day + '” ' + parts.monthGen + ' ' + parts.year4;
  }

  /**
   * "Пупков Іван Петрович" -> "Пупков І. П."
   */
  function deriveInitials(pib) {
    var parts = String(pib || '').trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return '';
    if (parts.length === 1) return parts[0];
    var surname = parts[0];
    var rest = parts.slice(1, 3).map(function (p) {
      return p.charAt(0).toUpperCase() + '.';
    }).join(' ');
    return surname + ' ' + rest;
  }

  /**
   * "Коваленко Олена Миколаївна" -> "О. М. Коваленко"
   */
  function deriveOrderClientName(pib) {
    var parts = String(pib || '').trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return '';
    if (parts.length === 1) return parts[0];
    var surname = parts[0];
    var inits = parts.slice(1, 3).map(function (p) {
      return p.charAt(0).toUpperCase() + '.';
    }).join(' ');
    return inits + ' ' + surname;
  }

  /**
   * "Пупков Іван Петрович" -> "Іван ПУПКОВ"
   */
  function deriveSignatureName(pib) {
    var parts = String(pib || '').trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return '';
    if (parts.length === 1) return parts[0].toUpperCase();
    var surname = parts[0].toUpperCase();
    var firstName = parts[1];
    return firstName + ' ' + surname;
  }

  function sanitizeFilenamePart(str) {
    return String(str || '')
      .trim()
      .replace(/[\\/:*?"<>|]+/g, '_')
      .replace(/\s+/g, '_')
      .replace(/^_+|_+$/g, '');
  }

  function buildOutputFilename(docId, caseData) {
    var meta = DOC_META[docId];
    var parts = [meta ? meta.baseName : docId];
    var kias = sanitizeFilenamePart(caseData && caseData.kiasNumber);
    var clientParts = String((caseData && caseData.clientPib) || '').trim().split(/\s+/).filter(Boolean);
    var surname = sanitizeFilenamePart(clientParts[0] || '');
    if (kias) parts.push(kias);
    if (surname) parts.push(surname);
    return parts.join('_') + '.docx';
  }

  function buildBatchZipFilename(caseData) {
    var parts = ['Пакет_БВПД'];
    var kias = sanitizeFilenamePart(caseData && caseData.kiasNumber);
    var clientParts = String((caseData && caseData.clientPib) || '').trim().split(/\s+/).filter(Boolean);
    var surname = sanitizeFilenamePart(clientParts[0] || '');
    if (kias) parts.push(kias);
    if (surname) parts.push(surname);
    return parts.join('_') + '.zip';
  }

  function parseXml(xmlStr) {
    var parser = new DOMParser();
    var doc = parser.parseFromString(xmlStr, 'application/xml');
    var err = doc.getElementsByTagName('parsererror');
    if (err && err.length > 0) {
      throw new Error('Помилка парсингу XML шаблону: ' + err[0].textContent);
    }
    return doc;
  }

  function serializeDocXml(doc) {
    var serializer = new XMLSerializer();
    var str = serializer.serializeToString(doc);
    if (!/^<\?xml\s/i.test(str)) {
      str = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' + str;
    }
    return str;
  }

  var paraIdCounter = 0x10000000;
  function nextParaId() {
    paraIdCounter = (paraIdCounter + 0x00100317) >>> 0;
    var hex = paraIdCounter.toString(16).toUpperCase();
    while (hex.length < 8) hex = '0' + hex;
    return hex.slice(-8);
  }

  function randomizeParaIds(node) {
    if (!node || node.nodeType !== 1) return;
    if (node.hasAttributeNS && node.hasAttributeNS(W14_NS, 'paraId')) {
      node.setAttributeNS(W14_NS, 'w14:paraId', nextParaId());
    } else if (node.hasAttribute && node.hasAttribute('w14:paraId')) {
      node.setAttribute('w14:paraId', nextParaId());
    }
    var children = node.children || [];
    for (var i = 0; i < children.length; i++) {
      randomizeParaIds(children[i]);
    }
  }

  function getDirectChildrenByLocalName(parent, localName) {
    var res = [];
    if (!parent) return res;
    var ch = parent.childNodes;
    for (var i = 0; i < ch.length; i++) {
      if (ch[i].nodeType === 1 && ch[i].localName === localName) {
        res.push(ch[i]);
      }
    }
    return res;
  }

  function getBodyElements(doc) {
    var body = doc.getElementsByTagNameNS(W_NS, 'body')[0];
    var list = [];
    var ch = body.childNodes;
    for (var i = 0; i < ch.length; i++) {
      if (ch[i].nodeType === 1) {
        list.push(ch[i]);
      }
    }
    return { body: body, nodes: list };
  }

  function createWEl(doc, localName) {
    return doc.createElementNS(W_NS, 'w:' + localName);
  }

  function cloneRPr(doc, sourceRPr, opts) {
    var rPr = sourceRPr ? sourceRPr.cloneNode(true) : createWEl(doc, 'rPr');
    if (opts && opts.bold !== undefined) {
      var existingB = getDirectChildrenByLocalName(rPr, 'b');
      var existingBCs = getDirectChildrenByLocalName(rPr, 'bCs');
      existingB.concat(existingBCs).forEach(function (n) { rPr.removeChild(n); });
      if (opts.bold) {
        rPr.appendChild(createWEl(doc, 'b'));
        rPr.appendChild(createWEl(doc, 'bCs'));
      }
    }
    if (opts && opts.italic === false) {
      getDirectChildrenByLocalName(rPr, 'i').concat(getDirectChildrenByLocalName(rPr, 'iCs')).forEach(function (n) {
        rPr.removeChild(n);
      });
    }
    if (opts && opts.underline !== undefined) {
      getDirectChildrenByLocalName(rPr, 'u').forEach(function (n) { rPr.removeChild(n); });
      if (opts.underline) {
        var u = createWEl(doc, 'u');
        u.setAttributeNS(W_NS, 'w:val', 'single');
        rPr.appendChild(u);
      }
    }
    if (opts && opts.langUk) {
      getDirectChildrenByLocalName(rPr, 'lang').forEach(function (n) { rPr.removeChild(n); });
      var lang = createWEl(doc, 'lang');
      lang.setAttributeNS(W_NS, 'w:val', 'uk-UA');
      rPr.appendChild(lang);
    }
    return rPr;
  }

  function createTextRun(doc, text, baseRPr, opts) {
    var run = createWEl(doc, 'r');
    var rPr = cloneRPr(doc, baseRPr, opts);
    if (rPr.childNodes.length > 0) {
      run.appendChild(rPr);
    }
    var lines = String(text || '').replace(/\r\n/g, '\n').split('\n');
    for (var i = 0; i < lines.length; i++) {
      if (i > 0) {
        run.appendChild(createWEl(doc, 'br'));
      }
      var t = createWEl(doc, 't');
      t.setAttributeNS(XML_NS, 'xml:space', 'preserve');
      t.textContent = lines[i];
      run.appendChild(t);
    }
    return run;
  }

  function setWordCheckbox(cbEl, isChecked) {
    if (!cbEl) return;
    var checkedVal = isChecked ? '1' : '0';
    var defaults = getDirectChildrenByLocalName(cbEl, 'default');
    var defEl;
    if (defaults.length > 0) {
      defEl = defaults[0];
    } else {
      defEl = createWEl(cbEl.ownerDocument, 'default');
      cbEl.appendChild(defEl);
    }
    defEl.setAttributeNS(W_NS, 'w:val', checkedVal);

    var checkedNodes = getDirectChildrenByLocalName(cbEl, 'checked');
    for (var i = 0; i < checkedNodes.length; i++) {
      cbEl.removeChild(checkedNodes[i]);
    }
    if (isChecked) {
      var chk = createWEl(cbEl.ownerDocument, 'checked');
      chk.setAttributeNS(W_NS, 'w:val', '1');
      cbEl.appendChild(chk);
    }
  }

  function getParagraphCheckboxes(pEl) {
    return Array.prototype.slice.call(pEl.getElementsByTagNameNS(W_NS, 'checkBox'));
  }

  function setSdtCheckbox(pEl, isChecked) {
    if (!pEl) return;
    var sdts = pEl.getElementsByTagNameNS(W_NS, 'sdt');
    if (!sdts.length) return;
    var content = sdts[0].getElementsByTagNameNS(W_NS, 'sdtContent')[0];
    if (!content) return;
    var tNodes = content.getElementsByTagNameNS(W_NS, 't');
    if (tNodes.length > 0) {
      tNodes[0].textContent = isChecked ? '☑' : '☐';
    }
    var rFontsNodes = content.getElementsByTagNameNS(W_NS, 'rFonts');
    if (rFontsNodes.length > 0) {
      rFontsNodes[0].setAttributeNS(W_NS, 'w:ascii', 'Segoe UI Symbol');
      rFontsNodes[0].setAttributeNS(W_NS, 'w:eastAsia', 'Segoe UI Symbol');
      rFontsNodes[0].setAttributeNS(W_NS, 'w:hAnsi', 'Segoe UI Symbol');
      rFontsNodes[0].setAttributeNS(W_NS, 'w:cs', 'Segoe UI Symbol');
    }
  }

  function getLastFldCharRunIndex(runs) {
    var idx = -1;
    for (var i = 0; i < runs.length; i++) {
      if (runs[i].getElementsByTagNameNS(W_NS, 'fldChar').length > 0) {
        idx = i;
      }
    }
    return idx;
  }

  function getRunText(run) {
    var ts = run.getElementsByTagNameNS(W_NS, 't');
    var out = '';
    for (var i = 0; i < ts.length; i++) {
      out += ts[i].textContent || '';
    }
    return out;
  }

  function getFirstRPrFromParagraph(pEl) {
    var runs = getDirectChildrenByLocalName(pEl, 'r');
    for (var i = 0; i < runs.length; i++) {
      var rPr = getDirectChildrenByLocalName(runs[i], 'rPr')[0];
      if (rPr) return rPr;
    }
    var pPr = getDirectChildrenByLocalName(pEl, 'pPr')[0];
    if (pPr) {
      return getDirectChildrenByLocalName(pPr, 'rPr')[0] || null;
    }
    return null;
  }

  function fillTrailingUnderscores(doc, pEl, value, opts) {
    var val = value == null ? '' : String(value).trim();
    if (!val) return;
    opts = opts || {};

    var runs = getDirectChildrenByLocalName(pEl, 'r');
    var startIdx = getLastFldCharRunIndex(runs) + 1;
    var targetIdx = -1;
    for (var i = startIdx; i < runs.length; i++) {
      var txt = getRunText(runs[i]);
      if (/_{3,}/.test(txt)) {
        targetIdx = i;
        break;
      }
    }
    if (targetIdx === -1) return;

    var targetRun = runs[targetIdx];
    var targetText = getRunText(targetRun);
    var match = targetText.match(/_{3,}/);
    var prefix = targetText.slice(0, match.index);
    var baseRPr = getDirectChildrenByLocalName(targetRun, 'rPr')[0] || getFirstRPrFromParagraph(pEl);

    if (prefix.length > 0 && !/\s$/.test(prefix)) {
      prefix = prefix + ' ';
    }

    var insertBeforeNode = targetRun.nextSibling;

    // Оновити або видалити targetRun
    if (prefix) {
      var ts = getDirectChildrenByLocalName(targetRun, 't');
      for (var k = ts.length - 1; k >= 1; k--) {
        targetRun.removeChild(ts[k]);
      }
      if (ts.length > 0) {
        ts[0].setAttributeNS(XML_NS, 'xml:space', 'preserve');
        ts[0].textContent = prefix;
      }
    } else {
      pEl.removeChild(targetRun);
    }

    // Видалити наступні runs, які містять лише підкреслення/пробіли
    for (var j = targetIdx + 1; j < runs.length; j++) {
      var r = runs[j];
      var t = getRunText(r);
      if (/^[_\s\u00A0]*$/.test(t) && r.getElementsByTagNameNS(W_NS, 'fldChar').length === 0) {
        pEl.removeChild(r);
      } else {
        break;
      }
    }

    var valueRun = createTextRun(doc, val, baseRPr, {
      underline: opts.underline !== false
    });
    if (insertBeforeNode && insertBeforeNode.parentNode === pEl) {
      pEl.insertBefore(valueRun, insertBeforeNode);
    } else {
      pEl.appendChild(valueRun);
    }

    if (opts.removeNextEl && opts.removeNextEl.parentNode) {
      opts.removeNextEl.parentNode.removeChild(opts.removeNextEl);
    }
  }

  function fillUnderscoreBlock(doc, pEl, value, opts) {
    var val = value == null ? '' : String(value).trim();
    if (!val) return;
    opts = opts || {};

    var baseRPr = getFirstRPrFromParagraph(pEl);
    var runs = getDirectChildrenByLocalName(pEl, 'r');
    for (var i = 0; i < runs.length; i++) {
      pEl.removeChild(runs[i]);
    }
    var valueRun = createTextRun(doc, val, baseRPr, {
      underline: !!opts.underline
    });
    pEl.appendChild(valueRun);

    if (opts.removeNextEl && opts.removeNextEl.parentNode) {
      opts.removeNextEl.parentNode.removeChild(opts.removeNextEl);
    }
  }

  function fillInlineBlanks(doc, pEl, values, opts) {
    opts = opts || {};
    var hasAny = values.some(function (v) { return v != null && String(v).trim() !== ''; });
    if (!hasAny) return;

    var runs = getDirectChildrenByLocalName(pEl, 'r');
    var startIdx = getLastFldCharRunIndex(runs) + 1;

    // Знайти перший run після fldChar, з якого починається текст із пробілами
    var tailRuns = runs.slice(startIdx);
    if (tailRuns.length === 0) return;

    var combinedText = '';
    var baseRPr = null;
    for (var i = 0; i < tailRuns.length; i++) {
      var rPr = getDirectChildrenByLocalName(tailRuns[i], 'rPr')[0];
      if (!baseRPr && rPr) baseRPr = rPr;
      combinedText += getRunText(tailRuns[i]);
    }
    if (!baseRPr) baseRPr = getFirstRPrFromParagraph(pEl);

    // Розбити текст по групам підкреслень (3+)
    var regex = /_{3,}/g;
    var segments = [];
    var lastIndex = 0;
    var match;
    var blankIdx = 0;
    while ((match = regex.exec(combinedText)) !== null) {
      if (match.index > lastIndex) {
        segments.push({ text: combinedText.slice(lastIndex, match.index), underline: false });
      }
      var val = values[blankIdx];
      var trimmed = val == null ? '' : String(val).trim();
      if (trimmed) {
        segments.push({ text: trimmed, underline: opts.underline !== false });
      } else {
        segments.push({ text: match[0], underline: false });
      }
      blankIdx++;
      lastIndex = regex.lastIndex;
    }
    if (lastIndex < combinedText.length) {
      segments.push({ text: combinedText.slice(lastIndex), underline: false });
    }

    for (var k = 0; k < tailRuns.length; k++) {
      pEl.removeChild(tailRuns[k]);
    }
    for (var s = 0; s < segments.length; s++) {
      pEl.appendChild(createTextRun(doc, segments[s].text, baseRPr, {
        underline: segments[s].underline
      }));
    }
  }

  function setCellText(doc, tcEl, text, opts) {
    if (!tcEl) return;
    opts = opts || {};
    var val = text == null ? '' : String(text).trim();
    var ps = getDirectChildrenByLocalName(tcEl, 'p');
    if (ps.length === 0) {
      var newP = createWEl(doc, 'p');
      tcEl.appendChild(newP);
      ps = [newP];
    }
    var p = ps[0];
    for (var i = ps.length - 1; i >= 1; i--) {
      tcEl.removeChild(ps[i]);
    }

    var baseRPr = getFirstRPrFromParagraph(p);
    var runs = getDirectChildrenByLocalName(p, 'r');
    for (var r = 0; r < runs.length; r++) {
      p.removeChild(runs[r]);
    }
    if (val) {
      p.appendChild(createTextRun(doc, val, baseRPr, opts));
    }
  }

  function fillDynamicTable(doc, tblEl, rowsData, populateRowFn) {
    if (!tblEl || !rowsData || rowsData.length === 0) return;
    var rows = getDirectChildrenByLocalName(tblEl, 'tr');
    if (rows.length < 2) return;

    var templateRow = rows[1].cloneNode(true);
    for (var i = rows.length - 1; i >= 1; i--) {
      tblEl.removeChild(rows[i]);
    }
    for (var j = 0; j < rowsData.length; j++) {
      var newRow = templateRow.cloneNode(true);
      randomizeParaIds(newRow);
      populateRowFn(newRow, rowsData[j], j);
      tblEl.appendChild(newRow);
    }
  }

  function hasAnyNonEmpty(obj, keys) {
    if (!obj) return false;
    for (var i = 0; i < keys.length; i++) {
      var v = obj[keys[i]];
      if (typeof v === 'boolean' && v) return true;
      if (v != null && String(v).trim() !== '') return true;
    }
    return false;
  }

  function normalizeAnchorText(str) {
    return String(str || '')
      .replace(/[’ʼ\u02BC\u2019\u2018`]/g, "'")
      .replace(/[\s\u00A0]+/g, ' ')
      .trim()
      .toLowerCase();
  }

  function getNodeText(node) {
    if (!node) return '';
    var ts = node.getElementsByTagNameNS(W_NS, 't');
    var out = '';
    for (var i = 0; i < ts.length; i++) {
      out += ts[i].textContent || '';
    }
    return out;
  }

  function isUnderscoreLine(node) {
    return !!(node && node.localName === 'p' && /^[_\s\u00A0]{5,}$/.test(getNodeText(node)));
  }

  function findNodeIdx(nodes, matcher, opts) {
    opts = opts || {};
    var from = typeof opts.from === 'number' ? Math.max(0, opts.from) : 0;
    var to = typeof opts.to === 'number' ? Math.min(nodes.length, opts.to) : nodes.length;
    var needle = typeof matcher === 'string' ? normalizeAnchorText(matcher) : null;

    for (var i = from; i < to; i++) {
      var node = nodes[i];
      if (opts.tag && node.localName !== opts.tag) continue;
      if (opts.minCheckboxes && node.getElementsByTagNameNS(W_NS, 'checkBox').length < opts.minCheckboxes) continue;
      var norm = normalizeAnchorText(getNodeText(node));
      var matched = false;
      if (needle !== null) {
        matched = norm.indexOf(needle) !== -1;
      } else if (matcher instanceof RegExp) {
        matched = matcher.test(norm);
      } else if (typeof matcher === 'function') {
        matched = !!matcher(norm, node);
      }
      if (matched) return i;
    }

    if (opts.required !== false) {
      throw new Error('У шаблоні не знайдено очікуваний елемент: ' + (opts.label || String(matcher)));
    }
    return -1;
  }

  function findNextTagIdx(nodes, afterIdx, tag, predicate, required, label) {
    for (var i = afterIdx + 1; i < nodes.length; i++) {
      if (nodes[i].localName !== tag) continue;
      if (!predicate || predicate(nodes[i])) return i;
    }
    if (required !== false) {
      throw new Error('У шаблоні не знайдено елемент <' + tag + '>: ' + (label || 'після індексу ' + afterIdx));
    }
    return -1;
  }

  function findNextUnderscoreLineIdx(nodes, afterIdx, maxLookahead) {
    var limit = Math.min(nodes.length, afterIdx + 1 + (maxLookahead || 4));
    for (var i = afterIdx + 1; i < limit; i++) {
      if (nodes[i].localName === 'tbl') break;
      if (isUnderscoreLine(nodes[i])) return i;
    }
    return -1;
  }

  function findNextUnderscoreLine(nodes, afterIdx, maxLookahead) {
    var idx = findNextUnderscoreLineIdx(nodes, afterIdx, maxLookahead);
    return idx !== -1 ? nodes[idx] : null;
  }

  function matchSdtOption(nodes, regex) {
    for (var i = 0; i < nodes.length; i++) {
      if (nodes[i].getElementsByTagNameNS(W_NS, 'sdt').length === 0) continue;
      var txt = normalizeAnchorText(getNodeText(nodes[i])).replace(/^[☐☑\s]+/, '');
      if (regex.test(txt)) return nodes[i];
    }
    return null;
  }

  // =========================================================================
  // ЗАПОВНЕННЯ ДОДАТКУ 1 (ПРОТОКОЛ)
  // =========================================================================
  function fillDodatok1(doc, caseData, profile) {
    var nodes = getBodyElements(doc).nodes;
    var p1 = caseData.dodatok1 || {};

    var idxSec2 = findNodeIdx(nodes, '2. суть правового питання', { label: '2. Суть правового питання' });
    var idx31 = findNodeIdx(nodes, '3.1.', { from: idxSec2, label: '3.1.' });
    var idx32 = findNodeIdx(nodes, '3.2.', { from: idx31, label: '3.2.' });
    var idxSec4 = findNodeIdx(nodes, '4. бажаний результат', { from: idx32, label: '4. Бажаний результат' });
    var idxSec5 = findNodeIdx(nodes, '5. роз', { from: idxSec4, label: '5. Роз’яснення' });
    var idxSec6 = findNodeIdx(nodes, '6. узгодження правової позиції', { from: idxSec5, label: '6. Узгодження правової позиції' });
    var idx64 = findNodeIdx(nodes, '6.4.', { from: idxSec6, label: '6.4.' });
    var idxSec7 = findNodeIdx(nodes, '7. наступні дії', { from: idx64, label: '7. Наступні дії' });
    var idx81 = findNodeIdx(nodes, '8.1.', { from: idxSec7, label: '8.1.' });
    var idx82 = findNodeIdx(nodes, '8.2.', { from: idx81, label: '8.2.' });
    var idx83 = findNodeIdx(nodes, '8.3.', { from: idx82, label: '8.3.' });
    var idxSec9 = findNodeIdx(nodes, '9. технічна фіксація', { from: idx83, label: '9. Технічна фіксація' });
    var idxSec10 = findNodeIdx(nodes, '10. заключні положення', { from: idxSec9, label: '10. Заключні положення' });

    // Зберігаємо посилання на всі вузли до будь-якого видалення абзаців
    var pKias = nodes[findNodeIdx(nodes, 'реєстраційний номер справи у кіас', { to: idxSec2 })];
    var pMeetingType = nodes[findNodeIdx(nodes, 'номер/тип конфіденційної зустрічі', { to: idxSec2, minCheckboxes: 2 })];
    var idxPlace = findNodeIdx(nodes, 'місце проведення конфіденційної зустрічі', { to: idxSec2 });
    var pPlace = nodes[idxPlace];
    var pPlaceExtra = findNextUnderscoreLine(nodes, idxPlace, 2);
    var pFormat = nodes[findNodeIdx(nodes, 'формат проведення конфіденційної зустрічі', { to: idxSec2 })];
    var pDate = nodes[findNodeIdx(nodes, 'дата проведення конфіденційної зустрічі', { to: idxSec2 })];
    var pDateAgreedWithin = nodes[findNodeIdx(nodes, 'у межах 7 робочих днів', { to: idxSec2, minCheckboxes: 1 })];
    var pDateAgreedBeyond = nodes[findNodeIdx(nodes, 'поза межами 7 робочих днів', { to: idxSec2, minCheckboxes: 1 })];
    var idxEmployee = findNodeIdx(nodes, 'уповноважений працівник:', { to: idxSec2 });
    var pEmployee = nodes[idxEmployee];
    var pClient = nodes[findNodeIdx(nodes, 'клієнт:', { from: idxEmployee + 1, to: idxSec2 })];

    var pIssue = findNextUnderscoreLine(nodes, idxSec2, 3);
    var tblProvided = nodes[findNextTagIdx(nodes, idx31, 'tbl', null, true, 'Таблиця 3.1')];
    var tblNeeded = nodes[findNextTagIdx(nodes, idx32, 'tbl', null, true, 'Таблиця 3.2')];
    var pDesired = findNextUnderscoreLine(nodes, idxSec4, 3);

    var pExpl51 = nodes[findNodeIdx(nodes, '5.1.', { from: idxSec5, to: idxSec6, minCheckboxes: 1 })];
    var pExpl52 = nodes[findNodeIdx(nodes, '5.2.', { from: idxSec5, to: idxSec6, minCheckboxes: 1 })];
    var pExpl53 = nodes[findNodeIdx(nodes, '5.3.', { from: idxSec5, to: idxSec6, minCheckboxes: 1 })];
    var pExpl54 = nodes[findNodeIdx(nodes, '5.4.', { from: idxSec5, to: idxSec6, minCheckboxes: 1 })];
    var pExpl55 = nodes[findNodeIdx(nodes, '5.5.', { from: idxSec5, to: idxSec6, minCheckboxes: 1 })];

    var pPosAgreed = nodes[findNodeIdx(nodes, '6.1.', { from: idxSec6, to: idx64, minCheckboxes: 2 })];
    var idxPosText = findNodeIdx(nodes, '6.2.', { from: idxSec6, to: idx64 });
    var pPosText = nodes[idxPosText];
    var pPosTextExtra = findNextUnderscoreLine(nodes, idxPosText, 1);
    var pNotAgreedDocs = nodes[findNodeIdx(nodes, 'потрібні додаткові документи', { from: idx64, to: idxSec7, minCheckboxes: 1 })];
    var pNotAgreedMeet = nodes[findNodeIdx(nodes, 'необхідна повторна зустріч', { from: idx64, to: idxSec7, minCheckboxes: 1 })];
    var idxNotAgreedOther = findNodeIdx(nodes, 'інше (зазначити)', { from: idx64, to: idxSec7, minCheckboxes: 1 });
    var pNotAgreedOther = nodes[idxNotAgreedOther];
    var pNotAgreedOtherExtra = findNextUnderscoreLine(nodes, idxNotAgreedOther, 1);

    var tblActions = nodes[findNextTagIdx(nodes, idxSec7, 'tbl', null, true, 'Таблиця 7')];

    var pClientPhone = nodes[findNodeIdx(nodes, 'телефон:', { from: idx81, to: idx82 })];
    var pClientEmail = nodes[findNodeIdx(nodes, 'електронна пошта', { from: idx81, to: idx82 })];
    var pClientPost = nodes[findNodeIdx(nodes, "поштовий зв'язок", { from: idx81, to: idx82 })];
    var pClientOther = nodes[findNodeIdx(nodes, 'інше (зазначити)', { from: idx81, to: idx82 })];

    var pEmpPhone = nodes[findNodeIdx(nodes, 'телефон:', { from: idx82, to: idx83 })];
    var pEmpEmail = nodes[findNodeIdx(nodes, 'електронна пошта', { from: idx82, to: idx83 })];
    var pEmpPost = nodes[findNodeIdx(nodes, "поштовий зв'язок", { from: idx82, to: idx83 })];
    var pEmpOther = nodes[findNodeIdx(nodes, 'інше (зазначити)', { from: idx82, to: idx83 })];

    var pCommAction = nodes[findNodeIdx(nodes, 'після виконання кожної узгодженої дії', { from: idx83, to: idxSec9, minCheckboxes: 1 })];
    var pCommDocs = nodes[findNodeIdx(nodes, 'після отримання документів', { from: idx83, to: idxSec9, minCheckboxes: 1 })];
    var pCommNew = nodes[findNodeIdx(nodes, 'у разі виникнення нових обставин', { from: idx83, to: idxSec9, minCheckboxes: 1 })];
    var pCommOther = nodes[findNodeIdx(nodes, 'інше (за потреби зазначити)', { from: idx83, to: idxSec9, minCheckboxes: 1 })];

    var pRecYesNo = nodes[findNodeIdx(nodes, '9.1.', { from: idxSec9, to: idxSec10, minCheckboxes: 2 })];
    var pRecMethod = nodes[findNodeIdx(nodes, '9.2.', { from: idxSec9, to: idxSec10 })];
    var pRecConsent = nodes[findNodeIdx(nodes, '9.3.', { from: idxSec9, to: idxSec10, minCheckboxes: 2 })];
    var pConsentForm = nodes[findNodeIdx(nodes, 'форма згоди', { from: idxSec9, to: idxSec10, minCheckboxes: 3 })];

    var idxRefusedSign = findNodeIdx(nodes, '10.6.', { from: idxSec10, minCheckboxes: 2 });
    var pRefusedSign = nodes[idxRefusedSign];
    var idxRefusalReason = findNodeIdx(nodes, '10.7.', { from: idxRefusedSign });
    var pRefusalReason = nodes[idxRefusalReason];
    var pRefusalReasonExtra = findNextUnderscoreLine(nodes, idxRefusalReason, 1);
    var tblSignaturesIdx = findNextTagIdx(nodes, idxRefusedSign, 'tbl', null, false);
    var tblSignatures = tblSignaturesIdx !== -1 ? nodes[tblSignaturesIdx] : null;

    fillTrailingUnderscores(doc, pKias, caseData.kiasNumber);

    // Номер/тип конфіденційної зустрічі
    var mtCbs = getParagraphCheckboxes(pMeetingType);
    setWordCheckbox(mtCbs[0], p1.meetingType === 'first');
    setWordCheckbox(mtCbs[1], p1.meetingType === 'repeat');
    if (p1.meetingType === 'repeat' && p1.repeatNumber && String(p1.repeatNumber).trim()) {
      fillInlineBlanks(doc, pMeetingType, [p1.repeatNumber]);
    }

    var meetingPlace = caseData.meetingPlace || '';
    fillTrailingUnderscores(doc, pPlace, meetingPlace, { removeNextEl: pPlaceExtra });

    var formatText = caseData.meetingFormat === 'other'
      ? (caseData.meetingFormatOther || '')
      : (caseData.meetingFormat || '');
    fillTrailingUnderscores(doc, pFormat, formatText);

    fillTrailingUnderscores(doc, pDate, formatDateDot(caseData.meetingDate));

    setWordCheckbox(getParagraphCheckboxes(pDateAgreedWithin)[0], p1.dateAgreed === 'within7');
    setWordCheckbox(getParagraphCheckboxes(pDateAgreedBeyond)[0], p1.dateAgreed === 'beyond7');

    fillTrailingUnderscores(doc, pEmployee, profile.employeePib);
    fillTrailingUnderscores(doc, pClient, caseData.clientPib);

    fillUnderscoreBlock(doc, pIssue, caseData.issueSummary, { underline: false });

    // 3.1 Надані копії документів
    var providedRows = (p1.providedDocs || []).filter(function (row) {
      return hasAnyNonEmpty(row, ['name', 'issuer', 'date']);
    });
    fillDynamicTable(doc, tblProvided, providedRows, function (rowEl, item) {
      var cells = getDirectChildrenByLocalName(rowEl, 'tc');
      setCellText(doc, cells[0], item.name);
      setCellText(doc, cells[1], item.issuer);
      setCellText(doc, cells[2], item.date ? formatDateSlash(item.date) : '____ / ____ / ______');
    });

    // 3.2 Документи, які потрібно надати
    var neededRows = (p1.neededDocs || []).filter(function (row) {
      return hasAnyNonEmpty(row, ['name', 'source']);
    });
    fillDynamicTable(doc, tblNeeded, neededRows, function (rowEl, item) {
      var cells = getDirectChildrenByLocalName(rowEl, 'tc');
      setCellText(doc, cells[0], item.name);
      setCellText(doc, cells[1], item.source);
    });

    fillUnderscoreBlock(doc, pDesired, p1.desiredResult, { underline: false });

    // 5. Роз'яснення
    setWordCheckbox(getParagraphCheckboxes(pExpl51)[0], !!p1.expl51);
    setWordCheckbox(getParagraphCheckboxes(pExpl52)[0], !!p1.expl52);
    setWordCheckbox(getParagraphCheckboxes(pExpl53)[0], !!p1.expl53);
    setWordCheckbox(getParagraphCheckboxes(pExpl54)[0], !!p1.expl54);
    var hasExpl55Text = !!(p1.expl55Text && String(p1.expl55Text).trim());
    setWordCheckbox(getParagraphCheckboxes(pExpl55)[0], !!(p1.expl55 || hasExpl55Text));
    if (hasExpl55Text) {
      fillTrailingUnderscores(doc, pExpl55, p1.expl55Text);
    }

    // 6. Узгодження правової позиції
    var posCbs = getParagraphCheckboxes(pPosAgreed);
    setWordCheckbox(posCbs[0], p1.positionAgreed === 'yes');
    setWordCheckbox(posCbs[1], p1.positionAgreed === 'no');
    fillTrailingUnderscores(doc, pPosText, p1.agreedPositionText, { removeNextEl: pPosTextExtra });

    setWordCheckbox(getParagraphCheckboxes(pNotAgreedDocs)[0], !!p1.notAgreedDocs);
    setWordCheckbox(getParagraphCheckboxes(pNotAgreedMeet)[0], !!p1.notAgreedMeeting);
    var hasNotAgreedOther = !!(p1.notAgreedOtherText && String(p1.notAgreedOtherText).trim());
    setWordCheckbox(getParagraphCheckboxes(pNotAgreedOther)[0], !!(p1.notAgreedOther || hasNotAgreedOther));
    if (hasNotAgreedOther) {
      fillTrailingUnderscores(doc, pNotAgreedOther, p1.notAgreedOtherText, { removeNextEl: pNotAgreedOtherExtra });
    }

    // 7. Наступні дії (перевіряємо лише текстові поля, щоб дефолтний чекбокс не затирав порожні рядки шаблону)
    var actionRows = (p1.nextActions || []).filter(function (row) {
      return hasAnyNonEmpty(row, ['action', 'deadline']);
    });
    fillDynamicTable(doc, tblActions, actionRows, function (rowEl, item) {
      var cells = getDirectChildrenByLocalName(rowEl, 'tc');
      setCellText(doc, cells[0], item.action);
      var whoCbs = cells[1].getElementsByTagNameNS(W_NS, 'checkBox');
      setWordCheckbox(whoCbs[0], !!item.byWorker);
      setWordCheckbox(whoCbs[1], !!item.byClient);
      setCellText(doc, cells[2], item.deadline);
    });

    // 8. Комунікація
    fillTrailingUnderscores(doc, pClientPhone, caseData.clientPhone);
    fillTrailingUnderscores(doc, pClientEmail, caseData.clientEmail);
    fillTrailingUnderscores(doc, pClientPost, caseData.clientPost);
    fillTrailingUnderscores(doc, pClientOther, caseData.clientOtherContact);

    fillTrailingUnderscores(doc, pEmpPhone, profile.bureauPhone);
    fillTrailingUnderscores(doc, pEmpEmail, profile.bureauEmail);
    fillTrailingUnderscores(doc, pEmpPost, profile.bureauPost);
    fillTrailingUnderscores(doc, pEmpOther, profile.bureauOtherContact);

    setWordCheckbox(getParagraphCheckboxes(pCommAction)[0], !!p1.commAfterAction);
    setWordCheckbox(getParagraphCheckboxes(pCommDocs)[0], !!p1.commAfterDocs);
    setWordCheckbox(getParagraphCheckboxes(pCommNew)[0], !!p1.commNewFacts);
    var hasCommOther = !!(p1.commOtherText && String(p1.commOtherText).trim());
    setWordCheckbox(getParagraphCheckboxes(pCommOther)[0], !!(p1.commOther || hasCommOther));
    if (hasCommOther) {
      fillTrailingUnderscores(doc, pCommOther, p1.commOtherText);
    }

    // 9. Технічна фіксація
    var recCbs = getParagraphCheckboxes(pRecYesNo);
    setWordCheckbox(recCbs[0], p1.recording === 'yes');
    setWordCheckbox(recCbs[1], p1.recording === 'no');
    if (p1.recording === 'yes') {
      fillTrailingUnderscores(doc, pRecMethod, p1.recordingMethod);
    }

    var consentCbs = getParagraphCheckboxes(pRecConsent);
    setWordCheckbox(consentCbs[0], p1.recordingConsent === 'yes');
    setWordCheckbox(consentCbs[1], p1.recordingConsent === 'no');

    var cfCbs = getParagraphCheckboxes(pConsentForm);
    setWordCheckbox(cfCbs[0], p1.consentForm === 'oral');
    setWordCheckbox(cfCbs[1], p1.consentForm === 'written');
    setWordCheckbox(cfCbs[2], p1.consentForm === 'other');
    if (p1.consentForm === 'other') {
      fillTrailingUnderscores(doc, pConsentForm, p1.consentFormOther);
    }

    // 10. Заключні положення + підписи
    var refCbs = getParagraphCheckboxes(pRefusedSign);
    setWordCheckbox(refCbs[0], p1.refusedSign === 'yes');
    setWordCheckbox(refCbs[1], p1.refusedSign === 'no');
    if (p1.refusedSign === 'yes') {
      fillTrailingUnderscores(doc, pRefusalReason, p1.refusalReason, { removeNextEl: pRefusalReasonExtra });
    }

    if (p1.includeSignInitials !== false && tblSignatures) {
      var sigRows = getDirectChildrenByLocalName(tblSignatures, 'tr');
      if (sigRows.length > 0) {
        var sigCells = getDirectChildrenByLocalName(sigRows[0], 'tc');
        var clientInitials = deriveInitials(caseData.clientPib);
        if (clientInitials && sigCells[0]) {
          var cPs = getDirectChildrenByLocalName(sigCells[0], 'p');
          if (cPs[0]) {
            var cRPr = getFirstRPrFromParagraph(cPs[0]);
            getDirectChildrenByLocalName(cPs[0], 'r').forEach(function (r) { cPs[0].removeChild(r); });
            cPs[0].appendChild(createTextRun(doc, 'Клієнт: __________ ', cRPr, { bold: true }));
            cPs[0].appendChild(createTextRun(doc, clientInitials, cRPr, { bold: true, underline: true }));
          }
          if (cPs[1]) {
            var hintRuns = getDirectChildrenByLocalName(cPs[1], 'r');
            for (var hr = 0; hr < hintRuns.length; hr++) {
              var ht = getRunText(hintRuns[hr]);
              if (ht.indexOf('(підпис, прізвище, ініціали') !== -1 && ht.indexOf(')') === -1) {
                var hts = getDirectChildrenByLocalName(hintRuns[hr], 't');
                if (hts[0]) hts[0].textContent = '(підпис, прізвище, ініціали)';
              }
            }
          }
        }
        var empInitials = (profile.employeeInitials || '').trim() || deriveInitials(profile.employeePib);
        if (empInitials && sigCells[1]) {
          var ePs = getDirectChildrenByLocalName(sigCells[1], 'p');
          if (ePs[0]) {
            var eRPr = getFirstRPrFromParagraph(ePs[0]);
            getDirectChildrenByLocalName(ePs[0], 'r').forEach(function (r) { ePs[0].removeChild(r); });
            ePs[0].appendChild(createTextRun(doc, 'Працівник: ________ ', eRPr, { bold: true }));
            ePs[0].appendChild(createTextRun(doc, empInitials, eRPr, { bold: true, underline: true }));
          }
        }
      }
    }
  }

  // =========================================================================
  // ЗАПОВНЕННЯ ДОДАТКУ 2 (АКТ ПРИЙМАННЯ-ПЕРЕДАВАННЯ)
  // =========================================================================
  function fillDodatok2(doc, caseData, profile) {
    var nodes = getBodyElements(doc).nodes;
    var p2 = caseData.dodatok2 || {};

    var actDate = formatDateDot(p2.actDate || caseData.meetingDate);
    var actPlace = (p2.actPlace || '').trim() || (caseData.meetingPlace || '').trim();

    var idxSec1 = findNodeIdx(nodes, '1. уповноважений працівник');
    var idxSec2 = findNodeIdx(nodes, '2. клієнт', { from: idxSec1 });
    var idxDocsHeader = findNodeIdx(nodes, 'перелік переданих/отриманих копій', { from: idxSec2 });
    var idxSign = findNodeIdx(nodes, 'підписи сторін', { from: idxDocsHeader });

    var pActDate = nodes[findNodeIdx(nodes, 'дата складання акта:', { to: idxSec1 })];
    var pActPlace = nodes[findNodeIdx(nodes, 'місце складання акта:', { to: idxSec1 })];
    var pEmpPib = nodes[findNodeIdx(nodes, 'п.і.б.', { from: idxSec1, to: idxSec2 })];
    var pOrder = nodes[findNodeIdx(nodes, 'наказ про уповноваження', { from: idxSec1, to: idxSec2 })];
    var pClientPib = nodes[findNodeIdx(nodes, 'п.і.б.', { from: idxSec2, to: idxDocsHeader })];
    var tblDocs = nodes[findNextTagIdx(nodes, idxDocsHeader, 'tbl', null, true, 'Таблиця документів Акта')];
    var pSignEmp = nodes[findNodeIdx(nodes, 'уповноважений працівник:', { from: idxSign })];
    var pSignClient = nodes[findNodeIdx(nodes, 'клієнт:', { from: idxSign })];

    fillTrailingUnderscores(doc, pActDate, actDate);
    fillTrailingUnderscores(doc, pActPlace, actPlace);
    fillTrailingUnderscores(doc, pEmpPib, profile.employeePib);
    fillInlineBlanks(doc, pOrder, [formatDateDot(caseData.orderDate), caseData.orderNumber]);
    fillTrailingUnderscores(doc, pClientPib, caseData.clientPib);

    var docRows = (p2.docs || []).filter(function (row) {
      return hasAnyNonEmpty(row, ['name', 'pages', 'notes']);
    });
    fillDynamicTable(doc, tblDocs, docRows, function (rowEl, item) {
      var cells = getDirectChildrenByLocalName(rowEl, 'tc');
      setCellText(doc, cells[0], item.name);
      setCellText(doc, cells[1], item.pages);
      setCellText(doc, cells[2], item.notes);
    });

    // Заповнюємо лише П.І.Б. (перший пробіл), другий пробіл лишаємо під власноручний підпис
    fillInlineBlanks(doc, pSignEmp, [profile.employeePib, '']);
    fillInlineBlanks(doc, pSignClient, [caseData.clientPib, '']);
  }

  // =========================================================================
  // ЗАПОВНЕННЯ ДОДАТКУ 3 (АНКЕТА ЗВОРОТНОГО ЗВ'ЯЗКУ)
  // =========================================================================
  function fillDodatok3(doc, caseData) {
    var nodes = getBodyElements(doc).nodes;
    var p3 = caseData.dodatok3 || {};

    var idxNameLbl = findNodeIdx(nodes, 'ваше прізвище');
    var idxPhoneLbl = findNodeIdx(nodes, 'контактний номер телефону', { from: idxNameLbl });
    var idxQLbl = findNodeIdx(nodes, 'з якого саме питання', { from: idxPhoneLbl });
    var idxCommLbl = findNodeIdx(nodes, 'зауваження, пропозиції', { from: idxQLbl });

    var pName = findNextUnderscoreLine(nodes, idxNameLbl, 3);
    var pPhone = findNextUnderscoreLine(nodes, idxPhoneLbl, 3);
    var idxQLine = findNextUnderscoreLineIdx(nodes, idxQLbl, 3);
    var pQuestion = idxQLine !== -1 ? nodes[idxQLine] : null;
    var pQuestionExtra = (idxQLine !== -1 && isUnderscoreLine(nodes[idxQLine + 1])) ? nodes[idxQLine + 1] : null;
    var pComments = findNextUnderscoreLine(nodes, idxCommLbl, 4);

    if (pName) fillUnderscoreBlock(doc, pName, caseData.clientPib, { underline: true });
    if (pPhone) fillUnderscoreBlock(doc, pPhone, caseData.clientPhone, { underline: true });
    if (pQuestion) {
      fillUnderscoreBlock(doc, pQuestion, p3.questionText, {
        underline: false,
        removeNextEl: pQuestionExtra
      });
    }

    var satOptions = {
      full: /^повністю задоволений/,
      mostly: /^скоріше задоволений/,
      mostly_not: /^скоріше не задоволений/,
      not: /^не задоволений/
    };
    Object.keys(satOptions).forEach(function (key) {
      var node = matchSdtOption(nodes, satOptions[key]);
      if (node) setSdtCheckbox(node, p3.satisfaction === key);
    });

    var infOptions = {
      regular: /^так, регулярно/,
      not_always: /^інформував, але/,
      partial: /^інформував частково/,
      none: /^не інформував/
    };
    Object.keys(infOptions).forEach(function (key) {
      var node = matchSdtOption(nodes, infOptions[key]);
      if (node) setSdtCheckbox(node, p3.informing === key);
    });

    var claOptions = {
      full: /^повністю зрозумілою/,
      mostly: /^переважно зрозумілою/,
      partial_unclear: /^частково незрозумілою/,
      unclear: /^незрозумілою/
    };
    Object.keys(claOptions).forEach(function (key) {
      var node = matchSdtOption(nodes, claOptions[key]);
      if (node) setSdtCheckbox(node, p3.clarity === key);
    });

    if (pComments) fillUnderscoreBlock(doc, pComments, p3.comments, { underline: false });
  }

  // =========================================================================
  // ЗАПОВНЕННЯ ДОДАТКУ 4 (ЗВІТ)
  // =========================================================================
  function buildZvitSignatureBlock(doc, body, anchorBeforeNode, oldNodes, positionLines, signatureName, refRPr) {
    var lines = (positionLines || []).map(function (l) {
      return String(l || '').trim();
    }).filter(Boolean);
    if (lines.length === 0) {
      lines = [''];
    }

    var sig = String(signatureName || '').trim();

    for (var i = 0; i < lines.length; i++) {
      var isLast = i === lines.length - 1;
      var p = createWEl(doc, 'p');
      p.setAttributeNS(W14_NS, 'w14:paraId', nextParaId());

      var pPr = createWEl(doc, 'pPr');
      var spacing = createWEl(doc, 'spacing');
      spacing.setAttributeNS(W_NS, 'w:after', '0');
      spacing.setAttributeNS(W_NS, 'w:line', '240');
      spacing.setAttributeNS(W_NS, 'w:lineRule', 'auto');
      pPr.appendChild(spacing);

      if (isLast && sig) {
        var tabs = createWEl(doc, 'tabs');
        var tab = createWEl(doc, 'tab');
        tab.setAttributeNS(W_NS, 'w:val', 'right');
        tab.setAttributeNS(W_NS, 'w:pos', '9638');
        tabs.appendChild(tab);
        pPr.appendChild(tabs);
      }

      var jc = createWEl(doc, 'jc');
      jc.setAttributeNS(W_NS, 'w:val', 'left');
      pPr.appendChild(jc);
      p.appendChild(pPr);

      p.appendChild(createTextRun(doc, lines[i], refRPr, { langUk: true, italic: false }));

      if (isLast && sig) {
        var tabRun = createWEl(doc, 'r');
        tabRun.appendChild(cloneRPr(doc, refRPr, { langUk: true, italic: false }));
        tabRun.appendChild(createWEl(doc, 'tab'));
        p.appendChild(tabRun);
        p.appendChild(createTextRun(doc, sig, refRPr, { langUk: true, italic: false }));
      }

      body.insertBefore(p, anchorBeforeNode);
    }

    for (var j = 0; j < oldNodes.length; j++) {
      if (oldNodes[j] && oldNodes[j].parentNode === body) {
        body.removeChild(oldNodes[j]);
      }
    }
  }

  function fillDodatok4(doc, caseData, profile) {
    var bodyInfo = getBodyElements(doc);
    var body = bodyInfo.body;
    var nodes = bodyInfo.nodes;
    var p4 = caseData.dodatok4 || {};

    var idxService = findNodeIdx(nodes, 'вид послуги');
    var idxProc = findNodeIdx(nodes, 'тип провадження', { from: idxService });
    var idxStage = findNodeIdx(nodes, 'стадія судового провадження', { from: idxProc });
    var idxSec2 = findNodeIdx(nodes, '2. організація', { from: idxStage });
    var idx31 = findNodeIdx(nodes, '3.1.', { from: idxSec2 });
    var idx32 = findNodeIdx(nodes, '3.2.', { from: idx31 });
    var idx4 = findNodeIdx(nodes, '4. звернення', { from: idx32 });
    var idx5 = findNodeIdx(nodes, '5. результати надання бвпд', { from: idx4 });
    var idx6 = findNodeIdx(nodes, '6. отримання зворотного', { from: idx5 });
    var idx7 = findNodeIdx(nodes, 'підстава завершення', { from: idx6 });
    var idx8 = findNodeIdx(nodes, '8. примітки', { from: idx7 });
    var idxReportDate = findNodeIdx(nodes, 'дата складання', { from: idx8 });
    var idxCheckedDate = findNodeIdx(nodes, 'перевірено', { from: idxReportDate });

    var pEmpPib = nodes[findNodeIdx(nodes, 'уповноважений працівник (п.і.б.)', { to: idxService })];
    var pOrder = nodes[findNodeIdx(nodes, 'наказ про уповноваження:', { to: idxService })];
    var pPoa = nodes[findNodeIdx(nodes, 'довіреність', { to: idxService })];
    var pClientPib = nodes[findNodeIdx(nodes, 'клієнт (п.і.б.)', { to: idxService })];
    var pKias = nodes[findNodeIdx(nodes, 'реєстраційний номер справи у кіас', { to: idxService })];

    fillTrailingUnderscores(doc, pEmpPib, profile.employeePib);
    fillInlineBlanks(doc, pOrder, [formatDateDot(caseData.orderDate), caseData.orderNumber]);
    fillInlineBlanks(doc, pPoa, [formatDateDot(caseData.poaDate), caseData.poaNumber]);
    fillTrailingUnderscores(doc, pClientPib, caseData.clientPib);
    fillTrailingUnderscores(doc, pKias, caseData.kiasNumber);

    // Вид послуги
    var pServDrafting = nodes[findNodeIdx(nodes, 'складання документів процесуального характеру', { from: idxService, to: idxProc, minCheckboxes: 1 })];
    var pServRep = nodes[findNodeIdx(nodes, 'представництво інтересів клієнта', { from: idxService, to: idxProc, minCheckboxes: 1 })];
    setWordCheckbox(getParagraphCheckboxes(pServDrafting)[0], !!p4.serviceDrafting);
    setWordCheckbox(getParagraphCheckboxes(pServRep)[0], !!p4.serviceRepresentation);

    // Тип провадження
    var pProc = nodes[findNodeIdx(nodes, 'цивільне', { from: idxProc, to: idxStage, minCheckboxes: 4 })];
    var procCbs = getParagraphCheckboxes(pProc);
    setWordCheckbox(procCbs[0], !!p4.procCivil);
    setWordCheckbox(procCbs[1], !!p4.procAdmin);
    setWordCheckbox(procCbs[2], !!p4.procCommercial);
    var hasProcOther = !!(p4.procOtherText && String(p4.procOtherText).trim());
    setWordCheckbox(procCbs[3], !!(p4.procOther || hasProcOther));
    if (hasProcOther) {
      fillTrailingUnderscores(doc, pProc, p4.procOtherText);
    }

    // Стадія судового провадження
    var pStageNotOpened = nodes[findNodeIdx(nodes, 'судове провадження не відкривалося', { from: idxStage, to: idxSec2, minCheckboxes: 1 })];
    var pStageFirst = nodes[findNodeIdx(nodes, 'провадження в суді першої інстанції', { from: idxStage, to: idxSec2, minCheckboxes: 1 })];
    var pStageAppeal = nodes[findNodeIdx(nodes, 'апеляційне провадження', { from: idxStage, to: idxSec2, minCheckboxes: 1 })];
    var pStageCassation = nodes[findNodeIdx(nodes, 'касаційне провадження', { from: idxStage, to: idxSec2, minCheckboxes: 1 })];
    var pStageNewly = nodes[findNodeIdx(nodes, 'перегляд за нововиявленими', { from: idxStage, to: idxSec2, minCheckboxes: 1 })];
    var pStageOther = nodes[findNodeIdx(nodes, 'інше (вказати)', { from: idxStage, to: idxSec2, minCheckboxes: 1 })];
    setWordCheckbox(getParagraphCheckboxes(pStageNotOpened)[0], !!p4.stageNotOpened);
    setWordCheckbox(getParagraphCheckboxes(pStageFirst)[0], !!p4.stageFirst);
    setWordCheckbox(getParagraphCheckboxes(pStageAppeal)[0], !!p4.stageAppeal);
    setWordCheckbox(getParagraphCheckboxes(pStageCassation)[0], !!p4.stageCassation);
    setWordCheckbox(getParagraphCheckboxes(pStageNewly)[0], !!p4.stageNewlyDiscovered);
    var hasStageOther = !!(p4.stageOtherText && String(p4.stageOtherText).trim());
    setWordCheckbox(getParagraphCheckboxes(pStageOther)[0], !!(p4.stageOther || hasStageOther));
    if (hasStageOther) {
      fillTrailingUnderscores(doc, pStageOther, p4.stageOtherText);
    }

    // 2. Перша зустріч
    var pFirstMeet = nodes[findNodeIdx(nodes, 'дата проведення першої конфіденційної зустрічі', { from: idxSec2, to: idx31 })];
    var idxDelayLbl = findNodeIdx(nodes, 'причина відхилення', { from: idxSec2, to: idx31 });
    var pDelayReason = findNextUnderscoreLine(nodes, idxDelayLbl, 3);
    fillTrailingUnderscores(doc, pFirstMeet, formatDateDot(p4.firstMeetingDate || caseData.meetingDate));
    if (pDelayReason) fillUnderscoreBlock(doc, pDelayReason, p4.delayReason, { underline: false });

    // 3.1 Підготовлені документи
    var tblPrep = nodes[findNextTagIdx(nodes, idx31, 'tbl', null, true, 'Таблиця 3.1')];
    var prepRows = (p4.preparedDocs || []).filter(function (row) {
      return hasAnyNonEmpty(row, ['name', 'date', 'remarks']);
    });
    fillDynamicTable(doc, tblPrep, prepRows, function (rowEl, item) {
      var cells = getDirectChildrenByLocalName(rowEl, 'tc');
      setCellText(doc, cells[0], item.name);
      setCellText(doc, cells[1], formatDateDot(item.date));
      setCellText(doc, cells[2], item.remarks);
    });

    // 3.2 Представництво
    var tblRep = nodes[findNextTagIdx(nodes, idx32, 'tbl', null, true, 'Таблиця 3.2')];
    var repRows = (p4.representation || []).filter(function (row) {
      return hasAnyNonEmpty(row, ['date', 'authority', 'form', 'result']);
    });
    fillDynamicTable(doc, tblRep, repRows, function (rowEl, item) {
      var cells = getDirectChildrenByLocalName(rowEl, 'tc');
      setCellText(doc, cells[0], formatDateDot(item.date));
      setCellText(doc, cells[1], item.authority);
      setCellText(doc, cells[2], item.form);
      setCellText(doc, cells[3], item.result);
    });

    // 4. Звернення
    var tblAppeals = nodes[findNextTagIdx(nodes, idx4, 'tbl', null, true, 'Таблиця 4')];
    var appealRows = (p4.appeals || []).filter(function (row) {
      return hasAnyNonEmpty(row, ['dateReg', 'summary', 'measures']);
    });
    fillDynamicTable(doc, tblAppeals, appealRows, function (rowEl, item) {
      var cells = getDirectChildrenByLocalName(rowEl, 'tc');
      setCellText(doc, cells[0], item.dateReg);
      setCellText(doc, cells[1], item.summary);
      setCellText(doc, cells[2], item.measures);
    });

    // 5. Результати надання БВПД (3 фіксовані рядки)
    var tblResults = nodes[findNextTagIdx(nodes, idx5, 'tbl', null, true, 'Таблиця 5')];
    var resRows = getDirectChildrenByLocalName(tblResults, 'tr');
    if (resRows.length >= 3) {
      setCellText(doc, getDirectChildrenByLocalName(resRows[0], 'tc')[1], p4.resultSummary);
      setCellText(doc, getDirectChildrenByLocalName(resRows[1], 'tc')[1], p4.decisions);
      setCellText(doc, getDirectChildrenByLocalName(resRows[2], 'tc')[1], p4.furtherActions);
    }

    // 6. Зворотний зв'язок
    var pFbPropYes = nodes[findNodeIdx(nodes, 'клієнту запропоновано надати', { from: idx6, to: idx7, minCheckboxes: 1 })];
    var pFbPropNo = nodes[findNodeIdx(nodes, 'клієнту не запропоновано надати', { from: idx6, to: idx7, minCheckboxes: 1 })];
    var pFbFactRec = nodes[findNodeIdx(nodes, "зворотний зв'язок отримано", { from: idx6, to: idx7, minCheckboxes: 1 })];
    var pFbFactRef = nodes[findNodeIdx(nodes, 'клієнт відмовився надати', { from: idx6, to: idx7, minCheckboxes: 1 })];
    var pFbFactOther = nodes[findNodeIdx(nodes, 'не отримано з інших причин', { from: idx6, to: idx7, minCheckboxes: 1 })];
    var pFbDosAtt = nodes[findNodeIdx(nodes, 'долучено до досьє клієнта', { from: idx6, to: idx7, minCheckboxes: 1 })];
    var pFbDosNotAtt = nodes[findNodeIdx(nodes, 'не долучено (вказати причину)', { from: idx6, to: idx7, minCheckboxes: 1 })];

    setWordCheckbox(getParagraphCheckboxes(pFbPropYes)[0], p4.fbProposed === 'yes');
    setWordCheckbox(getParagraphCheckboxes(pFbPropNo)[0], p4.fbProposed === 'no');
    if (p4.fbProposed === 'no') {
      fillTrailingUnderscores(doc, pFbPropNo, p4.fbNotProposedReason);
    }

    setWordCheckbox(getParagraphCheckboxes(pFbFactRec)[0], p4.fbFact === 'received');
    setWordCheckbox(getParagraphCheckboxes(pFbFactRef)[0], p4.fbFact === 'refused');
    setWordCheckbox(getParagraphCheckboxes(pFbFactOther)[0], p4.fbFact === 'other');
    if (p4.fbFact === 'other') {
      fillTrailingUnderscores(doc, pFbFactOther, p4.fbOtherReason);
    }

    setWordCheckbox(getParagraphCheckboxes(pFbDosAtt)[0], p4.fbInDossier === 'attached');
    setWordCheckbox(getParagraphCheckboxes(pFbDosNotAtt)[0], p4.fbInDossier === 'not_attached');
    if (p4.fbInDossier === 'not_attached') {
      fillTrailingUnderscores(doc, pFbDosNotAtt, p4.fbNotAttachedReason);
    }

    // 7–8
    var pCompletion = findNextUnderscoreLine(nodes, idx7, 3);
    var pNotes = findNextUnderscoreLine(nodes, idx8, 3);
    if (pCompletion) fillUnderscoreBlock(doc, pCompletion, p4.completionGrounds, { underline: false });
    if (pNotes) fillUnderscoreBlock(doc, pNotes, p4.notes, { underline: false });

    // Дати складання та перевірки
    var reportParts = formatDateUkParts(p4.reportDate);
    if (reportParts) {
      fillInlineBlanks(doc, nodes[idxReportDate], [reportParts.day, reportParts.monthGen, reportParts.year2]);
    }
    var checkedParts = formatDateUkParts(p4.checkedDate);
    if (checkedParts) {
      fillInlineBlanks(doc, nodes[idxCheckedDate], [checkedParts.day, checkedParts.monthGen, checkedParts.year2]);
    }

    // Посилання на абзаци перед блоками підписів визначаємо динамічно відносно дат
    var empOldNodes = [];
    var empLastIdx = idxReportDate;
    for (var ei = idxReportDate + 1; ei < idxCheckedDate; ei++) {
      if (nodes[ei].localName === 'p' && normalizeAnchorText(getNodeText(nodes[ei])) !== '') {
        empOldNodes.push(nodes[ei]);
        empLastIdx = ei;
      }
    }
    var empAnchor = empOldNodes.length > 0 && nodes[empLastIdx + 1] ? nodes[empLastIdx + 1] : nodes[idxCheckedDate];
    var empRefRPr = empOldNodes.length > 0 ? getFirstRPrFromParagraph(empOldNodes[1] || empOldNodes[0]) : null;

    var sectIdx = findNodeIdx(nodes, function (_t, n) { return n.localName === 'sectPr'; }, { from: idxCheckedDate, required: false });
    var revLimit = sectIdx !== -1 ? sectIdx : nodes.length;
    var revOldNodes = [];
    var revLastIdx = idxCheckedDate;
    for (var ri = idxCheckedDate + 1; ri < revLimit; ri++) {
      if (nodes[ri].localName === 'p' && normalizeAnchorText(getNodeText(nodes[ri])) !== '') {
        revOldNodes.push(nodes[ri]);
        revLastIdx = ri;
      }
    }
    var revAnchor = (revOldNodes.length > 0 && nodes[revLastIdx + 1])
      ? nodes[revLastIdx + 1]
      : (sectIdx !== -1 ? nodes[sectIdx] : null);
    var revRefRPr = revOldNodes.length > 0 ? getFirstRPrFromParagraph(revOldNodes[1] || revOldNodes[0]) : null;

    var empPosLines = Array.isArray(profile.employeePositionLines)
      ? profile.employeePositionLines
      : String(profile.employeePositionText || '').split(/\r?\n/);
    var empSig = (profile.employeeSignatureName || '').trim() || deriveSignatureName(profile.employeePib);

    var revPosLines = Array.isArray(profile.reviewerPositionLines)
      ? profile.reviewerPositionLines
      : String(profile.reviewerPositionText || '').split(/\r?\n/);
    var revSig = (profile.reviewerSignatureName || '').trim();

    buildZvitSignatureBlock(doc, body, empAnchor, empOldNodes, empPosLines, empSig, empRefRPr);
    buildZvitSignatureBlock(doc, body, revAnchor, revOldNodes, revPosLines, revSig, revRefRPr);
  }

  // =========================================================================
  // РОБОЧІ ДНІ ТА ВАЛІДАЦІЯ ДАНИХ СПРАВИ
  // =========================================================================
  function parseIsoDateUtc(iso) {
    if (!iso || typeof iso !== 'string') return null;
    var m = iso.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return null;
    var y = parseInt(m[1], 10);
    var mo = parseInt(m[2], 10) - 1;
    var d = parseInt(m[3], 10);
    var dt = new Date(Date.UTC(y, mo, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo || dt.getUTCDate() !== d) return null;
    return dt.getTime();
  }

  function countWorkingDays(fromIso, toIso) {
    var fromMs = parseIsoDateUtc(fromIso);
    var toMs = parseIsoDateUtc(toIso);
    if (fromMs === null || toMs === null) return null;
    if (fromMs === toMs) return 0;

    var DAY_MS = 86400000;
    var step = toMs > fromMs ? 1 : -1;
    var count = 0;
    for (var cur = fromMs + step * DAY_MS; step > 0 ? cur <= toMs : cur >= toMs; cur += step * DAY_MS) {
      var dow = new Date(cur).getUTCDay();
      if (dow !== 0 && dow !== 6) {
        count += step;
      }
    }
    return count;
  }

  function validateCaseForDocs(docIds, caseData, profile) {
    var ids = Array.isArray(docIds) ? docIds : [docIds];
    var c = caseData || {};
    var p = profile || {};
    var p1 = c.dodatok1 || {};
    var p2 = c.dodatok2 || {};
    var p4 = c.dodatok4 || {};
    var warnings = [];

    var hasTitul = ids.indexOf('titul') !== -1;
    var hasD1 = ids.indexOf('dodatok1') !== -1;
    var hasD2 = ids.indexOf('dodatok2') !== -1;
    var hasD4 = ids.indexOf('dodatok4') !== -1;
    var t = c.titul || {};

    if (!String(c.clientPib || '').trim()) {
      warnings.push({ message: 'Не вказано П.І.Б. клієнта.', tab: 'common', fieldId: 'common_clientPib' });
    }
    if ((hasTitul || hasD1 || hasD2 || hasD4) && !String(p.employeePib || '').trim()) {
      warnings.push({ message: 'У профілі не вказано П.І.Б. уповноваженого працівника.', tab: 'profile', fieldId: 'prof_employeePib' });
    }
    if ((hasTitul || hasD1 || hasD4) && !String(c.kiasNumber || '').trim()) {
      warnings.push({ message: 'Не вказано реєстраційний номер справи у КІАС.', tab: 'common', fieldId: 'common_kiasNumber' });
    }
    if ((hasTitul || hasD2 || hasD4) && (!String(c.orderDate || '').trim() || !String(c.orderNumber || '').trim())) {
      warnings.push({
        message: 'Не заповнено дату або номер наказу про уповноваження.',
        tab: 'common',
        fieldId: !String(c.orderDate || '').trim() ? 'common_orderDate' : 'common_orderNumber'
      });
    }

    if (hasTitul) {
      if (!String(t.orderGrantDate || '').trim() || !String(t.orderGrantNumber || '').trim()) {
        warnings.push({
          message: 'На Титульному аркуші не заповнено дату або номер наказу про надання БВПД.',
          tab: 'titul',
          fieldId: !String(t.orderGrantDate || '').trim() ? 'titul_orderGrantDate' : 'titul_orderGrantNumber'
        });
      }
      if (!String(t.orderClientName || '').trim()) {
        warnings.push({ message: 'На Титульному аркуші не вказано клієнта у наказах (напр. О.М. Коваленко).', tab: 'titul', fieldId: 'titul_orderClientName' });
      }
      if (t.serviceType === 'здійснення представництва інтересів' && !String(t.courtName || '').trim()) {
        warnings.push({ message: 'На Титульному аркуші обрано представництво, але не вказано орган/суд.', tab: 'titul', fieldId: 'titul_courtName' });
      }
    }

    if (hasD1) {
      if (!String(c.meetingDate || '').trim()) {
        warnings.push({ message: 'Не вказано дату конфіденційної зустрічі.', tab: 'common', fieldId: 'common_meetingDate' });
      }
      if (!String(c.meetingPlace || '').trim()) {
        warnings.push({ message: 'Не вказано місце проведення конфіденційної зустрічі.', tab: 'common', fieldId: 'common_meetingPlace' });
      }
      if (p1.meetingType === 'repeat' && !String(p1.repeatNumber || '').trim()) {
        warnings.push({ message: 'У Протоколі обрано «повторна зустріч», але не вказано її номер.', tab: 'dodatok1', fieldId: 'p1_repeatNumber' });
      }
      if (p1.recording === 'yes' && !String(p1.recordingMethod || '').trim()) {
        warnings.push({ message: 'У Протоколі позначено фіксацію зустрічі, але не вказано спосіб фіксації.', tab: 'dodatok1', fieldId: 'p1_recordingMethod' });
      }
      if (p1.refusedSign === 'yes' && !String(p1.refusalReason || '').trim()) {
        warnings.push({ message: 'У Протоколі позначено відмову клієнта від підпису, але не вказано причину.', tab: 'dodatok1', fieldId: 'p1_refusalReason' });
      }
    }

    if (hasD2) {
      var hasDocs = (p2.docs || []).some(function (row) {
        return hasAnyNonEmpty(row, ['name', 'pages', 'notes']);
      });
      if (!hasDocs) {
        warnings.push({ message: 'В Акті (Додаток 2) перелік переданих/отриманих копій документів порожній.', tab: 'dodatok2', fieldId: 'btnAddP2Doc' });
      }
    }

    if (hasD4) {
      if (!p4.serviceDrafting && !p4.serviceRepresentation) {
        warnings.push({ message: 'У Звіті (Додаток 4) не обрано жодного виду послуги.', tab: 'dodatok4', fieldId: 'tab-dodatok4' });
      }
      var refMeetingDate = String(p4.firstMeetingDate || c.meetingDate || '').trim();
      if (String(p4.reportDate || '').trim() && refMeetingDate && String(p4.reportDate).trim() < refMeetingDate) {
        warnings.push({ message: 'Дата складання Звіту раніша за дату першої зустрічі.', tab: 'dodatok4', fieldId: 'p4_reportDate' });
      }
    }

    if (String(c.orderDate || '').trim() && String(c.meetingDate || '').trim()) {
      var wd = countWorkingDays(c.orderDate, c.meetingDate);
      if (wd !== null) {
        if (wd < 0) {
          warnings.push({ message: 'Дата конфіденційної зустрічі раніша за дату наказу про уповноваження.', tab: 'common', fieldId: 'common_meetingDate' });
        } else if (hasD1 && p1.dateAgreed === 'within7' && wd > 7) {
          warnings.push({ message: 'Між наказом і зустріччю ' + wd + ' роб. дн., але у Протоколі обрано «у межах 7 робочих днів».', tab: 'dodatok1', fieldId: 'tab-dodatok1' });
        } else if (hasD1 && p1.dateAgreed === 'beyond7' && wd <= 7) {
          warnings.push({ message: 'Між наказом і зустріччю ' + wd + ' роб. дн., але у Протоколі обрано «поза межами 7 робочих днів».', tab: 'dodatok1', fieldId: 'tab-dodatok1' });
        }
      }
    }

    return warnings;
  }

  // =========================================================================
  // ГЕНЕРАЦІЯ ТИТУЛЬНОГО АРКУША (ДОСЬЄ) У НАТИВНОМУ ФОРМАТІ DOCX (OOXML)
  // =========================================================================
  var TITUL_STATIC_ENTRIES = {
    '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
      '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
      '<Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>' +
      '</Types>',
    '_rels/.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
      '</Relationships>',
    'word/_rels/document.xml.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
      '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>' +
      '</Relationships>',
    'word/styles.xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
      '<w:docDefaults><w:rPrDefault><w:rPr>' +
      '<w:rFonts w:ascii="Times New Roman" w:eastAsia="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/>' +
      '<w:lang w:val="uk-UA" w:eastAsia="uk-UA" w:bidi="ar-SA"/>' +
      '</w:rPr></w:rPrDefault><w:pPrDefault/></w:docDefaults>' +
      '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/><w:rPr><w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr></w:style>' +
      '</w:styles>',
    'word/settings.xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
      '<w:defaultTabStop w:val="720"/>' +
      '<w:noPunctuationKerning/>' +
      '<w:characterSpacingControl w:val="doNotCompress"/>' +
      '<w:compat><w:doNotSnapToGridInCell/><w:doNotWrapTextWithPunct/><w:doNotUseEastAsianBreakRules/><w:growAutofit/>' +
      '<w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/>' +
      '</w:compat></w:settings>'
  };

  function createTitulRPr(doc, szHalfPt, bold) {
    var rPr = createWEl(doc, 'rPr');
    var fonts = createWEl(doc, 'rFonts');
    fonts.setAttributeNS(W_NS, 'w:ascii', 'Times New Roman');
    fonts.setAttributeNS(W_NS, 'w:eastAsia', 'Times New Roman');
    fonts.setAttributeNS(W_NS, 'w:hAnsi', 'Times New Roman');
    fonts.setAttributeNS(W_NS, 'w:cs', 'Times New Roman');
    rPr.appendChild(fonts);
    if (bold) {
      rPr.appendChild(createWEl(doc, 'b'));
      rPr.appendChild(createWEl(doc, 'bCs'));
    }
    var sz = createWEl(doc, 'sz');
    sz.setAttributeNS(W_NS, 'w:val', String(szHalfPt || 24));
    var szCs = createWEl(doc, 'szCs');
    szCs.setAttributeNS(W_NS, 'w:val', String(szHalfPt || 24));
    rPr.appendChild(sz);
    rPr.appendChild(szCs);
    var lang = createWEl(doc, 'lang');
    lang.setAttributeNS(W_NS, 'w:val', 'uk-UA');
    rPr.appendChild(lang);
    return rPr;
  }

  function createTitulParagraph(doc, opts) {
    opts = opts || {};
    var p = createWEl(doc, 'p');
    var pPr = createWEl(doc, 'pPr');
    var spacing = createWEl(doc, 'spacing');
    spacing.setAttributeNS(W_NS, 'w:before', String(opts.before || 0));
    spacing.setAttributeNS(W_NS, 'w:beforeAutospacing', '0');
    spacing.setAttributeNS(W_NS, 'w:after', String(opts.after || 0));
    spacing.setAttributeNS(W_NS, 'w:afterAutospacing', '0');
    pPr.appendChild(spacing);

    if (opts.indLeft) {
      var ind = createWEl(doc, 'ind');
      ind.setAttributeNS(W_NS, 'w:left', String(opts.indLeft));
      pPr.appendChild(ind);
    }
    if (opts.jc) {
      var jc = createWEl(doc, 'jc');
      jc.setAttributeNS(W_NS, 'w:val', opts.jc);
      pPr.appendChild(jc);
    }
    var defaultSz = opts.sz || (opts.runs && opts.runs[0] && opts.runs[0].sz) || 24;
    pPr.appendChild(createTitulRPr(doc, defaultSz, !!opts.bold));
    p.appendChild(pPr);

    var runs = opts.runs && opts.runs.length > 0 ? opts.runs : [{ text: '\u00A0', sz: defaultSz, bold: false }];
    for (var i = 0; i < runs.length; i++) {
      var spec = runs[i];
      var r = createWEl(doc, 'r');
      r.appendChild(createTitulRPr(doc, spec.sz || defaultSz, !!spec.bold));
      var t = createWEl(doc, 't');
      t.setAttributeNS(XML_NS, 'xml:space', 'preserve');
      t.textContent = String(spec.text || '');
      r.appendChild(t);
      p.appendChild(r);
    }
    return p;
  }

  function buildTitulDocumentXml(caseData, profile) {
    var doc = global.document.implementation.createDocument(W_NS, 'w:document', null);
    var root = doc.documentElement;
    root.setAttribute('xmlns:w', W_NS);
    root.setAttribute('xmlns:w14', W14_NS);
    var body = createWEl(doc, 'body');
    root.appendChild(body);

    var c = caseData || {};
    var p = profile || {};
    var t = c.titul || {};

    var kias = String(c.kiasNumber || '').trim() || '___________________';
    var clientPib = String(c.clientPib || '').trim();
    var clientParts = clientPib ? clientPib.split(/\s+/).filter(Boolean) : [];
    var clientLastName = clientParts.length > 0 ? clientParts[0] : '___________________';
    var clientFirstMid = clientParts.length > 1 ? clientParts.slice(1).join(' ') : '';

    var order1Number = String(t.orderGrantNumber || '').trim() || '________________';
    var order1Date = formatDateUkFull(t.orderGrantDate);
    var order2Number = String(c.orderNumber || '').trim() || '________________';
    var order2Date = formatDateUkFull(c.orderDate);
    var orderClient = String(t.orderClientName || '').trim() || deriveOrderClientName(clientPib) || '___________________';

    var empName = String(p.employeePib || '').trim() || '___________________';
    var empPos = String(p.employeeRole || 'юрист/начальник').trim();
    var rawBureau = String(p.bureauName || '').trim();
    var empBureauPart = (rawBureau && rawBureau !== 'назва бюро') ? (' ' + rawBureau) : '';

    var serviceType = String(t.serviceType || 'складення документів процесуального характеру').trim();
    var disputeSubject = String(t.disputeSubject || '').trim() ||
      String(c.issueSummary || '').trim() ||
      '____________________________________________________________________';

    var isRep = serviceType === 'здійснення представництва інтересів';
    var courtName = String(t.courtName || '').trim() || '_______________________________';
    var caseNumber = String(t.caseNumber || '').trim() || '_____________';
    var proceedingNumber = String(t.proceedingNumber || '').trim() || '_____________';

    var startDate = formatDateUkQuoted(t.startDate);
    var endDate = formatDateUkQuoted(t.endDate);

    // Шапка установи
    body.appendChild(createTitulParagraph(doc, {
      jc: 'center',
      sz: 28,
      runs: [{ text: 'ПІВДЕННИЙ МІЖРЕГІОНАЛЬНИЙ ЦЕНТР З НАДАННЯ БЕЗОПЛАТНОЇ ПРАВНИЧОЇ ДОПОМОГИ', sz: 28, bold: true }]
    }));
    body.appendChild(createTitulParagraph(doc, { sz: 28 }));
    body.appendChild(createTitulParagraph(doc, {
      jc: 'center',
      runs: [{ text: 'ПІВДЕННЕ УПРАВЛІННЯ НАДАННЯ БЕЗОПЛАТНОЇ ПРАВНИЧОЇ ДОПОМОГИ', sz: 24, bold: true }]
    }));
    body.appendChild(createTitulParagraph(doc, { sz: 24 }));
    body.appendChild(createTitulParagraph(doc, {
      jc: 'center',
      runs: [{ text: 'ОДЕСЬКИЙ ВІДДІЛ НАДАННЯ БЕЗОПЛАТНОЇ ПРАВНИЧОЇ ДОПОМОГИ', sz: 24, bold: true }]
    }));
    body.appendChild(createTitulParagraph(doc, { sz: 24 }));
    body.appendChild(createTitulParagraph(doc, { sz: 24 }));
    body.appendChild(createTitulParagraph(doc, {
      jc: 'center',
      sz: 40,
      runs: [{ text: 'ДОСЬЄ', sz: 40, bold: true }]
    }));
    body.appendChild(createTitulParagraph(doc, { sz: 24 }));

    // Реквізити справи та наказів
    body.appendChild(createTitulParagraph(doc, {
      jc: 'left',
      runs: [
        { text: 'Реєстраційний номер справи КІАС:', sz: 24, bold: true },
        { text: ' \u00A0' + kias + '\u00A0.', sz: 24, bold: false }
      ]
    }));

    body.appendChild(createTitulParagraph(doc, {
      jc: 'both',
      before: 200,
      runs: [{
        text: 'Наказ Південного міжрегіонального центру з надання безоплатної правничої допомоги від ' +
          order1Date + ' року № \u00A0' + order1Number + '\u00A0 «Про надання безоплатної вторинної правничої допомоги ' +
          orderClient + '».',
        sz: 24
      }]
    }));

    body.appendChild(createTitulParagraph(doc, {
      jc: 'both',
      before: 200,
      runs: [{
        text: 'Наказ Південного міжрегіонального центру з надання безоплатної правничої допомоги від ' +
          order2Date + ' року № \u00A0' + order2Number + '\u00A0 «Про уповноваження працівника Південного міжрегіонального центру з надання безоплатної правничої допомоги для надання безоплатної вторинної правничої допомоги ' +
          orderClient + '».',
        sz: 24
      }]
    }));

    body.appendChild(createTitulParagraph(doc, {
      jc: 'both',
      before: 200,
      runs: [
        { text: 'Уповноважений працівник:', sz: 24, bold: true },
        {
          text: ' ' + empName + ', ' + empPos + empBureauPart +
            ' Одеського відділу надання безоплатної правничої допомоги Південного управління надання безоплатної правничої допомоги Південного міжрегіонального центру з надання безоплатної правничої допомоги.',
          sz: 24
        }
      ]
    }));

    // 3 інтервали перед ПІБ клієнта
    body.appendChild(createTitulParagraph(doc, { sz: 24 }));
    body.appendChild(createTitulParagraph(doc, { sz: 24 }));
    body.appendChild(createTitulParagraph(doc, { sz: 24 }));

    body.appendChild(createTitulParagraph(doc, {
      jc: 'center',
      sz: 72,
      bold: true,
      runs: [{ text: clientLastName, sz: 72, bold: true }]
    }));
    if (clientFirstMid) {
      body.appendChild(createTitulParagraph(doc, {
        jc: 'center',
        sz: 72,
        bold: true,
        runs: [{ text: clientFirstMid, sz: 72, bold: true }]
      }));
    }

    // 3 інтервали після ПІБ клієнта
    body.appendChild(createTitulParagraph(doc, { sz: 24 }));
    body.appendChild(createTitulParagraph(doc, { sz: 24 }));
    body.appendChild(createTitulParagraph(doc, { sz: 24 }));

    body.appendChild(createTitulParagraph(doc, {
      jc: 'left',
      runs: [
        { text: 'Вид правничої послуги:', sz: 24, bold: true },
        { text: ' ' + serviceType, sz: 24 }
      ]
    }));

    body.appendChild(createTitulParagraph(doc, {
      jc: 'both',
      before: 200,
      runs: [
        { text: 'Суть спору:', sz: 24, bold: true },
        { text: ' ' + disputeSubject, sz: 24 }
      ]
    }));

    if (isRep) {
      body.appendChild(createTitulParagraph(doc, {
        jc: 'left',
        before: 300,
        runs: [
          { text: 'Орган, в якому перебуває провадження:', sz: 24, bold: true },
          { text: ' ' + courtName, sz: 24 }
        ]
      }));
      body.appendChild(createTitulParagraph(doc, { sz: 24 }));
      body.appendChild(createTitulParagraph(doc, {
        jc: 'left',
        runs: [
          { text: '№ справи:', sz: 24, bold: true },
          { text: ' ' + caseNumber + '\u00A0\u00A0\u00A0\u00A0', sz: 24 },
          { text: '№ провадження:', sz: 24, bold: true },
          { text: ' ' + proceedingNumber, sz: 24 }
        ]
      }));
    }

    // Блок строків ліворуч (відступ 50 twips, інтервал перед 1200 twips, розмір 10pt / sz=20)
    body.appendChild(createTitulParagraph(doc, {
      jc: 'left',
      before: 1200,
      indLeft: 50,
      sz: 20,
      runs: [{ text: 'Почато: ' + startDate + ' р.', sz: 20 }]
    }));
    body.appendChild(createTitulParagraph(doc, {
      jc: 'left',
      before: 0,
      indLeft: 50,
      sz: 20,
      runs: [{ text: 'Закінчено: ' + endDate + ' р.', sz: 20 }]
    }));
    body.appendChild(createTitulParagraph(doc, {
      jc: 'left',
      before: 300,
      indLeft: 50,
      sz: 20,
      runs: [{ text: 'Термін зберігання – 3 р.1, ст. 89', sz: 20 }]
    }));

    // Поля сторінки А4 (11907 × 16840 twips): верх/низ 1.5см (851), право 1см (567), ліво 2.5см (1418)
    var sectPr = createWEl(doc, 'sectPr');
    var pgSz = createWEl(doc, 'pgSz');
    pgSz.setAttributeNS(W_NS, 'w:w', '11907');
    pgSz.setAttributeNS(W_NS, 'w:h', '16840');
    var pgMar = createWEl(doc, 'pgMar');
    pgMar.setAttributeNS(W_NS, 'w:top', '851');
    pgMar.setAttributeNS(W_NS, 'w:right', '567');
    pgMar.setAttributeNS(W_NS, 'w:bottom', '851');
    pgMar.setAttributeNS(W_NS, 'w:left', '1418');
    pgMar.setAttributeNS(W_NS, 'w:header', '708');
    pgMar.setAttributeNS(W_NS, 'w:footer', '708');
    pgMar.setAttributeNS(W_NS, 'w:gutter', '0');
    var cols = createWEl(doc, 'cols');
    cols.setAttributeNS(W_NS, 'w:space', '708');
    var docGrid = createWEl(doc, 'docGrid');
    docGrid.setAttributeNS(W_NS, 'w:linePitch', '360');
    sectPr.appendChild(pgSz);
    sectPr.appendChild(pgMar);
    sectPr.appendChild(cols);
    sectPr.appendChild(docGrid);
    body.appendChild(sectPr);

    return serializeDocXml(doc);
  }

  async function generateTitulDocx(caseData, profileData) {
    if (!global.ZipWriter) {
      throw new Error('Модуль ZipWriter не завантажений.');
    }
    var staticMap = await getPreparedStaticMap('titul', TITUL_STATIC_ENTRIES);
    var docXml = buildTitulDocumentXml(caseData, profileData);
    var zipEntries = [
      { name: '[Content_Types].xml', prepared: staticMap['[Content_Types].xml'] },
      { name: '_rels/.rels', prepared: staticMap['_rels/.rels'] },
      { name: 'word/_rels/document.xml.rels', prepared: staticMap['word/_rels/document.xml.rels'] },
      { name: 'word/styles.xml', prepared: staticMap['word/styles.xml'] },
      { name: 'word/settings.xml', prepared: staticMap['word/settings.xml'] },
      { name: 'word/document.xml', data: docXml }
    ];
    var blob = await global.ZipWriter.createZipBlob(
      zipEntries,
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    );
    return {
      blob: blob,
      filename: buildOutputFilename('titul', caseData)
    };
  }

  // =========================================================================
  // ГЕНЕРАЦІЯ DOCX ТА ПАКЕТА ZIP (З КЕШУВАННЯМ СТАТИЧНИХ ЧАСТИН ШАБЛОНІВ)
  // =========================================================================
  var staticEntryCache = {};

  async function getPreparedStaticMap(docId, templateEntries) {
    if (staticEntryCache[docId]) {
      return staticEntryCache[docId];
    }
    var keys = Object.keys(templateEntries).filter(function (k) {
      return k !== 'word/document.xml';
    });
    var pairs = await Promise.all(keys.map(function (entryName) {
      return global.ZipWriter.prepareEntry({
        name: entryName,
        data: templateEntries[entryName]
      }).then(function (prepared) {
        return [entryName, prepared];
      });
    }));
    var map = {};
    for (var i = 0; i < pairs.length; i++) {
      map[pairs[i][0]] = pairs[i][1];
    }
    staticEntryCache[docId] = map;
    return map;
  }

  function buildFilledDocument(docId, caseData, profileData) {
    var safeCase = caseData || {};
    var safeProfile = profileData || {};

    if (!global.DOCX_TEMPLATES || !global.DOCX_TEMPLATES[docId]) {
      throw new Error('Шаблон "' + docId + '" не знайдено у window.DOCX_TEMPLATES.');
    }

    var templateEntries = global.DOCX_TEMPLATES[docId];
    var docXmlStr = templateEntries['word/document.xml'];
    if (!docXmlStr) {
      throw new Error('У шаблоні "' + docId + '" відсутній word/document.xml.');
    }

    var doc = parseXml(docXmlStr);

    if (docId === 'dodatok1') {
      fillDodatok1(doc, safeCase, safeProfile);
    } else if (docId === 'dodatok2') {
      fillDodatok2(doc, safeCase, safeProfile);
    } else if (docId === 'dodatok3') {
      fillDodatok3(doc, safeCase, safeProfile);
    } else if (docId === 'dodatok4') {
      fillDodatok4(doc, safeCase, safeProfile);
    } else {
      throw new Error('Невідомий ідентифікатор документа: ' + docId);
    }

    return {
      doc: doc,
      stylesXml: templateEntries['word/styles.xml'] || ''
    };
  }

  async function generateDocx(docId, caseData, profileData) {
    var safeCase = caseData || {};
    var safeProfile = profileData || {};

    if (docId === 'titul') {
      return generateTitulDocx(safeCase, safeProfile);
    }

    if (!global.ZipWriter) {
      throw new Error('Модуль ZipWriter не завантажений.');
    }

    var built = buildFilledDocument(docId, safeCase, safeProfile);
    var templateEntries = global.DOCX_TEMPLATES[docId];
    var staticMapPromise = getPreparedStaticMap(docId, templateEntries);
    var updatedDocXml = serializeDocXml(built.doc);
    var staticMap = await staticMapPromise;
    var zipEntries = [];
    var keys = Object.keys(templateEntries);
    for (var i = 0; i < keys.length; i++) {
      var entryName = keys[i];
      if (entryName === 'word/document.xml') {
        zipEntries.push({
          name: entryName,
          data: updatedDocXml
        });
      } else {
        zipEntries.push({
          name: entryName,
          prepared: staticMap[entryName]
        });
      }
    }

    var blob = await global.ZipWriter.createZipBlob(
      zipEntries,
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    );

    return {
      blob: blob,
      filename: buildOutputFilename(docId, safeCase)
    };
  }

  async function generateBatchZip(docIds, caseData, profileData) {
    if (!Array.isArray(docIds) || docIds.length === 0) {
      throw new Error('Оберіть хоча б один документ для генерації.');
    }
    var zipEntries = [];
    for (var i = 0; i < docIds.length; i++) {
      var generated = await generateDocx(docIds[i], caseData, profileData);
      var buf = await generated.blob.arrayBuffer();
      zipEntries.push({
        name: generated.filename,
        data: new Uint8Array(buf),
        store: true
      });
    }
    var zipBlob = await global.ZipWriter.createZipBlob(zipEntries, 'application/zip');
    return {
      blob: zipBlob,
      filename: buildBatchZipFilename(caseData)
    };
  }

  global.DocxEngine = {
    buildFilledDocument: buildFilledDocument,
    generateDocx: generateDocx,
    generateBatchZip: generateBatchZip,
    formatDateDot: formatDateDot,
    formatDateSlash: formatDateSlash,
    formatDateUkParts: formatDateUkParts,
    formatDateUkFull: formatDateUkFull,
    formatDateUkQuoted: formatDateUkQuoted,
    countWorkingDays: countWorkingDays,
    validateCaseForDocs: validateCaseForDocs,
    deriveInitials: deriveInitials,
    deriveOrderClientName: deriveOrderClientName,
    deriveSignatureName: deriveSignatureName,
    buildOutputFilename: buildOutputFilename,
    buildBatchZipFilename: buildBatchZipFilename
  };
})(window);
