/* Wetroo — page 1: join a meeting */
$(function () {
  'use strict';
  var W = window.Wetroo;
  $('#yr').text(new Date().getFullYear());

  var saved = W.store.get('name', '');
  if (saved) $('#uname').val(saved);

  // Accept "4829153307", "482 915 3307", "482-915-3307" or an invite link containing the ID
  function parseId(v) {
    v = String(v || '').trim();
    var m = v.match(/\/j\/(\d{9,11})/) || v.match(/(?:^|\D)(\d{3}[\s-]?\d{3}[\s-]?\d{4})(?:\D|$)/);
    var d = (m ? m[1] : v).replace(/\D/g, '');
    return d.length === 10 ? d : null;
  }
  function fmt(d) { return d.slice(0, 3) + ' ' + d.slice(3, 6) + ' ' + d.slice(6); }

  function refresh() {
    $('#joinBtn').prop('disabled', !String($('#mid').val()).trim() || !String($('#uname').val()).trim());
  }
  $('#mid').on('input', function () {
    // auto-format plain digit entry; leave pasted links untouched
    if (/^[\d\s-]*$/.test(this.value)) {
      var d = this.value.replace(/\D/g, '').slice(0, 10);
      this.value = d.slice(0, 3) + (d.length > 3 ? ' ' + d.slice(3, 6) : '') + (d.length > 6 ? ' ' + d.slice(6) : '');
    }
    $('#fMid').removeClass('has-error'); refresh();
  });
  $('#mid').on('paste', function () { var el = this; setTimeout(function () { var id = parseId(el.value); if (id) { el.value = fmt(id); $(el).trigger('input'); } }, 0); });
  $('#uname').on('input', function () { $('#fName').removeClass('has-error'); refresh(); });
  refresh();

  $('.fill-demo').on('click', function (e) {
    e.preventDefault(); $('#mid').val('482 915 3307').trigger('input');
    if (!$('#uname').val()) $('#uname').trigger('focus'); else $('#joinBtn').trigger('focus');
  });

  $('#joinForm').on('submit', function (e) {
    e.preventDefault();
    var id = parseId($('#mid').val()), name = String($('#uname').val()).trim(), ok = true;
    $('.field').removeClass('has-error');
    if (!id) { $('#fMid').addClass('has-error'); ok = false; }
    if (name.length < 2) { $('#fName').addClass('has-error'); ok = false; }
    if (!ok) { $('.j-card').removeClass('shake'); void $('.j-card')[0].offsetWidth; $('.j-card').addClass('shake'); return; }
    if ($('#remember').is(':checked')) W.store.set('name', name); else W.store.set('name', '');
    $('#joinBtn').prop('disabled', true).html('<span class="spinner"></span> Finding meeting…');
    setTimeout(function () { window.location.href = 'join-meeting.html?' + $.param({ mid: id, name: name }); }, 500);
  });

  // Recent meetings (stored by the meeting page)
  var recent = W.store.get('recent', []);
  if (recent.length) {
    $('#recent').prop('hidden', false);
    $('#recentList').html(recent.slice(0, 3).map(function (r) {
      return '<li><button type="button" data-mid="' + r.mid + '"><span class="r-ic">' + W.icon('calendar', 'ic-sm') + '</span><span><b>' + W.esc(r.title) + '</b><small>' + fmt(r.mid) + ' · ' + W.esc(r.when) + '</small></span><span class="r-go">' + W.icon('arrow', 'ic-sm') + '</span></button></li>';
    }).join(''));
    $('#recentList').on('click', 'button', function () { $('#mid').val(fmt(String($(this).data('mid')))).trigger('input'); $('#uname').val() ? $('#joinForm').trigger('submit') : $('#uname').trigger('focus'); });
  }

  $('#hostLink').on('click', function () {
    var n = String($('#uname').val()).trim();
    if (n) $(this).attr('href', 'join-meeting.html?' + $.param({ role: 'host', name: n }));
  });
  $('#helpLink').on('click', function (e) { e.preventDefault(); W.toast('Point this link to your help centre', { icon: 'help' }); });
});
