(function (global) {
  'use strict';

  var W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  var PAGE_W = 794;
  var PAGE_H = 1123;
  var DEFAULT_PG_W = 11906;
  var DEFAULT_PG_H = 16838;

  var docDefaultsCache = {};
  var observedViewports = new WeakSet();
  var sharedResizeObserver = null;

  function getDirectChildren(parent, localName) {
    var out = [];
    if (!parent) return out;
    var ch = parent.childNodes;
    for (var i = 0; i < ch.length; i++) {
      if (ch[i].nodeType === 1 && (!localName || ch[i].localName === localName)) {
        out.push(ch[i]);
      }
    }
    return out;
  }

  function getFirstDirectChild(parent, localName) {
    if (!parent) return null;
    var ch = parent.childNodes;
    for (var i = 0; i < ch.length; i++) {
      if (ch[i].nodeType === 1 && ch[i].localName === localName) {
        return ch[i];
      }
    }
    return null;
  }

  function getWAttr(el, attrLocal) {
    if (!el) return '';
    return el.getAttributeNS(W_NS, attrLocal) || el.getAttribute('w:' + attrLocal) || el.getAttribute(attrLocal) || '';
  }

  function parseBoolProp(el) {
    if (!el) return false;
    var v = getWAttr(el, 'val');
    if (!v) return true;
    return v !== '0' && v.toLowerCase() !== 'false' && v.toLowerCase() !== 'off';
  }

  function parseDocDefaults(docId, stylesXml) {
    if (docId && docDefaultsCache[docId]) {
      return docDefaultsCache[docId];
    }
    var defaults = {
      szHalfPt: 24,
      spacingBefore: 0,
      spacingAfter: 0,
      line: 240,
      lineRule: 'auto'
    };
    if (stylesXml) {
      try {
        var sDoc = new DOMParser().parseFromString(stylesXml, 'application/xml');
        var dd = sDoc.getElementsByTagNameNS(W_NS, 'docDefaults')[0];
        if (dd) {
          var rPrDef = getFirstDirectChild(dd, 'rPrDefault');
          var defRPr = rPrDef ? getFirstDirectChild(rPrDef, 'rPr') : null;
          if (defRPr) {
            var szEl = getFirstDirectChild(defRPr, 'sz');
            var szVal = szEl ? parseInt(getWAttr(szEl, 'val'), 10) : NaN;
            if (!isNaN(szVal) && szVal > 0) {
              defaults.szHalfPt = szVal;
            }
          }
          var pPrDef = getFirstDirectChild(dd, 'pPrDefault');
          var defPPr = pPrDef ? getFirstDirectChild(pPrDef, 'pPr') : null;
          if (defPPr) {
            var spEl = getFirstDirectChild(defPPr, 'spacing');
            if (spEl) {
              var sb = parseInt(getWAttr(spEl, 'before'), 10);
              var sa = parseInt(getWAttr(spEl, 'after'), 10);
              var sl = parseInt(getWAttr(spEl, 'line'), 10);
              var lr = getWAttr(spEl, 'lineRule');
              if (!isNaN(sb)) defaults.spacingBefore = sb;
              if (!isNaN(sa)) defaults.spacingAfter = sa;
              if (!isNaN(sl) && sl > 0) defaults.line = sl;
              if (lr) defaults.lineRule = lr;
            }
          }
        }
      } catch (e) {}
    }
    if (docId) {
      docDefaultsCache[docId] = defaults;
    }
    return defaults;
  }

  function extractPageGeometry(doc) {
    var pgW = DEFAULT_PG_W;
    var pgH = DEFAULT_PG_H;
    var marTopTw = 851;
    var marRightTw = 567;
    var marBottomTw = 851;
    var marLeftTw = 1417;

    var sectPrs = doc.getElementsByTagNameNS(W_NS, 'sectPr');
    var sectPr = sectPrs.length > 0 ? sectPrs[sectPrs.length - 1] : null;
    if (sectPr) {
      var pgSz = getFirstDirectChild(sectPr, 'pgSz');
      if (pgSz) {
        var w = parseInt(getWAttr(pgSz, 'w'), 10);
        var h = parseInt(getWAttr(pgSz, 'h'), 10);
        if (!isNaN(w) && w > 0) pgW = w;
        if (!isNaN(h) && h > 0) pgH = h;
      }
      var pgMar = getFirstDirectChild(sectPr, 'pgMar');
      if (pgMar) {
        var mt = parseInt(getWAttr(pgMar, 'top'), 10);
        var mr = parseInt(getWAttr(pgMar, 'right'), 10);
        var mb = parseInt(getWAttr(pgMar, 'bottom'), 10);
        var ml = parseInt(getWAttr(pgMar, 'left'), 10);
        if (!isNaN(mt)) marTopTw = mt;
        if (!isNaN(mr)) marRightTw = mr;
        if (!isNaN(mb)) marBottomTw = mb;
        if (!isNaN(ml)) marLeftTw = ml;
      }
    }

    var scale = PAGE_W / pgW;
    var pageH = Math.round(pgH * scale) || PAGE_H;
    var marTop = Math.round(marTopTw * scale);
    var marRight = Math.round(marRightTw * scale);
    var marBottom = Math.round(marBottomTw * scale);
    var marLeft = Math.round(marLeftTw * scale);

    return {
      pgW: pgW,
      pgH: pgH,
      pageW: PAGE_W,
      pageH: pageH,
      twipToPx: function (tw) {
        return (Number(tw) || 0) * scale;
      },
      marTop: marTop,
      marRight: marRight,
      marBottom: marBottom,
      marLeft: marLeft,
      contentW: Math.max(200, PAGE_W - marLeft - marRight),
      contentH: Math.max(200, pageH - marTop - marBottom)
    };
  }

  function extractRunStyle(rPr, fallbackRPr, defaults) {
    var bold = false;
    var italic = false;
    var underline = false;
    var szHalfPt = defaults.szHalfPt || 24;
    var color = '';

    var sources = [fallbackRPr, rPr];
    for (var s = 0; s < sources.length; s++) {
      var pr = sources[s];
      if (!pr) continue;
      var bEl = getFirstDirectChild(pr, 'b') || getFirstDirectChild(pr, 'bCs');
      if (bEl) bold = parseBoolProp(bEl);
      var iEl = getFirstDirectChild(pr, 'i') || getFirstDirectChild(pr, 'iCs');
      if (iEl) italic = parseBoolProp(iEl);
      var uEl = getFirstDirectChild(pr, 'u');
      if (uEl) {
        var uVal = getWAttr(uEl, 'val');
        underline = uVal !== 'none';
      }
      var szEl = getFirstDirectChild(pr, 'sz') || getFirstDirectChild(pr, 'szCs');
      if (szEl) {
        var szNum = parseInt(getWAttr(szEl, 'val'), 10);
        if (!isNaN(szNum) && szNum > 0) szHalfPt = szNum;
      }
      var cEl = getFirstDirectChild(pr, 'color');
      if (cEl) {
        var cVal = getWAttr(cEl, 'val');
        if (cVal && cVal.toLowerCase() !== 'auto') color = cVal;
      }
    }

    return {
      bold: bold,
      italic: italic,
      underline: underline,
      szHalfPt: szHalfPt,
      fontSizePx: (szHalfPt / 2) * (96 / 72),
      color: color
    };
  }

  function createCheckboxEl(isChecked) {
    var span = document.createElement('span');
    span.className = 'docx-cb' + (isChecked ? ' is-checked' : '');
    span.textContent = isChecked ? '☑' : '☐';
    return span;
  }

  function appendStyledText(parent, text, styleObj, wrapCheckboxGlyphs) {
    if (!text) return;
    var hasStyle = styleObj.bold || styleObj.italic || styleObj.underline || styleObj.fontSizePx;
    var makeWrapper = function () {
      var sp = document.createElement('span');
      if (styleObj.bold) sp.style.fontWeight = '700';
      if (styleObj.italic) sp.style.fontStyle = 'italic';
      if (styleObj.underline) {
        sp.style.textDecoration = 'underline';
        sp.style.textUnderlineOffset = '2px';
      }
      sp.style.fontSize = styleObj.fontSizePx.toFixed(2) + 'px';
      if (styleObj.color && styleObj.color !== '000000' && styleObj.color !== '00000A' && styleObj.color !== '0E0E0E') {
        sp.style.color = '#' + styleObj.color;
      }
      return sp;
    };

    if (wrapCheckboxGlyphs && (text.indexOf('☐') !== -1 || text.indexOf('☑') !== -1)) {
      for (var i = 0; i < text.length; i++) {
        var ch = text.charAt(i);
        if (ch === '☑' || ch === '☐') {
          parent.appendChild(createCheckboxEl(ch === '☑'));
        } else {
          var buf = ch;
          while (i + 1 < text.length && text.charAt(i + 1) !== '☐' && text.charAt(i + 1) !== '☑') {
            i++;
            buf += text.charAt(i);
          }
          var el = hasStyle ? makeWrapper() : document.createElement('span');
          el.appendChild(document.createTextNode(buf));
          parent.appendChild(el);
        }
      }
      return;
    }

    var target = hasStyle ? makeWrapper() : document.createElement('span');
    target.appendChild(document.createTextNode(text));
    parent.appendChild(target);
  }

  function isWordCheckboxChecked(cbEl) {
    if (!cbEl) return false;
    var checkedEl = getFirstDirectChild(cbEl, 'checked');
    if (checkedEl) {
      return parseBoolProp(checkedEl);
    }
    var defEl = getFirstDirectChild(cbEl, 'default');
    if (defEl) {
      return getWAttr(defEl, 'val') === '1';
    }
    return false;
  }

  function renderRunInto(rEl, containerEl, pRPr, defaults, fieldState, wrapCheckboxGlyphs) {
    var rPr = getFirstDirectChild(rEl, 'rPr');
    var styleObj = extractRunStyle(rPr, pRPr, defaults);
    var ch = rEl.childNodes;
    var emitted = false;

    for (var i = 0; i < ch.length; i++) {
      var n = ch[i];
      if (n.nodeType !== 1) continue;
      if (n.localName === 'fldChar') {
        var fType = getWAttr(n, 'fldCharType');
        if (fType === 'begin') {
          fieldState.inCode = true;
          var cbEl = n.getElementsByTagNameNS(W_NS, 'checkBox')[0];
          if (cbEl) {
            containerEl.appendChild(createCheckboxEl(isWordCheckboxChecked(cbEl)));
            emitted = true;
          }
        } else if (fType === 'separate' || fType === 'end') {
          fieldState.inCode = false;
        }
      } else if (n.localName === 'instrText') {
        continue;
      } else if (n.localName === 't') {
        if (!fieldState.inCode) {
          var txt = n.textContent || '';
          if (txt) {
            appendStyledText(containerEl, txt, styleObj, wrapCheckboxGlyphs);
            emitted = true;
          }
        }
      } else if (n.localName === 'br') {
        containerEl.appendChild(document.createElement('br'));
        emitted = true;
      } else if (n.localName === 'tab') {
        appendStyledText(containerEl, '\u00A0\u00A0\u00A0\u00A0', styleObj, false);
        emitted = true;
      } else if (n.localName === 'noBreakHyphen') {
        appendStyledText(containerEl, '-', styleObj, false);
        emitted = true;
      }
    }
    return { emitted: emitted, style: styleObj };
  }

  function isRightTabSignatureParagraph(pEl, pPr) {
    if (!pPr) return false;
    var tabsEl = getFirstDirectChild(pPr, 'tabs');
    if (!tabsEl) return false;
    var tabDefs = getDirectChildren(tabsEl, 'tab');
    var hasRightTab = false;
    for (var i = 0; i < tabDefs.length; i++) {
      if (getWAttr(tabDefs[i], 'val') === 'right') {
        hasRightTab = true;
        break;
      }
    }
    if (!hasRightTab) return false;
    return pEl.getElementsByTagNameNS(W_NS, 'tab').length > 0;
  }

  function renderParagraph(pEl, geom, defaults, numCounters, insideTable) {
    var pPr = getFirstDirectChild(pEl, 'pPr');
    var pRPr = pPr ? getFirstDirectChild(pPr, 'rPr') : null;
    var pStyle = extractRunStyle(null, pRPr, defaults);

    var div = document.createElement('div');
    div.className = 'docx-p';

    // Alignment
    var jcEl = pPr ? getFirstDirectChild(pPr, 'jc') : null;
    var jc = jcEl ? getWAttr(jcEl, 'val') : '';
    if (jc === 'center') div.style.textAlign = 'center';
    else if (jc === 'right') div.style.textAlign = 'right';
    else if (jc === 'both') div.style.textAlign = 'justify';
    else div.style.textAlign = 'left';

    // Spacing
    var spEl = pPr ? getFirstDirectChild(pPr, 'spacing') : null;
    var beforeTw = defaults.spacingBefore || 0;
    var afterTw = insideTable ? 0 : (defaults.spacingAfter || 0);
    var lineVal = defaults.line || 240;
    var lineRule = defaults.lineRule || 'auto';
    if (spEl) {
      var bAttr = getWAttr(spEl, 'before');
      var aAttr = getWAttr(spEl, 'after');
      var lAttr = getWAttr(spEl, 'line');
      var lrAttr = getWAttr(spEl, 'lineRule');
      if (bAttr !== '') beforeTw = parseInt(bAttr, 10) || 0;
      if (aAttr !== '') afterTw = parseInt(aAttr, 10) || 0;
      if (lAttr !== '') lineVal = parseInt(lAttr, 10) || 240;
      if (lrAttr !== '') lineRule = lrAttr;
    }
    if (beforeTw > 0) div.style.marginTop = geom.twipToPx(beforeTw).toFixed(2) + 'px';
    if (afterTw > 0) div.style.marginBottom = geom.twipToPx(afterTw).toFixed(2) + 'px';
    if (lineRule === 'exact') {
      div.style.lineHeight = Math.max(10, geom.twipToPx(lineVal)).toFixed(2) + 'px';
    } else {
      var mult = Math.max(0.9, (lineVal || 240) / 240) * 1.15;
      div.style.lineHeight = mult.toFixed(3);
    }

    // Indentation
    var indEl = pPr ? getFirstDirectChild(pPr, 'ind') : null;
    var hasLeftInd = false;
    if (indEl) {
      var indLeft = parseInt(getWAttr(indEl, 'left') || getWAttr(indEl, 'start'), 10);
      var indRight = parseInt(getWAttr(indEl, 'right') || getWAttr(indEl, 'end'), 10);
      var indFirst = parseInt(getWAttr(indEl, 'firstLine'), 10);
      var indHang = parseInt(getWAttr(indEl, 'hanging'), 10);
      if (!isNaN(indLeft) && indLeft > 10) {
        div.style.paddingLeft = geom.twipToPx(indLeft).toFixed(2) + 'px';
        hasLeftInd = true;
      }
      if (!isNaN(indRight) && indRight > 10) {
        div.style.paddingRight = geom.twipToPx(indRight).toFixed(2) + 'px';
      }
      if (!isNaN(indFirst) && indFirst > 10) {
        div.style.textIndent = geom.twipToPx(indFirst).toFixed(2) + 'px';
      } else if (!isNaN(indHang) && indHang > 10) {
        div.style.textIndent = (-geom.twipToPx(indHang)).toFixed(2) + 'px';
      }
    }

    // Numbered list (<w:numPr>)
    var numPr = pPr ? getFirstDirectChild(pPr, 'numPr') : null;
    if (numPr && numCounters) {
      var numIdEl = getFirstDirectChild(numPr, 'numId');
      var ilvlEl = getFirstDirectChild(numPr, 'ilvl');
      var numId = numIdEl ? getWAttr(numIdEl, 'val') : '';
      var ilvl = ilvlEl ? (getWAttr(ilvlEl, 'val') || '0') : '0';
      if (numId && numId !== '0') {
        var key = numId + ':' + ilvl;
        numCounters[key] = (numCounters[key] || 0) + 1;
        var numSpan = document.createElement('span');
        numSpan.className = 'docx-num';
        var firstRun = getFirstDirectChild(pEl, 'r');
        var firstRunStyle = extractRunStyle(firstRun ? getFirstDirectChild(firstRun, 'rPr') : null, pRPr, defaults);
        numSpan.style.fontSize = firstRunStyle.fontSizePx.toFixed(2) + 'px';
        if (firstRunStyle.bold) numSpan.style.fontWeight = '700';
        numSpan.textContent = numCounters[key] + '.\u00A0';
        div.appendChild(numSpan);
        if (!hasLeftInd) {
          div.style.paddingLeft = '20px';
          div.style.textIndent = '-20px';
        }
      }
    }

    // Right-tabbed signature paragraph (Додаток 4)
    if (isRightTabSignatureParagraph(pEl, pPr)) {
      div.classList.add('docx-tab-row');
      var leftBox = document.createElement('span');
      leftBox.className = 'docx-tab-left';
      var rightBox = document.createElement('span');
      rightBox.className = 'docx-tab-right';
      var seenTab = false;
      var runs = getDirectChildren(pEl, 'r');
      var fStateTab = { inCode: false };
      for (var ri = 0; ri < runs.length; ri++) {
        var r = runs[ri];
        if (!seenTab && r.getElementsByTagNameNS(W_NS, 'tab').length > 0) {
          seenTab = true;
          continue;
        }
        renderRunInto(r, seenTab ? rightBox : leftBox, pRPr, defaults, fStateTab, false);
      }
      div.appendChild(leftBox);
      div.appendChild(rightBox);
      return div;
    }

    var fieldState = { inCode: false };
    var hasVisibleContent = false;
    var pChildren = pEl.childNodes;
    for (var i = 0; i < pChildren.length; i++) {
      var node = pChildren[i];
      if (node.nodeType !== 1) continue;
      if (node.localName === 'r') {
        var res = renderRunInto(node, div, pRPr, defaults, fieldState, false);
        if (res.emitted) hasVisibleContent = true;
      } else if (node.localName === 'sdt') {
        var sdtContent = getFirstDirectChild(node, 'sdtContent');
        if (sdtContent) {
          var sdtRuns = getDirectChildren(sdtContent, 'r');
          for (var sr = 0; sr < sdtRuns.length; sr++) {
            var sRes = renderRunInto(sdtRuns[sr], div, pRPr, defaults, fieldState, true);
            if (sRes.emitted) hasVisibleContent = true;
          }
        }
      } else if (node.localName === 'hyperlink') {
        var hRuns = getDirectChildren(node, 'r');
        for (var hr = 0; hr < hRuns.length; hr++) {
          var hRes = renderRunInto(hRuns[hr], div, pRPr, defaults, fieldState, false);
          if (hRes.emitted) hasVisibleContent = true;
        }
      }
    }

    if (!hasVisibleContent) {
      var sp = document.createElement('span');
      sp.style.fontSize = pStyle.fontSizePx.toFixed(2) + 'px';
      sp.textContent = '\u00A0';
      div.appendChild(sp);
      div.setAttribute('data-empty-spacer', '1');
    } else if (!insideTable) {
      var fullText = (div.textContent || '').replace(/\s+/g, ' ').trim();
      var hasUnderscores = /_{3,}/.test(fullText);
      var isHeadingMatch = /^(\d+(\.\d+)?\.|ПІДПИСИ\s+СТОРІН|ПЕРЕЛІК|АКТ\b|ПРОТОКОЛ\b|АНКЕТА\b|ЗВІТ\b)/i.test(fullText);
      var hasBoldDirect = false;
      var childSpans = div.children;
      for (var cs = 0; cs < childSpans.length; cs++) {
        if (childSpans[cs].style && childSpans[cs].style.fontWeight === '700') {
          hasBoldDirect = true;
          break;
        }
      }
      if ((hasBoldDirect || isHeadingMatch) && fullText.length > 0 && fullText.length < 130 && !hasUnderscores) {
        div.setAttribute('data-keep-next', '1');
      }
    }

    return div;
  }

  function tableHasVisibleBorders(tblEl) {
    var tblPr = getFirstDirectChild(tblEl, 'tblPr');
    if (!tblPr) return false;
    var borders = getFirstDirectChild(tblPr, 'tblBorders');
    if (!borders) return false;
    var sides = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'];
    for (var i = 0; i < sides.length; i++) {
      var b = getFirstDirectChild(borders, sides[i]);
      if (b) {
        var val = getWAttr(b, 'val');
        if (val && val !== 'none' && val !== 'nil') return true;
      }
    }
    return false;
  }

  function renderTable(tblEl, geom, defaults, numCounters) {
    var bordered = tableHasVisibleBorders(tblEl);
    var table = document.createElement('table');
    table.className = 'docx-tbl ' + (bordered ? 'docx-tbl-bordered' : 'docx-tbl-plain');

    var tblGrid = getFirstDirectChild(tblEl, 'tblGrid');
    if (tblGrid) {
      var cols = getDirectChildren(tblGrid, 'gridCol');
      var totalW = 0;
      var colWidths = [];
      for (var c = 0; c < cols.length; c++) {
        var w = parseInt(getWAttr(cols[c], 'w'), 10) || 1000;
        colWidths.push(w);
        totalW += w;
      }
      if (totalW > 0 && colWidths.length > 0) {
        var colgroup = document.createElement('colgroup');
        for (var ci = 0; ci < colWidths.length; ci++) {
          var colEl = document.createElement('col');
          colEl.style.width = ((colWidths[ci] / totalW) * 100).toFixed(2) + '%';
          colgroup.appendChild(colEl);
        }
        table.appendChild(colgroup);
      }
    }

    var tbody = document.createElement('tbody');
    var rows = getDirectChildren(tblEl, 'tr');
    for (var r = 0; r < rows.length; r++) {
      var trEl = document.createElement('tr');
      if (r === 0 && bordered && rows.length >= 2) {
        var firstCells = getDirectChildren(rows[0], 'tc');
        var looksLikeResultsTbl = rows.length === 3 && firstCells.length === 2;
        if (!looksLikeResultsTbl) {
          trEl.setAttribute('data-header-row', '1');
        }
      }
      var cells = getDirectChildren(rows[r], 'tc');
      for (var k = 0; k < cells.length; k++) {
        var tdEl = document.createElement('td');
        var tcPr = getFirstDirectChild(cells[k], 'tcPr');
        if (tcPr) {
          var gridSpanEl = getFirstDirectChild(tcPr, 'gridSpan');
          if (gridSpanEl) {
            var gs = parseInt(getWAttr(gridSpanEl, 'val'), 10);
            if (gs > 1) tdEl.colSpan = gs;
          }
        }
        var ps = getDirectChildren(cells[k], 'p');
        for (var pi = 0; pi < ps.length; pi++) {
          tdEl.appendChild(renderParagraph(ps[pi], geom, defaults, numCounters, true));
        }
        trEl.appendChild(tdEl);
      }
      tbody.appendChild(trEl);
    }
    table.appendChild(tbody);
    return table;
  }

  function getMeasureStage() {
    var stage = document.getElementById('docxMeasureStage');
    if (!stage) {
      stage = document.createElement('div');
      stage.id = 'docxMeasureStage';
      stage.setAttribute('aria-hidden', 'true');
      stage.style.cssText =
        'position:fixed;left:-99999px;top:0;width:' + PAGE_W + 'px;visibility:hidden;' +
        'pointer-events:none;contain:layout style;background:#fff;color:#000;' +
        'font-family:"Times New Roman","Tinos",Georgia,serif;box-sizing:border-box;';
      document.body.appendChild(stage);
    }
    return stage;
  }

  function makeMeasurePageBox(stage, geom) {
    stage.innerHTML = '';
    var pageInner = document.createElement('div');
    pageInner.style.cssText =
      'width:' + geom.contentW + 'px;box-sizing:border-box;overflow:visible;' +
      'font-family:"Times New Roman","Tinos",Georgia,serif;color:#000;';
    stage.appendChild(pageInner);
    return pageInner;
  }

  function finalizePageNodes(pageInner) {
    var nodes = [];
    while (pageInner.firstChild) {
      nodes.push(pageInner.removeChild(pageInner.firstChild));
    }
    return nodes;
  }

  function trimLeadingSpacers(pageInner) {
    while (pageInner.firstChild && pageInner.firstChild.getAttribute('data-empty-spacer') === '1') {
      pageInner.removeChild(pageInner.firstChild);
    }
  }

  function buildTableChunk(origTbl, headerRowOrNull, bodyRows) {
    var tbl = document.createElement('table');
    tbl.className = origTbl.className;
    var cg = origTbl.querySelector('colgroup');
    if (cg) tbl.appendChild(cg.cloneNode(true));
    var tb = document.createElement('tbody');
    if (headerRowOrNull) tb.appendChild(headerRowOrNull.cloneNode(true));
    for (var i = 0; i < bodyRows.length; i++) {
      tb.appendChild(bodyRows[i]);
    }
    tbl.appendChild(tb);
    return tbl;
  }

  function paginateBlocks(blocks, geom) {
    var stage = getMeasureStage();
    var pageInner = makeMeasurePageBox(stage, geom);
    var pages = [];
    var limitH = geom.contentH + 1;

    function pushCurrentPage() {
      if (pages.length > 0) {
        trimLeadingSpacers(pageInner);
      }
      var list = finalizePageNodes(pageInner);
      if (list.length > 0) {
        pages.push(list);
      }
    }

    function appendTableSplit(tblEl) {
      var origTbody = tblEl.querySelector('tbody');
      var allRows = origTbody ? Array.prototype.slice.call(origTbody.children) : [];
      if (allRows.length === 0) return;

      var hasHeader = allRows.length >= 2 && allRows[0].getAttribute('data-header-row') === '1';
      var headerRow = hasHeader ? allRows[0] : null;
      var bodyRows = hasHeader ? allRows.slice(1) : allRows;

      if (bodyRows.length === 0) {
        pageInner.appendChild(tblEl);
        if (pageInner.scrollHeight > limitH && pageInner.children.length > 1) {
          pageInner.removeChild(tblEl);
          pushCurrentPage();
          pageInner.appendChild(tblEl);
        }
        return;
      }

      var idx = 0;
      while (idx < bodyRows.length) {
        var chunk = buildTableChunk(tblEl, headerRow, [bodyRows[idx]]);
        pageInner.appendChild(chunk);
        if (pageInner.scrollHeight > limitH) {
          pageInner.removeChild(chunk);
          if (pageInner.children.length > 0) {
            pushCurrentPage();
            continue;
          }
          // Single row exceeds full page height; accept it to guarantee progress
          pageInner.appendChild(chunk);
          idx++;
          pushCurrentPage();
          continue;
        }
        idx++;
        var chunkTbody = chunk.querySelector('tbody');
        while (idx < bodyRows.length) {
          chunkTbody.appendChild(bodyRows[idx]);
          if (pageInner.scrollHeight > limitH) {
            chunkTbody.removeChild(bodyRows[idx]);
            break;
          }
          idx++;
        }
        if (idx < bodyRows.length) {
          pushCurrentPage();
        }
      }
    }

    for (var i = 0; i < blocks.length; i++) {
      var block = blocks[i];

      if (pages.length > 0 && pageInner.children.length === 0 && block.getAttribute('data-empty-spacer') === '1') {
        continue;
      }

      if (block.tagName === 'TABLE') {
        pageInner.appendChild(block);
        if (pageInner.scrollHeight <= limitH) {
          continue;
        }
        pageInner.removeChild(block);
        appendTableSplit(block);
        continue;
      }

      pageInner.appendChild(block);
      if (pageInner.scrollHeight <= limitH) {
        continue;
      }

      pageInner.removeChild(block);
      if (pageInner.children.length === 0) {
        // Oversized single block: keep on page to avoid infinite loop
        pageInner.appendChild(block);
        continue;
      }

      var prev = pageInner.lastElementChild;
      if (prev && prev.getAttribute('data-keep-next') === '1' && pageInner.children.length > 1) {
        pageInner.removeChild(prev);
        pushCurrentPage();
        pageInner.appendChild(prev);
        pageInner.appendChild(block);
        if (pageInner.scrollHeight > limitH) {
          pageInner.removeChild(block);
          pushCurrentPage();
          pageInner.appendChild(block);
        }
      } else {
        pushCurrentPage();
        if (block.getAttribute('data-empty-spacer') !== '1') {
          pageInner.appendChild(block);
        }
      }
    }

    if (pageInner.children.length > 0) {
      if (pages.length > 0) {
        trimLeadingSpacers(pageInner);
      }
      var hasNonSpacer = false;
      for (var k = 0; k < pageInner.children.length; k++) {
        if (pageInner.children[k].getAttribute('data-empty-spacer') !== '1') {
          hasNonSpacer = true;
          break;
        }
      }
      if (pages.length === 0 || hasNonSpacer) {
        pages.push(finalizePageNodes(pageInner));
      } else {
        pageInner.innerHTML = '';
      }
    }

    stage.innerHTML = '';
    if (pages.length === 0) {
      pages.push([]);
    }
    return pages;
  }

  function rescaleViewport(viewportEl) {
    if (!viewportEl) return;
    var cs = global.getComputedStyle(viewportEl);
    var padX = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
    var availW = viewportEl.clientWidth - padX;
    if (!availW || availW < 80) return;

    var slots = viewportEl.querySelectorAll('.a4-page-slot');
    for (var i = 0; i < slots.length; i++) {
      var slot = slots[i];
      var canvas = slot.querySelector('.a4-page-canvas');
      if (!canvas) continue;
      var baseW = parseFloat(canvas.getAttribute('data-page-w')) || PAGE_W;
      var baseH = parseFloat(canvas.getAttribute('data-page-h')) || PAGE_H;
      var scale = Math.min(1, availW / baseW);
      slot.style.width = '100%';
      slot.style.maxWidth = Math.floor(baseW) + 'px';
      slot.style.height = Math.round(baseH * scale) + 'px';
      canvas.style.transform = 'scale(' + scale.toFixed(5) + ')';
    }
  }

  function ensureResizeObserver(viewportEl) {
    if (observedViewports.has(viewportEl) || typeof global.ResizeObserver !== 'function') return;
    if (!sharedResizeObserver) {
      sharedResizeObserver = new global.ResizeObserver(function (entries) {
        for (var i = 0; i < entries.length; i++) {
          rescaleViewport(entries[i].target);
        }
      });
    }
    observedViewports.add(viewportEl);
    sharedResizeObserver.observe(viewportEl);
  }

  function getCurrentPage(viewportEl) {
    if (!viewportEl) return 1;
    var slots = viewportEl.querySelectorAll('.a4-page-slot');
    if (slots.length <= 1) return 1;
    var vpRect = viewportEl.getBoundingClientRect();
    var midY = vpRect.top + vpRect.height * 0.42;
    var bestIdx = 0;
    var bestDist = Infinity;
    for (var i = 0; i < slots.length; i++) {
      var sr = slots[i].getBoundingClientRect();
      if (midY >= sr.top && midY <= sr.bottom) {
        return i + 1;
      }
      var center = (sr.top + sr.bottom) / 2;
      var d = Math.abs(center - midY);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    return bestIdx + 1;
  }

  function scrollToPage(viewportEl, pageNum) {
    if (!viewportEl) return 1;
    var slots = viewportEl.querySelectorAll('.a4-page-slot');
    if (slots.length === 0) return 1;
    var idx = Math.max(0, Math.min(slots.length - 1, (parseInt(pageNum, 10) || 1) - 1));
    var target = slots[idx];
    var cs = global.getComputedStyle(viewportEl);
    var padTop = parseFloat(cs.paddingTop) || 0;
    var vpRect = viewportEl.getBoundingClientRect();
    var targetRect = target.getBoundingClientRect();
    var dest = Math.max(0, viewportEl.scrollTop + (targetRect.top - vpRect.top) - padTop);
    if (typeof viewportEl.scrollTo === 'function') {
      viewportEl.scrollTo({ top: dest, behavior: 'smooth' });
    } else {
      viewportEl.scrollTop = dest;
    }
    return idx + 1;
  }

  function render(docId, viewportEl, caseData, profileData) {
    if (!viewportEl || !global.DocxEngine || typeof global.DocxEngine.buildFilledDocument !== 'function') {
      return { pageCount: 1, currentPage: 1 };
    }

    ensureResizeObserver(viewportEl);
    var prevScroll = viewportEl.scrollTop || 0;

    var built = global.DocxEngine.buildFilledDocument(docId, caseData, profileData);
    var doc = built.doc;
    var defaults = parseDocDefaults(docId, built.stylesXml);
    var geom = extractPageGeometry(doc);
    var body = doc.getElementsByTagNameNS(W_NS, 'body')[0];

    var blocks = [];
    var numCounters = {};
    if (body) {
      var ch = body.childNodes;
      for (var i = 0; i < ch.length; i++) {
        var node = ch[i];
        if (node.nodeType !== 1) continue;
        if (node.localName === 'p') {
          blocks.push(renderParagraph(node, geom, defaults, numCounters, false));
        } else if (node.localName === 'tbl') {
          blocks.push(renderTable(node, geom, defaults, numCounters));
        }
      }
    }

    var pages = paginateBlocks(blocks, geom);
    var totalPages = pages.length;

    var frag = document.createDocumentFragment();
    for (var p = 0; p < totalPages; p++) {
      var slot = document.createElement('div');
      slot.className = 'a4-page-slot';
      slot.setAttribute('data-page', String(p + 1));

      var canvas = document.createElement('div');
      canvas.className = 'a4-page-canvas';
      canvas.setAttribute('data-page-w', String(geom.pageW));
      canvas.setAttribute('data-page-h', String(geom.pageH));
      canvas.style.width = geom.pageW + 'px';
      canvas.style.height = geom.pageH + 'px';
      canvas.style.padding =
        geom.marTop + 'px ' + geom.marRight + 'px ' + geom.marBottom + 'px ' + geom.marLeft + 'px';

      var pageNodes = pages[p];
      for (var ni = 0; ni < pageNodes.length; ni++) {
        canvas.appendChild(pageNodes[ni]);
      }

      var badge = document.createElement('div');
      badge.className = 'a4-page-badge';
      badge.textContent = 'Стор. ' + (p + 1) + ' / ' + totalPages;

      slot.appendChild(canvas);
      slot.appendChild(badge);
      frag.appendChild(slot);
    }

    viewportEl.innerHTML = '';
    viewportEl.appendChild(frag);
    rescaleViewport(viewportEl);

    if (prevScroll > 0) {
      var prevBeh = viewportEl.style.scrollBehavior;
      viewportEl.style.scrollBehavior = 'auto';
      var maxScroll = Math.max(0, viewportEl.scrollHeight - viewportEl.clientHeight);
      viewportEl.scrollTop = Math.min(prevScroll, maxScroll);
      viewportEl.style.scrollBehavior = prevBeh;
    }

    return {
      pageCount: totalPages,
      currentPage: getCurrentPage(viewportEl)
    };
  }

  global.DocPreview = {
    render: render,
    rescale: rescaleViewport,
    getCurrentPage: getCurrentPage,
    scrollToPage: scrollToPage
  };
})(window);
