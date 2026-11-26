/* Wetroo — page 2: pre-join preview & waiting room (Zoom-style) */
$(function () {
  'use strict';
  var W = window.Wetroo;
  var P = W.params();
  var isHost = P.role === 'host';
  var mid = String(P.mid || '').replace(/\D/g, '');
  if (!isHost && mid.length !== 10) { window.location.replace('join.html'); return; }
  if (isHost && mid.length !== 10) mid = String(Math.floor(1e9 + Math.random() * 9e9));
  var title = (P.title || 'Sales meeting').slice(0, 60);
  var fmtMid = mid.slice(0, 3) + ' ' + mid.slice(3, 6) + ' ' + mid.slice(6);

  var mediaState = 'pending'; // pending | ok | denied | none | unsupported
  var stream = null, micOn = true, camOn = true, audioMode = 'computer', analyser = null, meterT = null, actx = null;

  /* ---------- Header & card text ---------- */
  document.title = (isHost ? 'Start ' : 'Join ') + title + ' — Wetroo';
  $('#pTitle, #waitMeeting').text(title);
  $('#pMid').text(fmtMid);
  $('#dialId').text(fmtMid + ' #');
  function clock() { $('#pClock').text(W.time()); }
  clock(); setInterval(clock, 15000);

  var people = W.people(8, '');
  if (isHost) {
    $('#readyTitle').text('Start your meeting');
    $('#whoText').text('No one else is here yet — invite people once you’re in.');
    $('#hostedBy').html('Meeting ID <b>' + fmtMid + '</b>');
    $('#joinNow').text('Start meeting');
    $('#joinNoVideo').text('Start without video');
    $('.p-back').html(W.icon('chev-l', 'ic-xs') + ' Back');
  } else {
    $('#stack').html(people.slice(1, 5).map(function (p) { return '<img src="' + p.avatar + '" alt="" title="' + W.esc(p.name) + '">'; }).join('') + '<span>+124</span>');
  }

  var savedName = P.name || W.store.get('name', '');
  $('#pName').val(savedName);
  function syncName() {
    var n = String($('#pName').val()).trim();
    $('#pvName').text(n || 'You');
    $('#pvInitials').text(n ? W.initials(n) : '?');
  }
  $('#pName').on('input', function () { $('#fName').removeClass('has-error'); syncName(); });
  syncName();

  // remembered preferences
  var prefs = W.store.get('joinPrefs', { mute: false, nocam: false });
  $('#optMute').prop('checked', prefs.mute);
  $('#optCam').prop('checked', prefs.nocam);
  if (prefs.mute) micOn = false;
  if (prefs.nocam) camOn = false;
  $('#optMute, #optCam').on('change', function () {
    W.store.set('joinPrefs', { mute: $('#optMute').is(':checked'), nocam: $('#optCam').is(':checked') });
  });

  /* ---------- Checks ---------- */
  function check(k, state, text) { $('[data-check="' + k + '"]').removeClass('ok warn bad').addClass(state).find('em').text(text); }
  (function net() {
    var c = navigator.connection, rtt = c && c.rtt ? c.rtt : 30 + Math.round(Math.random() * 30);
    setTimeout(function () {
      if (navigator.onLine === false) return check('net', 'bad', 'Offline');
      check('net', rtt < 150 ? 'ok' : 'warn', (rtt < 80 ? 'Excellent' : rtt < 150 ? 'Good' : 'Fair') + ' · ' + rtt + ' ms');
    }, 900);
  })();

  /* ---------- Media ---------- */
  function startMedia(constraints) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      check('cam', 'bad', 'Needs HTTPS or localhost'); check('mic', 'bad', 'Needs HTTPS or localhost');
      $('#pvMsg').text('Camera preview needs HTTPS or localhost');
      mediaState = 'unsupported'; renderMenus([], [], '', '');
      return;
    }
    if (stream) stream.getTracks().forEach(function (t) { t.stop(); });
    navigator.mediaDevices.getUserMedia(constraints || { video: { width: 1280, height: 720 }, audio: true }).then(function (s) {
      stream = s; mediaState = 'ok';
      $('#pvVideo')[0].srcObject = s;
      var vt = s.getVideoTracks()[0], at = s.getAudioTracks()[0];
      check('cam', vt ? 'ok' : 'bad', vt ? (vt.label || 'Working') : 'Not found');
      check('mic', at ? 'ok' : 'bad', at ? (at.label || 'Working') : 'Not found');
      apply(); meter(s); listDevices();
    }).catch(function (err) {
      var denied = err && (err.name === 'NotAllowedError' || err.name === 'SecurityError');
      check('cam', 'bad', denied ? 'Permission blocked' : 'Not available');
      check('mic', 'bad', denied ? 'Permission blocked' : 'Not available');
      $('#pvMsg').text(denied ? 'Allow camera access in your browser to see a preview' : 'No camera found — you can still join');
      mediaState = denied ? 'denied' : 'none';
      camOn = false; setBtn('cam'); apply();
      listDevices();
    });
  }
  function apply() {
    if (stream) {
      stream.getVideoTracks().forEach(function (t) { t.enabled = camOn; });
      stream.getAudioTracks().forEach(function (t) { t.enabled = micOn && audioMode === 'computer'; });
    }
    $('#pv').toggleClass('live', !!stream && camOn);
    if (!camOn && stream) $('#pvMsg').text('Camera is off');
    $('#pvMeter').toggleClass('muted', !micOn || audioMode !== 'computer');
  }
  function setBtn(k) {
    var on = k === 'mic' ? micOn : camOn, $b = $(k === 'mic' ? '#tMic' : '#tCam');
    $b.toggleClass('off', !on).toggleClass('on', on)
      .attr('data-tip', k === 'mic' ? (on ? 'Mute microphone' : 'Unmute microphone') : (on ? 'Turn off camera' : 'Turn on camera'))
      .find('use').attr('href', '#i-' + (k === 'mic' ? 'mic' : 'video') + (on ? '' : '-off'));
  }
  function meter(s) {
    if (meterT) clearInterval(meterT);
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC || !s.getAudioTracks().length) return;
    try {
      actx = actx || new AC();
      analyser = actx.createAnalyser(); analyser.fftSize = 256;
      actx.createMediaStreamSource(s).connect(analyser);
    } catch (e) { return; }
    var data = new Uint8Array(analyser.frequencyBinCount), $bars = $('#pvMeter i');
    meterT = setInterval(function () {
      analyser.getByteFrequencyData(data);
      var sum = 0; for (var i = 0; i < data.length; i++) sum += data[i];
      var lvl = micOn && audioMode === 'computer' ? Math.min(1, sum / data.length / 45) : 0;
      var n = Math.round(lvl * 6);
      $bars.each(function (i) { $(this).toggleClass('on', i < n).css('height', i < n ? (6 + i * 2.4) + 'px' : '5px'); });
      $('#levelBar').css('width', Math.round(lvl * 100) + '%');
    }, 90);
  }
  function listDevices() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) { renderMenus([], [], '', ''); return; }
    navigator.mediaDevices.enumerateDevices().catch(function () { return []; }).then(function (list) {
      var cur = {
        audioinput: stream && stream.getAudioTracks()[0] ? stream.getAudioTracks()[0].getSettings().deviceId : '',
        videoinput: stream && stream.getVideoTracks()[0] ? stream.getVideoTracks()[0].getSettings().deviceId : ''
      };
      var groups = { audioinput: [], videoinput: [], audiooutput: [] };
      list.forEach(function (d) { if (groups[d.kind]) groups[d.kind].push(d); });
      function fill($sel, arr, fallback) {
        if (!arr.length) return;
        $sel.html(arr.map(function (d, i) { return '<option value="' + W.esc(d.deviceId) + '">' + W.esc(d.label || fallback + ' ' + (i + 1)) + '</option>'; }).join(''));
      }
      fill($('#sMic'), groups.audioinput, 'Microphone');
      fill($('#sCam'), groups.videoinput, 'Camera');
      fill($('#sSpk'), groups.audiooutput, 'Speaker');
      if (cur.audioinput) $('#sMic').val(cur.audioinput);
      if (cur.videoinput) $('#sCam').val(cur.videoinput);
      renderMenus(groups.audioinput, groups.videoinput, cur.audioinput, cur.videoinput);
    });
  }
  // Caret dropdowns: real devices when we have permission, otherwise a clear message + action
  function renderMenus(mics, cams, curMic, curCam) {
    function build($m, arr, curId, kind) {
      var isMic = kind === 'audioinput', noun = isMic ? 'microphone' : 'camera';
      var named = arr.filter(function (d) { return d.label; });
      var html = '<h6>' + (isMic ? 'Microphone' : 'Camera') + '</h6>';
      if (named.length) {
        html += named.map(function (d) {
          return '<button data-dev="' + W.esc(d.deviceId) + '" data-kind="' + kind + '" class="' + (d.deviceId === curId ? 'on' : '') + '">' + W.esc(d.label) + '</button>';
        }).join('');
      } else {
        var msg = {
          pending: 'Looking for your ' + noun + '…',
          denied: 'Access to your ' + noun + ' is blocked. Allow it from the camera icon in the address bar, then try again.',
          none: arr.length ? 'Allow access to choose a ' + noun + '.' : 'No ' + noun + ' found. Plug one in and try again.',
          unsupported: 'Open this page over HTTPS (or localhost) to use your ' + noun + '.',
          ok: 'No ' + noun + ' found.'
        }[mediaState];
        html += '<p class="menu-note">' + W.icon(isMic ? 'mic-off' : 'video-off', 'ic-sm') + '<span>' + msg + '</span></p>';
        if (mediaState !== 'pending' && mediaState !== 'unsupported') html += '<hr><button data-retry>' + W.icon('refresh', 'ic-sm') + (mediaState === 'denied' || arr.length ? 'Allow access' : 'Try again') + '</button>';
      }
      $m.html(html);
    }
    build($('#mMic'), mics || [], curMic, 'audioinput');
    build($('#mCam'), cams || [], curCam, 'videoinput');
  }
  renderMenus([], [], '', '');

  function switchDevice(kind, id) {
    var c = { video: camOn || true, audio: true };
    var curA = $('#sMic').val(), curV = $('#sCam').val();
    if (kind === 'audioinput') curA = id; else curV = id;
    c.audio = curA ? { deviceId: { exact: curA } } : true;
    c.video = curV ? { deviceId: { exact: curV }, width: 1280, height: 720 } : true;
    startMedia(c);
    W.toast((kind === 'audioinput' ? 'Microphone' : 'Camera') + ' switched', { icon: kind === 'audioinput' ? 'mic' : 'video' });
  }

  $('#tMic').on('click', function () { micOn = !micOn; setBtn('mic'); apply(); });
  $('#tCam').on('click', function () {
    camOn = !camOn; setBtn('cam');
    if (camOn && !stream) startMedia(); else apply();
  });
  $('#sMic').on('change', function () { switchDevice('audioinput', this.value); });
  $('#sCam').on('change', function () { switchDevice('videoinput', this.value); });

  // Caret dropdowns & effects menu
  $('[data-menu]').on('click', function (e) {
    e.stopPropagation();
    var $m = $('#' + $(this).data('menu')), open = $m.prop('hidden');
    $('.pv-menu').prop('hidden', true);
    $m.prop('hidden', !open);
  });
  $(document).on('click', function () { $('.pv-menu').prop('hidden', true); });
  $('.pv-menu').on('click', function (e) { e.stopPropagation(); });
  $('.pv-menu').on('click', '[data-dev]', function () {
    $(this).siblings().removeClass('on'); $(this).addClass('on');
    var kind = $(this).data('kind'), id = $(this).data('dev');
    $(kind === 'audioinput' ? '#sMic' : '#sCam').val(id);
    $('.pv-menu').prop('hidden', true);
    switchDevice(kind, id);
  });
  $('.pv-menu').on('click', '[data-retry]', function () {
    $('.pv-menu').prop('hidden', true);
    mediaState = 'pending'; renderMenus([], [], '', '');
    camOn = true; setBtn('cam');
    startMedia();
  });
  if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) navigator.mediaDevices.addEventListener('devicechange', listDevices);

  $('#mFx').on('click', '[data-fx]', function () {
    var fx = $(this).data('fx');
    if (fx === 'mirror') { $(this).toggleClass('on'); $('#pv').toggleClass('mirror', $(this).hasClass('on')); return; }
    $('#mFx [data-fx]').not('[data-fx="mirror"]').removeClass('on'); $(this).addClass('on');
    $('#pv').removeClass('fx-touch fx-warm fx-cool fx-bw');
    if (fx !== 'none') $('#pv').addClass('fx-' + fx);
    W.store.set('fx', fx);
  });
  $('#pv').addClass('mirror');
  var fx0 = W.store.get('fx', 'none');
  if (fx0 !== 'none') $('#mFx [data-fx="' + fx0 + '"]').trigger('click');

  // Speaker test: a short two-note chime
  $('#testSpk').on('click', function () {
    var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    actx = actx || new AC();
    if (actx.resume) actx.resume();
    [660, 880].forEach(function (f, i) {
      var o = actx.createOscillator(), g = actx.createGain(), t = actx.currentTime + i * .22;
      o.frequency.value = f; o.type = 'sine';
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.18, t + .02); g.gain.exponentialRampToValueAtTime(.001, t + .5);
      o.connect(g).connect(actx.destination); o.start(t); o.stop(t + .55);
    });
    var $b = $(this).text('Playing…');
    setTimeout(function () {
      $b.text('Test');
      W.modal({
        title: 'Did you hear the chime?', body: '<p class="muted" style="margin:0">If not, pick another speaker from the list or check your volume.</p>',
        buttons: [{ label: 'No', onClick: function () { check('spk', 'warn', 'Not heard — try another'); } }, { label: 'Yes, I heard it', cls: 'btn-primary', onClick: function () { check('spk', 'ok', $('#sSpk option:selected').text() || 'Working'); } }]
      });
    }, 800);
  });
  $('#sSpk').on('change', function () {
    var v = $('#pvVideo')[0];
    if (v.setSinkId) v.setSinkId(this.value).catch(function () {});
    check('spk', '', 'Not tested');
  });

  // Audio mode
  $('.audio-opts').on('click', 'button', function () {
    audioMode = $(this).data('audio');
    $('.audio-opts button').removeClass('on'); $(this).addClass('on');
    $('#devBox').prop('hidden', audioMode !== 'computer');
    $('#dialBox').prop('hidden', audioMode !== 'phone');
    $('#tMic').prop('disabled', audioMode !== 'computer').css('opacity', audioMode === 'computer' ? 1 : .45);
    apply();
  });

  setBtn('mic'); setBtn('cam');
  startMedia();

  /* ---------- Join & waiting room ---------- */
  var waitT = null, admitT = null;
  function join(withVideo) {
    var name = String($('#pName').val()).trim();
    if (name.length < 2) { $('#fName').addClass('has-error'); $('#pName').trigger('focus'); return; }
    W.store.set('name', name);
    var q = {
      mid: mid, name: name, title: title, role: isHost ? 'host' : 'guest',
      mic: micOn && audioMode === 'computer' && !$('#optMute').is(':checked') ? 1 : 0,
      cam: withVideo && camOn && !$('#optCam').is(':checked') ? 1 : 0,
      audio: audioMode
    };
    var recent = W.store.get('recent', []).filter(function (r) { return r.mid !== mid; });
    recent.unshift({ mid: mid, title: title, when: new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) });
    W.store.set('recent', recent.slice(0, 5));

    var go = function () {
      if (meterT) clearInterval(meterT);
      if (stream) stream.getTracks().forEach(function (t) { t.stop(); });
      window.location.href = 'meeting.html?' + $.param(q);
    };
    if (isHost) { $('#joinNow').prop('disabled', true).html('<span class="spinner"></span> Starting…'); setTimeout(go, 700); return; }

    // Waiting room
    $('#stepReady').prop('hidden', true); $('#stepWait').prop('hidden', false);
    $('#waitTitle').text('Asking to join…'); $('#waitSub').text('You’ll join the meeting when the host lets you in.');
    $('.wait-ring').removeClass('ok');
    var secs = 0;
    waitT = setInterval(function () { secs++; $('#waitTime').text(Math.floor(secs / 60) + ':' + ('0' + secs % 60).slice(-2)); }, 1000);
    admitT = setTimeout(function () {
      clearInterval(waitT);
      $('.wait-ring').addClass('ok');
      $('#waitTitle').text('You’re in!'); $('#waitSub').text('The host let you in. Joining ' + title + '…');
      $('#cancelWait').prop('disabled', true);
      setTimeout(go, 900);
    }, 3000);
  }
  $('#joinNow').on('click', function () { join(true); });
  $('#joinNoVideo').on('click', function () { join(false); });
  $('#cancelWait').on('click', function () {
    clearInterval(waitT); clearTimeout(admitT);
    $('#stepWait').prop('hidden', true); $('#stepReady').prop('hidden', false);
    $('#waitTime').text('0:00');
    W.toast('Request cancelled', { icon: 'x' });
  });
  $('#pName').on('keydown', function (e) { if (e.key === 'Enter') join(true); });
});
