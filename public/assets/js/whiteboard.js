/* Wetroo — interactive whiteboard
   Objects: rect, ellipse, triangle, callout, sticky, arrow, text, img, path (pen / highlighter ink).
   Select, move, resize, rotate, edit text with the style panel, undo / redo, copy / paste, export PNG.
   To sync with other participants, send B.objs (or each commit) over your realtime channel. */
(function ($, window, document) {
  'use strict';
  var W = window.Wetroo, icon = W.icon;

  var TEXT_COLORS = ['#0F1B2D', '#EF3B4F', '#16B47E', '#F5A524', '#7C5CFF', '#FFD84D', '#4FD1C5', '#8B5E3C', '#1E88F5', '#FFFFFF'];
  var FILLS = ['#1E88F5', '#2F6BFF', '#13C4A3', '#16B47E', '#FFE27A', '#FFC9D6', '#F5A524', '#EF3B4F', '#7C5CFF', 'none'];
  var STROKES = ['#0F1B2D', '#1E88F5', '#13C4A3', '#EF3B4F', '#F5A524', '#7C5CFF', '#8B5E3C', '#9AA6B8', '#FFFFFF', 'none'];
  var INK = ['#0F1B2D', '#EF3B4F', '#1E88F5', '#16B47E', '#F5A524', '#7C5CFF'];
  var TEXTUAL = { rect: 1, ellipse: 1, triangle: 1, callout: 1, sticky: 1, text: 1 };

  var B = { objs: [], sel: null, tool: 'select', zoom: 1, hist: [], hi: -1, clip: null, editing: null, inkColor: INK[0], inkWidth: 4, visible: false, seq: 1 };
  var opts = {}, $surf, $world, canvas, ctx, timers = [];

  /* ------------------------------------------------------------------ geometry */
  function rr(x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    return 'M' + (x + r) + ',' + y + 'H' + (x + w - r) + 'Q' + (x + w) + ',' + y + ' ' + (x + w) + ',' + (y + r) + 'V' + (y + h - r) + 'Q' + (x + w) + ',' + (y + h) + ' ' + (x + w - r) + ',' + (y + h) + 'H' + (x + r) + 'Q' + x + ',' + (y + h) + ' ' + x + ',' + (y + h - r) + 'V' + (y + r) + 'Q' + x + ',' + y + ' ' + (x + r) + ',' + y + 'Z';
  }
  function parts(o) {
    var w = o.w, h = o.h, f = o.fill || 'none', s = o.stroke && o.stroke !== 'none' ? o.stroke : null, sw = s ? 2.5 : 0;
    switch (o.type) {
      case 'rect': return [{ d: rr(0, 0, w, h, 6), fill: f, stroke: s, sw: sw }];
      case 'ellipse': return [{ d: 'M0,' + h / 2 + 'A' + w / 2 + ',' + h / 2 + ' 0 1,0 ' + w + ',' + h / 2 + 'A' + w / 2 + ',' + h / 2 + ' 0 1,0 0,' + h / 2 + 'Z', fill: f, stroke: s, sw: sw }];
      case 'triangle': return [{ d: 'M' + w / 2 + ',0L' + w + ',' + h + 'L0,' + h + 'Z', fill: f, stroke: s, sw: sw }];
      case 'callout': {
        var bh = h * .84, r = Math.min(16, w / 4, bh / 3), m = w / 2, t = Math.min(12, w / 6);
        return [{ d: 'M' + r + ',0H' + (w - r) + 'Q' + w + ',0 ' + w + ',' + r + 'V' + (bh - r) + 'Q' + w + ',' + bh + ' ' + (w - r) + ',' + bh + 'H' + (m + t) + 'L' + m + ',' + h + 'L' + (m - t) + ',' + bh + 'H' + r + 'Q0,' + bh + ' 0,' + (bh - r) + 'V' + r + 'Q0,0 ' + r + ',0Z', fill: f, stroke: s, sw: sw }];
      }
      case 'sticky': {
        var c = Math.min(22, w / 5, h / 5);
        return [{ d: 'M0,0H' + w + 'V' + (h - c) + 'L' + (w - c) + ',' + h + 'H0Z', fill: f, stroke: s, sw: sw },
                { d: 'M' + w + ',' + (h - c) + 'L' + (w - c) + ',' + h + 'L' + (w - c) + ',' + (h - c) + 'Z', fill: 'rgba(15,27,45,.14)' }];
      }
      case 'arrow': {
        var col = s || (f !== 'none' ? f : '#0F1B2D'), y = h / 2;
        return [{ d: 'M2,' + y + 'L' + (w - 14) + ',' + y, fill: 'none', stroke: col, sw: 3 },
                { d: 'M' + (w - 16) + ',' + (y - 8) + 'L' + w + ',' + y + 'L' + (w - 16) + ',' + (y + 8) + 'Z', fill: col }];
      }
    }
    return [];
  }
  function smooth(pts) {
    if (pts.length < 3) return 'M' + pts[0][0] + ',' + pts[0][1] + 'L' + pts[pts.length - 1][0] + ',' + (pts[pts.length - 1][1] + .01);
    var d = 'M' + pts[0][0].toFixed(1) + ',' + pts[0][1].toFixed(1);
    for (var i = 1; i < pts.length - 1; i++) {
      var mx = (pts[i][0] + pts[i + 1][0]) / 2, my = (pts[i][1] + pts[i + 1][1]) / 2;
      d += 'Q' + pts[i][0].toFixed(1) + ',' + pts[i][1].toFixed(1) + ' ' + mx.toFixed(1) + ',' + my.toFixed(1);
    }
    var l = pts[pts.length - 1];
    return d + 'L' + l[0].toFixed(1) + ',' + l[1].toFixed(1);
  }

  /* ------------------------------------------------------------------ rendering */
  function byId(id) { for (var i = 0; i < B.objs.length; i++) if (B.objs[i].id === id) return B.objs[i]; return null; }
  function el(o) { return $world.find('.wb-obj[data-id="' + o.id + '"]'); }

  function objEl(o) {
    var $o = $('<div class="wb-obj"></div>').addClass(o.type).attr('data-id', o.id)
      .css({ left: o.x, top: o.y, width: o.w, height: o.h, transform: 'rotate(' + (o.rot || 0) + 'deg)' });
    if (o.type === 'path') {
      $o.html('<svg width="' + o.w + '" height="' + o.h + '"><path d="' + o.d + '" fill="none" stroke="' + o.pc + '" stroke-width="' + o.pw + '" stroke-linecap="round" stroke-linejoin="round" opacity="' + (o.alpha || 1) + '"/></svg>');
    } else if (o.type === 'img') {
      $o.append($('<img alt="" draggable="false">').attr('src', o.src));
    } else {
      var svg = '<svg class="shape" viewBox="0 0 ' + o.w + ' ' + o.h + '" preserveAspectRatio="none">';
      parts(o).forEach(function (p) { svg += '<path d="' + p.d + '" fill="' + (p.fill || 'none') + '"' + (p.stroke ? ' stroke="' + p.stroke + '" stroke-width="' + p.sw + '" stroke-linecap="round"' : '') + '/>'; });
      $o.html(svg + '</svg>');
      if (TEXTUAL[o.type]) {
        $('<div class="wb-text" spellcheck="false"></div>').html(o.html || '').css({
          fontSize: (o.fs || 16) + 'px', textAlign: o.align || (o.type === 'text' || o.type === 'sticky' ? 'left' : 'center'),
          color: o.color || '#0F1B2D', paddingLeft: (o.type === 'sticky' ? 16 : o.type === 'text' ? 8 : 10) + (o.indent || 0) * 18
        }).appendTo($o);
      }
    }
    if (o.link) $o.append($('<a class="wb-link" target="_blank" rel="noopener" title="Open link"></a>').attr('href', o.link).html(icon('link')));
    return $o;
  }

  function render() {
    if (B.editing) return;
    $world.empty();
    B.objs.forEach(function (o) { $world.append(objEl(o)); });
    decorate();
  }
  function rerenderOne(o, pop) {
    var $n = objEl(o); if (pop) $n.addClass('pop-in');
    var $old = el(o);
    if ($old.length) $old.replaceWith($n); else $world.append($n);
    if (B.sel === o.id) decorate();
  }

  function decorate() {
    $world.find('.sel').removeClass('sel').find('.h').remove();
    var o = byId(B.sel);
    $('#wbCtx').prop('hidden', !o);
    $('#wbStyle').prop('hidden', !(o && TEXTUAL[o.type]));
    if (!o) return;
    var $o = el(o).addClass('sel');
    if (o.type !== 'path') {
      var hs = o.type === 'arrow' ? ['e', 'w', 'rot'] : ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w', 'rot'];
      hs.forEach(function (h) { $o.append('<span class="h" data-h="' + h + '"></span>'); });
    }
    placeCtx();
    syncPanel(o);
  }
  function placeCtx() {
    var o = byId(B.sel); if (!o) return;
    var r = el(o)[0].getBoundingClientRect(), s = $surf[0].getBoundingClientRect();
    var top = r.top - s.top - 14, below = top < 48;
    $('#wbCtx').css({ left: Math.max(110, Math.min(s.width - 110, r.left - s.left + r.width / 2)), top: below ? r.bottom - s.top + 54 : top });
  }
  function syncPanel(o) {
    $('#wbSize').val(String(o.fs || 16));
    if (!$('#wbSize option[value="' + (o.fs || 16) + '"]').length && !$('#wbSize option').filter(function () { return this.value == (o.fs || 16); }).length) $('#wbSize').append('<option>' + (o.fs || 16) + '</option>').val(String(o.fs || 16));
    var al = o.align || (o.type === 'text' || o.type === 'sticky' ? 'left' : 'center');
    $('[data-align]').removeClass('on').filter('[data-align="' + al + '"]').addClass('on');
    $('#wbTextColors button').removeClass('on').filter(function () { return $(this).data('c') === (o.color || '#0F1B2D'); }).addClass('on');
    $('#railFill').css('--fill', o.fill && o.fill !== 'none' ? o.fill : '#fff');
    $('#railStroke').css('--stroke', o.stroke && o.stroke !== 'none' ? o.stroke : '#D5DCE7');
    fmtState();
  }
  function fmtState() {
    var map = { bold: 'bold', italic: 'italic', underline: 'underline', strike: 'strikeThrough', sup: 'superscript', sub: 'subscript' };
    $('[data-fmt]').each(function () {
      var on = false;
      if (B.editing) { try { on = document.queryCommandState(map[$(this).data('fmt')]); } catch (e) { on = false; } }
      $(this).toggleClass('on', on);
    });
    if (B.editing) {
      var ol = false, ul = false;
      try { ol = document.queryCommandState('insertOrderedList'); ul = document.queryCommandState('insertUnorderedList'); } catch (e) { /* ignore */ }
      $('[data-list="ol"]').toggleClass('on', ol); $('[data-list="ul"]').toggleClass('on', ul);
    } else $('[data-list]').removeClass('on');
  }

  /* ------------------------------------------------------------------ history */
  function commit() {
    B.hist = B.hist.slice(0, B.hi + 1);
    B.hist.push(JSON.stringify(B.objs));
    if (B.hist.length > 80) B.hist.shift();
    B.hi = B.hist.length - 1;
    histBtns();
  }
  function restore(i) {
    endEdit(true);
    B.hi = i; B.objs = JSON.parse(B.hist[i]); B.sel = null; render(); histBtns();
  }
  function histBtns() {
    $('[data-cmd="undo"]').prop('disabled', B.hi <= 0);
    $('[data-cmd="redo"]').prop('disabled', B.hi >= B.hist.length - 1);
  }
  function undo() { if (B.hi > 0) restore(B.hi - 1); }
  function redo() { if (B.hi < B.hist.length - 1) restore(B.hi + 1); }

  /* ------------------------------------------------------------------ helpers */
  function nid() { return 'o' + Date.now().toString(36) + (B.seq++); }
  function toWorld(e) { var r = $surf[0].getBoundingClientRect(); return { x: (e.clientX - r.left) / B.zoom, y: (e.clientY - r.top) / B.zoom }; }
  function viewCenter() { return { x: $surf.width() / 2 / B.zoom, y: $surf.height() / 2 / B.zoom }; }
  function select(id) { if (B.editing && B.editing !== id) endEdit(); B.sel = id; decorate(); }
  function setTool(t) {
    endEdit();
    B.tool = t;
    $('[data-tool]').removeClass('active').filter('[data-tool="' + t + '"]').addClass('active');
    $surf.removeClass('tool-select tool-pen tool-highlighter tool-eraser').addClass('tool-' + t);
    $('#inkOpts').toggleClass('show', t === 'pen' || t === 'highlighter');
    if (t !== 'select') { B.sel = null; decorate(); }
    if (t === 'highlighter' && B.inkColor === INK[0]) setInk('#FFD84D');
  }
  function setInk(c) { B.inkColor = c; $('#inkColors button').removeClass('on').filter(function () { return $(this).data('c') === c; }).addClass('on'); }

  function add(o, opts2) {
    o.id = nid();
    B.objs.push(o);
    rerenderOne(o, true);
    if (!opts2 || !opts2.silent) { setTool('select'); select(o.id); }
    commit();
    return o;
  }
  var DEFAULTS = {
    rect: { w: 140, h: 110, fill: '#1E88F5', color: '#FFFFFF', fs: 16 },
    ellipse: { w: 150, h: 110, fill: '#13C4A3', color: '#FFFFFF', fs: 16 },
    triangle: { w: 130, h: 115, fill: '#7C5CFF', color: '#FFFFFF', fs: 14 },
    callout: { w: 150, h: 120, fill: '#1E88F5', color: '#FFFFFF', fs: 16 },
    sticky: { w: 170, h: 150, fill: '#FFE27A', color: '#0F1B2D', fs: 16, html: 'New note' },
    arrow: { w: 140, h: 24, fill: '#0F1B2D' },
    text: { w: 260, h: 48, fill: 'none', color: '#0F1B2D', fs: 24, html: 'Text' }
  };
  function addShape(type, at) {
    var d = $.extend({}, DEFAULTS[type]), c = at || viewCenter(), j = (B.objs.length % 5) * 14;
    d.type = type; d.x = Math.round(c.x - d.w / 2 + j); d.y = Math.round(c.y - d.h / 2 + j); d.rot = 0;
    var o = add(d);
    if (type === 'text' || type === 'sticky') startEdit(o, true);
    return o;
  }

  /* ------------------------------------------------------------------ text editing */
  function startEdit(o, selectAll) {
    if (!o || !TEXTUAL[o.type]) return;
    if (B.editing === o.id) return;
    endEdit();
    B.sel = o.id; decorate();
    B.editing = o.id;
    var $o = el(o).addClass('editing'), $t = $o.find('.wb-text').attr('contenteditable', 'true');
    $t[0].focus();
    var r = document.createRange();
    r.selectNodeContents($t[0]);
    if (!selectAll) r.collapse(false);
    var s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
    fmtState();
  }
  function endEdit(skipCommit) {
    if (!B.editing) return;
    var o = byId(B.editing), $o = $world.find('.wb-obj[data-id="' + B.editing + '"]');
    B.editing = null;
    if (!o || !$o.length) return;
    var $t = $o.removeClass('editing').find('.wb-text').attr('contenteditable', 'false');
    var html = $t.html().replace(/<br>$/, '');
    if (o.type === 'text' && !$t.text().trim() && !/<img/i.test(html)) { // empty text box → remove
      B.objs = B.objs.filter(function (x) { return x !== o; }); $o.remove(); B.sel = null; decorate(); if (!skipCommit) commit(); return;
    }
    if (html !== (o.html || '')) { o.html = html; if (!skipCommit) commit(); }
    fmtState();
  }
  function exec(cmd, val) {
    var o = byId(B.sel); if (!o || !TEXTUAL[o.type]) return;
    if (B.editing !== o.id) startEdit(o, true);
    try { document.execCommand('styleWithCSS', false, cmd === 'foreColor'); } catch (e) { /* ignore */ }
    document.execCommand(cmd, false, val || null);
    fmtState();
  }

  /* ------------------------------------------------------------------ pointer interaction */
  var drag = null, stroke = null, erasing = false, erasedAny = false;

  function bindPointer() {
    $surf.on('pointerdown', function (e) {
      if (e.button !== 0) return;
      if ($(e.target).closest('.wb-ctx, .wb-style, .wb-rail, .wb-zoom, .wb-link').length) return;
      var pt = toWorld(e);
      if (B.tool === 'pen' || B.tool === 'highlighter') { startStroke(e); return; }
      if (B.tool === 'eraser') { erasing = true; erasedAny = false; eraseAt(e); $surf[0].setPointerCapture(e.pointerId); return; }
      var $h = $(e.target).closest('.h'), $o = $(e.target).closest('.wb-obj');
      if ($o.hasClass('editing')) return;
      $('#railPop').prop('hidden', true);
      if ($h.length && B.sel) {
        var o = byId(B.sel);
        drag = { kind: $h.data('h') === 'rot' ? 'rot' : 'resize', h: $h.data('h'), o: o, start: pt, orig: $.extend({}, o) };
      } else if ($o.length) {
        var ob = byId($o.data('id')), t = Date.now();
        // our own double-tap detection (works for touch, and with pointer capture)
        if (B.lastTap && B.lastTap.id === ob.id && t - B.lastTap.t < 380 && TEXTUAL[ob.type] && B.tool === 'select') {
          B.lastTap = null; e.preventDefault(); startEdit(ob, false); return;
        }
        B.lastTap = { id: ob.id, t: t };
        if (B.editing) endEdit();
        select(ob.id);
        drag = { kind: 'move', o: ob, start: pt, orig: $.extend({}, ob), moved: false };
      } else {
        endEdit(); B.sel = null; decorate();
        return;
      }
      e.preventDefault();
      $surf[0].setPointerCapture(e.pointerId);
    });

    $surf.on('pointermove', function (e) {
      if (stroke) return moveStroke(e);
      if (erasing) return eraseAt(e);
      if (!drag) return;
      var pt = toWorld(e), dx = pt.x - drag.start.x, dy = pt.y - drag.start.y, o = drag.o, g = drag.orig;
      if (drag.kind === 'move') {
        if (Math.abs(dx) + Math.abs(dy) > 2) drag.moved = true;
        o.x = Math.round(g.x + dx); o.y = Math.round(g.y + dy);
        el(o).css({ left: o.x, top: o.y });
      } else if (drag.kind === 'resize') {
        var h = drag.h, min = 24;
        // work in the object's local (unrotated) axes
        var a = -(g.rot || 0) * Math.PI / 180, lx = dx * Math.cos(a) - dy * Math.sin(a), ly = dx * Math.sin(a) + dy * Math.cos(a);
        var x = g.x, y = g.y, w = g.w, hh = g.h;
        if (h.indexOf('e') >= 0) w = Math.max(min, g.w + lx);
        if (h.indexOf('w') >= 0) { w = Math.max(min, g.w - lx); x = g.x + (g.w - w); }
        if (h.indexOf('s') >= 0) hh = Math.max(o.type === 'arrow' ? 24 : min, g.h + ly);
        if (h.indexOf('n') >= 0) { hh = Math.max(min, g.h - ly); y = g.y + (g.h - hh); }
        if (e.shiftKey && h.length === 2) { var ratio = g.w / g.h; if (w / hh > ratio) w = hh * ratio; else hh = w / ratio; }
        if (o.type === 'arrow') hh = g.h;
        o.x = Math.round(x); o.y = Math.round(y); o.w = Math.round(w); o.h = Math.round(hh);
        rerenderOne(o);
      } else if (drag.kind === 'rot') {
        var cx = g.x + g.w / 2, cy = g.y + g.h / 2;
        var ang = Math.atan2(pt.y - cy, pt.x - cx) * 180 / Math.PI - Math.atan2(-g.h / 2, g.w / 2) * 180 / Math.PI;
        if (e.shiftKey) ang = Math.round(ang / 15) * 15;
        ang = ((Math.round(ang) % 360) + 360) % 360;
        if (Math.abs(ang) < 3 || Math.abs(ang - 360) < 3) ang = 0;
        o.rot = ang;
        el(o).css('transform', 'rotate(' + ang + 'deg)');
      }
      placeCtx();
    });

    $surf.on('pointerup pointercancel', function () {
      if (stroke) return endStroke();
      if (erasing) { erasing = false; if (erasedAny) commit(); return; }
      if (!drag) return;
      var d = drag; drag = null;
      if (d.kind !== 'move' || d.moved) commit();
    });

    // Pointer capture retargets dblclick to the surface, so hit-test the point instead.
    $surf.on('dblclick', function (e) {
      if (B.tool !== 'select') return;
      var hit = document.elementFromPoint(e.clientX, e.clientY);
      if (!hit || $(hit).closest('.wb-ctx, .wb-style, .wb-rail, .wb-zoom, .wb-link').length) return;
      var $o = $(hit).closest('.wb-obj');
      if ($o.length) {
        var o = byId($o.data('id'));
        if (o && TEXTUAL[o.type] && B.editing !== o.id) { e.preventDefault(); startEdit(o, false); }
        return;
      }
      var pt = toWorld(e); addShape('text', { x: pt.x + 120, y: pt.y });
    });
    $surf.on('input', '.wb-text', function () { /* live edit; saved on blur */ });
    $surf.on('focusout', '.wb-text', function () {
      setTimeout(function () { if (B.editing && !$(document.activeElement).closest('.wb-obj.editing').length) endEdit(); }, 0);
    });
    $(document).on('selectionchange', function () { if (B.editing) fmtState(); });

    $surf.on('wheel', function (e) {
      var oe = e.originalEvent; if (!oe.ctrlKey && !oe.metaKey) return;
      e.preventDefault(); setZoom(B.zoom * (oe.deltaY < 0 ? 1.1 : 0.9));
    });
  }

  /* ink */
  function sizeCanvas() {
    var dpr = window.devicePixelRatio || 1, w = $surf.width(), h = $surf.height();
    canvas.width = w * dpr; canvas.height = h * dpr; canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  function startStroke(e) {
    var hl = B.tool === 'highlighter', r = $surf[0].getBoundingClientRect();
    stroke = { pts: [[e.clientX - r.left, e.clientY - r.top]], color: B.inkColor, width: hl ? B.inkWidth * 3 + 8 : B.inkWidth, alpha: hl ? .38 : 1 };
    $surf[0].setPointerCapture(e.pointerId);
    e.preventDefault();
  }
  function moveStroke(e) {
    var r = $surf[0].getBoundingClientRect(), p = [e.clientX - r.left, e.clientY - r.top], l = stroke.pts[stroke.pts.length - 1];
    if (Math.hypot(p[0] - l[0], p[1] - l[1]) < 1.5) return;
    stroke.pts.push(p);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.globalAlpha = stroke.alpha; ctx.strokeStyle = stroke.color; ctx.lineWidth = stroke.width * B.zoom; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.stroke(new Path2D(smooth(stroke.pts)));
    ctx.globalAlpha = 1;
  }
  function endStroke() {
    var s = stroke; stroke = null;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    var pts = s.pts.map(function (p) { return [p[0] / B.zoom, p[1] / B.zoom]; });
    if (pts.length === 1) pts.push([pts[0][0] + .5, pts[0][1] + .5]);
    var pad = s.width, xs = pts.map(function (p) { return p[0]; }), ys = pts.map(function (p) { return p[1]; });
    var minx = Math.min.apply(null, xs) - pad, miny = Math.min.apply(null, ys) - pad;
    var w = Math.max.apply(null, xs) - minx + pad, h = Math.max.apply(null, ys) - miny + pad;
    var rel = pts.map(function (p) { return [p[0] - minx, p[1] - miny]; });
    add({ type: 'path', x: Math.round(minx), y: Math.round(miny), w: Math.ceil(w), h: Math.ceil(h), rot: 0, d: smooth(rel), pc: s.color, pw: s.width, alpha: s.alpha }, { silent: true });
  }
  function eraseAt(e) {
    var els = document.elementsFromPoint(e.clientX, e.clientY);
    for (var i = 0; i < els.length; i++) {
      var $p = $(els[i]).closest('.wb-obj.path');
      if ($p.length) {
        var id = $p.data('id');
        B.objs = B.objs.filter(function (o) { return o.id !== id; });
        $p.css({ transition: 'opacity .15s', opacity: 0 }); setTimeout(function () { $p.remove(); }, 150);
        erasedAny = true;
        break;
      }
    }
  }

  /* ------------------------------------------------------------------ actions */
  function del() { var o = byId(B.sel); if (!o) return; endEdit(true); B.objs = B.objs.filter(function (x) { return x !== o; }); el(o).remove(); B.sel = null; decorate(); commit(); }
  function copy() { var o = byId(B.sel); if (o) { B.clip = JSON.stringify(o); W.toast('Copied', { icon: 'copy' }); } }
  function paste() {
    if (!B.clip) return;
    var o = JSON.parse(B.clip); o.x += 24; o.y += 24; B.clip = JSON.stringify(o);
    delete o.id; add(o);
  }
  function duplicate() { var o = byId(B.sel); if (!o) return; var c = JSON.parse(JSON.stringify(o)); delete c.id; c.x += 24; c.y += 24; add(c); }
  function front() { var o = byId(B.sel); if (!o) return; B.objs = B.objs.filter(function (x) { return x !== o; }).concat([o]); render(); commit(); }
  function back() { var o = byId(B.sel); if (!o) return W.toast('Select an object first', { icon: 'layers' }); B.objs = [o].concat(B.objs.filter(function (x) { return x !== o; })); render(); commit(); W.toast('Sent to back', { icon: 'layers' }); }
  function link() {
    var o = byId(B.sel); if (!o) return;
    W.modal({
      title: 'Add a link', body: '<div class="field"><label>URL</label><input class="input" id="lnk" placeholder="https://"></div>',
      onOpen: function ($b) { $b.find('#lnk').val(o.link || ''); },
      buttons: [{ label: o.link ? 'Remove link' : 'Cancel', onClick: function () { if (o.link) { delete o.link; rerenderOne(o); commit(); } } },
        { label: 'Save', cls: 'btn-primary', onClick: function ($b) {
          var v = $.trim($b.find('#lnk').val()); if (!v) return false;
          if (!/^https?:\/\//i.test(v)) v = 'https://' + v;
          o.link = v; rerenderOne(o); commit(); W.toast('Link added', { icon: 'link' });
        } }]
    });
  }
  function clearBoard() {
    if (!B.objs.length) return;
    W.modal({
      title: 'Clear the whole board?', body: '<p class="muted" style="margin:0">This removes everything for everyone. You can undo it with Ctrl+Z.</p>',
      buttons: [{ label: 'Cancel' }, { label: 'Clear board', cls: 'btn-danger', onClick: function () { endEdit(true); B.objs = []; B.sel = null; render(); commit(); } }]
    });
  }
  function setZoom(z) {
    B.zoom = Math.max(.5, Math.min(2, Math.round(z * 100) / 100));
    $world.css('transform', 'scale(' + B.zoom + ')');
    $('#zoomVal').text(Math.round(B.zoom * 100) + '%');
    placeCtx();
  }

  function exportPng() {
    endEdit();
    if (!B.objs.length) return W.toast('The board is empty', { icon: 'info' });
    var minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;
    B.objs.forEach(function (o) { var pad = Math.max(o.w, o.h) * .25; minx = Math.min(minx, o.x - pad); miny = Math.min(miny, o.y - pad); maxx = Math.max(maxx, o.x + o.w + pad); maxy = Math.max(maxy, o.y + o.h + pad); });
    var m = 30, cw = Math.ceil(maxx - minx + m * 2), ch = Math.ceil(maxy - miny + m * 2), sc = 2;
    var cv = document.createElement('canvas'); cv.width = cw * sc; cv.height = ch * sc;
    var c = cv.getContext('2d'); c.scale(sc, sc); c.fillStyle = '#fff'; c.fillRect(0, 0, cw, ch);
    c.translate(m - minx, m - miny);
    B.objs.forEach(function (o) {
      c.save();
      c.translate(o.x + o.w / 2, o.y + o.h / 2); c.rotate((o.rot || 0) * Math.PI / 180); c.translate(-o.w / 2, -o.h / 2);
      if (o.type === 'path') {
        c.globalAlpha = o.alpha || 1; c.strokeStyle = o.pc; c.lineWidth = o.pw; c.lineCap = 'round'; c.lineJoin = 'round'; c.stroke(new Path2D(o.d));
      } else if (o.type === 'img') {
        var im = el(o).find('img')[0]; if (im && im.complete) c.drawImage(im, 0, 0, o.w, o.h);
      } else {
        parts(o).forEach(function (p) {
          var path = new Path2D(p.d);
          if (p.fill && p.fill !== 'none') { c.fillStyle = p.fill; c.fill(path); }
          if (p.stroke) { c.strokeStyle = p.stroke; c.lineWidth = p.sw; c.stroke(path); }
        });
        var $t = el(o).find('.wb-text');
        if ($t.length) {
          var txt = $t[0].innerText.trim(), fs = o.fs || 16, al = o.align || (o.type === 'text' || o.type === 'sticky' ? 'left' : 'center');
          c.fillStyle = o.color || '#0F1B2D'; c.font = '500 ' + fs + 'px Inter, Arial, sans-serif'; c.textBaseline = 'top'; c.textAlign = al;
          var lines = [], maxW = o.w - 24;
          txt.split('\n').forEach(function (para) {
            var line = '';
            para.split(' ').forEach(function (word) { var t = line ? line + ' ' + word : word; if (c.measureText(t).width > maxW && line) { lines.push(line); line = word; } else line = t; });
            lines.push(line);
          });
          var lh = fs * 1.3, total = lines.length * lh, ty = o.type === 'text' ? 6 : o.type === 'sticky' ? 14 : (o.type === 'callout' ? o.h * .84 : o.h) / 2 - total / 2;
          var tx = al === 'center' ? o.w / 2 : al === 'right' ? o.w - 12 : 12 + (o.indent || 0) * 18;
          lines.forEach(function (l, i) { c.fillText(l, tx, ty + i * lh); });
        }
      }
      c.restore();
    });
    var a = document.createElement('a');
    a.href = cv.toDataURL('image/png');
    a.download = ($.trim($('#wbName').text()) || 'whiteboard').replace(/[^\w\- ]+/g, '').replace(/\s+/g, '-').toLowerCase() + '.png';
    document.body.appendChild(a); a.click(); a.remove();
    W.toast('Board exported as PNG', { icon: 'download' });
  }

  /* ------------------------------------------------------------------ UI wiring */
  function swatches($c, list, cls) {
    $c.html(list.map(function (col) { return '<button type="button" class="' + (col === 'none' ? 'none' : '') + '" data-c="' + col + '" style="background:' + (col === 'none' ? '#fff' : col) + '" title="' + (col === 'none' ? 'None' : col) + '"></button>'; }).join(''));
    if (cls) $c.addClass(cls);
  }
  function bindUi() {
    // keep text selection when clicking panel buttons
    $('#wbStyle, #wbCtx, .wb-rail').on('mousedown', 'button', function (e) { e.preventDefault(); });

    $('[data-tool]').on('click', function () { setTool($(this).data('tool')); });
    $('.wb-tools').on('click', '[data-cmd]', function (e) {
      var c = $(this).data('cmd');
      if (c === 'undo') undo();
      if (c === 'redo') redo();
      if (c === 'shapes') { e.stopPropagation(); $('#shapePop').prop('hidden', !$('#shapePop').prop('hidden')); }
      if (c === 'text') { setTool('select'); addShape('text'); }
      if (c === 'image') $('#wbImage').val('').trigger('click');
      if (c === 'clear') clearBoard();
    });
    $('#shapePop').on('click', '[data-shape]', function (e) { e.stopPropagation(); $('#shapePop').prop('hidden', true); setTool('select'); addShape($(this).data('shape')); });
    $(document).on('click', function (e) {
      if (!$(e.target).closest('.shape-wrap').length) $('#shapePop').prop('hidden', true);
      if (!$(e.target).closest('.wb-rail').length) $('#railPop').prop('hidden', true);
    });

    $('#wbImage').on('change', function () {
      var f = this.files[0]; if (!f) return;
      if (f.size > 8 * 1024 * 1024) return W.toast('Images up to 8 MB', { error: true });
      var rd = new FileReader();
      rd.onload = function () {
        var im = new Image();
        im.onload = function () {
          var s = Math.min(1, 320 / Math.max(im.width, im.height)), w = Math.round(im.width * s), h = Math.round(im.height * s), c = viewCenter();
          add({ type: 'img', src: rd.result, x: Math.round(c.x - w / 2), y: Math.round(c.y - h / 2), w: w, h: h, rot: 0 });
        };
        im.src = rd.result;
      };
      rd.readAsDataURL(f);
    });

    $('#wbCtx').on('click', '[data-act]', function () {
      var a = $(this).data('act');
      if (a === 'cut') { copy(); del(); }
      if (a === 'copy') copy();
      if (a === 'duplicate') duplicate();
      if (a === 'link') link();
      if (a === 'front') front();
      if (a === 'delete') del();
    });

    // Style panel
    swatches($('#wbTextColors'), TEXT_COLORS);
    $('#wbSize').on('change', function () { var o = byId(B.sel); if (!o) return; endEdit(); o.fs = +this.value; rerenderOne(o); commit(); });
    var CMD = { bold: 'bold', italic: 'italic', underline: 'underline', strike: 'strikeThrough', sup: 'superscript', sub: 'subscript' };
    $('[data-fmt]').on('click', function () { exec(CMD[$(this).data('fmt')]); });
    $('[data-align]').on('click', function () { var o = byId(B.sel); if (!o) return; endEdit(); o.align = $(this).data('align'); rerenderOne(o); commit(); });
    $('[data-indent]').on('click', function () { var o = byId(B.sel); if (!o) return; endEdit(); o.indent = Math.max(0, Math.min(5, (o.indent || 0) + $(this).data('indent'))); rerenderOne(o); commit(); });
    $('[data-list]').on('click', function () { exec($(this).data('list') === 'ol' ? 'insertOrderedList' : 'insertUnorderedList'); });
    $('#wbTextColors').on('click', 'button', function () {
      var o = byId(B.sel); if (!o) return;
      var col = $(this).data('c');
      if (B.editing) { var sel = window.getSelection(); if (sel && !sel.isCollapsed) { exec('foreColor', col); return; } }
      endEdit(); o.color = col; rerenderOne(o); commit();
    });

    // Rail
    var railMode = null;
    $('#railFill, #railStroke').on('click', function (e) {
      e.stopPropagation();
      var mode = this.id === 'railFill' ? 'fill' : 'stroke', $p = $('#railPop');
      if (!$p.prop('hidden') && railMode === mode) { $p.prop('hidden', true); return; }
      railMode = mode;
      swatches($p.find('.wb-swatches'), mode === 'fill' ? FILLS : STROKES);
      $p.css('top', mode === 'fill' ? 0 : 42).prop('hidden', false);
    });
    $('#railPop').on('click', 'button', function () {
      var o = byId(B.sel);
      if (!o || o.type === 'img') { W.toast('Select a shape first', { icon: 'shapes' }); return; }
      var col = $(this).data('c');
      if (o.type === 'path') { if (col !== 'none') o.pc = col; } else o[railMode] = col;
      if (railMode === 'fill' && TEXTUAL[o.type] && o.type !== 'text' && col !== 'none') {
        // keep text readable on dark/light fills
        var dark = ['#1E88F5', '#2F6BFF', '#13C4A3', '#16B47E', '#EF3B4F', '#7C5CFF'].indexOf(col) >= 0;
        if (!o.colorSet) o.color = dark ? '#FFFFFF' : '#0F1B2D';
      }
      endEdit(); rerenderOne(o); commit();
    });
    $('#railText').on('click', function () { setTool('select'); addShape('text'); });
    $('#railLayers').on('click', back);

    // Ink options
    swatches($('#inkColors'), INK);
    $('#inkColors').on('click', 'button', function () { setInk($(this).data('c')); });
    setInk(INK[0]);
    $('#inkWidth').on('input', function () { B.inkWidth = +this.value; });

    $('#zoomIn').on('click', function () { setZoom(B.zoom + .1); });
    $('#zoomOut').on('click', function () { setZoom(B.zoom - .1); });
    $('#wbExport').on('click', exportPng);
    $('#wbClose').on('click', function () { if (opts.onClose) opts.onClose(); });
    $('#wbName').on('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); this.blur(); } });

    $(window).on('resize', function () { if (B.visible) { sizeCanvas(); placeCtx(); } });

    // Keyboard
    $(document).on('keydown', function (e) {
      if (!B.visible || $('.modal-back').length) return;
      var typing = $(e.target).is('input, textarea, select, [contenteditable="true"]');
      if (e.key === 'Escape' && B.editing) { endEdit(); return; }
      if (typing) return;
      var k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
      if (mod && k === 'z') { e.preventDefault(); return e.shiftKey ? redo() : undo(); }
      if (mod && k === 'y') { e.preventDefault(); return redo(); }
      if (mod && k === 'c') { e.preventDefault(); return copy(); }
      if (mod && k === 'x') { e.preventDefault(); copy(); return del(); }
      if (mod && k === 'v') { e.preventDefault(); return paste(); }
      if (mod && k === 'd') { e.preventDefault(); return duplicate(); }
      if (mod || e.altKey) return;
      if (k === 'delete' || k === 'backspace') { if (B.sel) { e.preventDefault(); del(); } return; }
      if (k === 'escape') { B.sel = null; decorate(); return; }
      if (k === 'enter' && B.sel) { e.preventDefault(); startEdit(byId(B.sel), true); return; }
      if (k.indexOf('arrow') === 0 && B.sel) {
        e.preventDefault();
        var o = byId(B.sel), st = e.shiftKey ? 10 : 1;
        if (k === 'arrowleft') o.x -= st; if (k === 'arrowright') o.x += st; if (k === 'arrowup') o.y -= st; if (k === 'arrowdown') o.y += st;
        el(o).css({ left: o.x, top: o.y }); placeCtx(); clearTimeout(B.nudgeT); B.nudgeT = setTimeout(commit, 400);
        return;
      }
      var tools = { v: 'select', p: 'pen', e: 'eraser', h: null };
      if (tools[k]) { setTool(tools[k]); e.preventDefault(); }
      if (k === 't') { setTool('select'); addShape('text'); e.preventDefault(); }
    });
  }

  /* ------------------------------------------------------------------ collaborators (simulated) */
  var COLORS = ['#7C5CFF', '#F5A524', '#13C4A3'];
  var stickyAdded = false;
  function startCursors() {
    stopCursors();
    var ppl = (opts.people || []).slice(0, 2), $c = $('#wbCursors').empty();
    ppl.forEach(function (p, i) {
      var col = COLORS[i];
      var $r = $('<div class="rc"><svg viewBox="0 0 24 24"><path d="M4 3l7 17 2.5-7L21 10z" fill="' + col + '" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/></svg><b></b></div>');
      $r.find('b').text(p.name.split(' ')[0]).css('background', col);
      $c.append($r);
      var move = function () {
        var w = $surf.width(), h = $surf.height();
        $r.css('transform', 'translate(' + Math.round(60 + Math.random() * (w - 300)) + 'px,' + Math.round(40 + Math.random() * (h - 120)) + 'px)');
      };
      move();
      timers.push(setInterval(move, 2200 + i * 700));
    });
    if (!stickyAdded && ppl[0]) {
      timers.push(setTimeout(function () {
        if (!B.visible || stickyAdded) return;
        stickyAdded = true;
        var x = 70, y = 330;
        $('#wbCursors .rc').first().css('transform', 'translate(' + (x * B.zoom + 150) + 'px,' + (y * B.zoom + 110) + 'px)');
        timers.push(setTimeout(function () {
          if (!B.visible) { stickyAdded = false; return; }
          var o = { id: nid(), type: 'sticky', x: x, y: y, w: 160, h: 130, rot: -3, fill: '#C8F1E4', color: '#0F1B2D', fs: 15, html: '<b>Book catering</b><br>Lunch for 120 🍰' };
          B.objs.push(o); rerenderOne(o, true); commit();
          W.toast(ppl[0].name.split(' ')[0] + ' added a sticky note', { icon: 'sticky' });
        }, 1500));
      }, 5000));
    }
    $('#wbPeople').html(
      '<img src="assets/img/avatars/a1.svg" alt="" title="You" style="--c:var(--brand)">' +
      ppl.map(function (p, i) { return '<img src="' + p.avatar + '" alt="" title="' + W.esc(p.name) + '" style="--c:' + COLORS[i] + '">'; }).join('') +
      '<span title="Viewing">+' + Math.max(0, (opts.total || 128) - 3) + '</span>'
    );
  }
  function stopCursors() { timers.forEach(function (t) { clearInterval(t); clearTimeout(t); }); timers = []; }

  /* ------------------------------------------------------------------ seed board */
  function seed() {
    B.objs = [
      { type: 'text', x: 250, y: 50, w: 420, h: 56, fs: 34, html: '<b>Meeting for event</b>', color: '#0F1B2D', fill: 'none' },
      { type: 'rect', x: 70, y: 170, w: 128, h: 128, fill: '#1E88F5', color: '#FFFFFF', fs: 15, html: '' },
      { type: 'arrow', x: 212, y: 222, w: 74, h: 24, fill: '#0F1B2D' },
      { type: 'sticky', x: 300, y: 160, w: 180, h: 150, rot: -2, fill: '#FFE27A', color: '#0F1B2D', fs: 15, html: '<b>Venue booked ✓</b><br>City Hall, 2nd week of Dec' },
      { type: 'sticky', x: 504, y: 174, w: 180, h: 150, rot: 2, fill: '#FFC9D6', color: '#0F1B2D', fs: 15, html: '<b>Speakers?</b><ul><li>Product lead</li><li>Guest founder</li></ul>' },
      { type: 'callout', x: 700, y: 26, w: 124, h: 110, fill: '#1E88F5', color: '#FFFFFF', fs: 15, html: 'Ideas?' },
      { type: 'ellipse', x: 560, y: 372, w: 168, h: 104, fill: '#13C4A3', color: '#FFFFFF', fs: 17, html: '<b>Launch day 🚀</b>' }
    ];
    B.objs.forEach(function (o) { o.id = nid(); o.rot = o.rot || 0; });
    // a hand-drawn underline under the title
    var pts = []; for (var i = 0; i <= 24; i++) pts.push([i * 15, 6 + Math.sin(i / 3) * 3]);
    B.objs.push({ id: nid(), type: 'path', x: 268, y: 112, w: 372, h: 18, rot: 0, d: smooth(pts), pc: '#EF3B4F', pw: 4, alpha: 1 });
  }

  /* ------------------------------------------------------------------ public API */
  window.WetrooBoard = {
    init: function (o) {
      opts = o || {};
      $surf = $('#wbSurface'); $world = $('#wbWorld');
      canvas = document.getElementById('wbInk'); ctx = canvas.getContext('2d');
      seed(); commit();
      bindPointer(); bindUi();
      setTool('select');
    },
    show: function () {
      B.visible = true;
      setTimeout(function () { sizeCanvas(); render(); startCursors(); }, 30);
    },
    hide: function () { endEdit(); B.visible = false; B.sel = null; stopCursors(); $('#wbCtx, #wbStyle').prop('hidden', true); },
    state: B,
    select: function (i) { var o = B.objs[i]; if (o) select(o.id); },
    exportPng: exportPng
  };
})(jQuery, window, document);
