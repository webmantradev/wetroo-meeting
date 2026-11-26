/* Wetroo — shared helpers (toasts, modals, icons, demo data) */
(function ($, window) {
  'use strict';

  var W = window.Wetroo = {};

  // jQuery 4 dropped $.trim — keep a tiny shim so the code also runs on jQuery 3.
  if (!$.trim) $.trim = function (s) { return s == null ? '' : String(s).trim(); };

  W.icon = function (name, cls) {
    return '<svg class="ic ' + (cls || '') + '" aria-hidden="true"><use href="#i-' + name + '"></use></svg>';
  };

  W.esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };

  W.initials = function (name) {
    var p = String(name || '?').trim().split(/\s+/);
    return ((p[0] || '')[0] + ((p[1] || '')[0] || '')).toUpperCase();
  };

  W.params = function () {
    var out = {};
    window.location.search.replace(/^\?/, '').split('&').forEach(function (kv) {
      if (!kv) return;
      var i = kv.indexOf('=');
      out[decodeURIComponent(i < 0 ? kv : kv.slice(0, i))] = i < 0 ? '' : decodeURIComponent(kv.slice(i + 1).replace(/\+/g, ' '));
    });
    return out;
  };

  W.time = function (d) {
    d = d || new Date();
    var h = d.getHours(), m = d.getMinutes(), ap = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m + ' ' + ap;
  };

  W.store = {
    get: function (k, d) { try { var v = localStorage.getItem('wetroo.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem('wetroo.' + k, JSON.stringify(v)); } catch (e) { /* storage unavailable */ } }
  };

  /* ---------- Toasts ---------- */
  W.toast = function (msg, opts) {
    opts = opts || {};
    var $wrap = $('.toasts');
    if (!$wrap.length) $wrap = $('<div class="toasts" role="status" aria-live="polite"></div>').appendTo('body');
    var $t = $('<div class="toast' + (opts.error ? ' err' : '') + '">' + W.icon(opts.icon || (opts.error ? 'info' : 'check'), 'ic-sm') + '<span></span></div>');
    $t.find('span').text(msg);
    $wrap.append($t);
    while ($wrap.children().length > 3) $wrap.children().first().remove();
    setTimeout(function () { $t.addClass('out'); setTimeout(function () { $t.remove(); }, 260); }, opts.ms || 2600);
  };

  /* ---------- Modals ---------- */
  W.modal = function (o) {
    var $b = $(
      '<div class="modal-back" role="dialog" aria-modal="true">' +
        '<div class="modal" style="max-width:' + (o.width || 460) + 'px">' +
          '<div class="modal-h"><h3></h3><button class="icon-btn" data-close aria-label="Close">' + W.icon('x') + '</button></div>' +
          '<div class="modal-b"></div>' +
          (o.footer === false ? '' : '<div class="modal-f"></div>') +
        '</div>' +
      '</div>'
    );
    $b.find('h3').text(o.title || '');
    $b.find('.modal-b').html(o.body || '');
    var $f = $b.find('.modal-f');
    (o.buttons || [{ label: 'Close', cls: 'btn-ghost', close: true }]).forEach(function (bt) {
      var $btn = $('<button class="btn btn-sm ' + (bt.cls || 'btn-ghost') + '"></button>').html(bt.label);
      $btn.on('click', function () {
        var keep = bt.onClick ? bt.onClick($b) === false : false;
        if (bt.close !== false && !keep) close();
      });
      $f.append($btn);
    });
    function close() {
      $b.css({ transition: 'opacity .15s', opacity: 0 });
      setTimeout(function () { $b.remove(); if (o.onClose) o.onClose(); }, 150);
      $(document).off('keydown.modal');
    }
    $b.on('click', function (e) { if (e.target === this) close(); });
    $b.on('click', '[data-close]', close);
    $(document).on('keydown.modal', function (e) { if (e.key === 'Escape') close(); });
    $('body').append($b);
    if (o.onOpen) o.onOpen($b);
    setTimeout(function () { $b.find('input,textarea,select').filter(':visible').first().trigger('focus'); }, 60);
    return { $el: $b, close: close };
  };

  W.copy = function (text, label) {
    function done() { W.toast((label || 'Copied') + ' to clipboard', { icon: 'copy' }); }
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(done, fallback);
    } else fallback();
    function fallback() {
      var $t = $('<textarea style="position:fixed;opacity:0">').val(text).appendTo('body');
      $t[0].select();
      try { document.execCommand('copy'); } catch (e) { /* ignore */ }
      $t.remove();
      done();
    }
  };

  /* ---------- Demo people ---------- */
  var FIRST = ['Jacquelin', 'Robert', 'Ratan', 'Jane', 'Mohammed', 'Benjamin', 'Sutton', 'Chandler', 'Watson', 'Bella', 'Christopher', 'James', 'Henry', 'Isabella', 'Ross', 'Sophia', 'Peter', 'Grace', 'Nicole', 'Mira', 'Aarav', 'Priya', 'Liam', 'Olivia', 'Noah', 'Emma', 'Arjun', 'Zara', 'Ethan', 'Ava', 'Kabir', 'Maya', 'Lucas', 'Anaya', 'Daniel', 'Chloe'];
  var LAST = ['Roy', 'Klein', 'Sharma', 'Charlotte', 'Fahadh', 'Stone', 'Joey', 'Bing', 'Jack', 'Stephen', 'Moore', 'Patrick', 'Liam', 'Reyes', 'Kevin', 'Mathew', 'Parker', 'Edwards', 'Shah', 'Kapoor', 'Mehta', 'Iyer', 'Nair', 'Brooks', 'Fernandes', 'Kim', 'Rao'];
  var STATUSES = ['Joined 10 mins ago', 'Just 10 mins ago', 'Joined 8 mins ago', 'Joined 12 mins ago', 'Joined 5 mins ago', 'Joined 2 mins ago'];

  W.people = function (count, me) {
    var list = [{ id: 'me', name: me || 'You', me: true, avatar: 'assets/img/avatars/a1.svg', status: 'Just now', mic: true, cam: true, host: true }];
    var used = {};
    for (var i = 1; i < count; i++) {
      var f = FIRST[(i - 1) % FIRST.length], li = (i * 7 + Math.floor(i / FIRST.length)) % LAST.length, l = LAST[li];
      while (used[f + ' ' + l]) { li = (li + 1) % LAST.length; l = LAST[li]; }
      used[f + ' ' + l] = 1;
      list.push({
        id: 'p' + i,
        name: f + ' ' + l,
        avatar: 'assets/img/avatars/a' + ((i % 31) + 2) + '.svg',
        status: STATUSES[i % STATUSES.length],
        mic: i % 9 === 3,           // most people muted, a few unmuted
        cam: !(i % 11 === 5 || i % 13 === 7),
        hand: false,
        cohost: i === 2
      });
    }
    return list;
  };
})(jQuery, window);
