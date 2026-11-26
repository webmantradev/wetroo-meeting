/* Wetroo — meeting room
   Front-end only: participants, chat replies and poll votes are simulated so the
   UI can be reviewed end to end. Swap the "sim" functions for your signalling /
   WebRTC / chat backend events when wiring it up. */
$(function () {
  'use strict';
  var W = window.Wetroo, icon = W.icon, esc = W.esc;

  /* =====================================================================
     State
     ===================================================================== */
  var P = W.params();
  var myName = (P.name || W.store.get('name', '') || 'You').slice(0, 40);
  var isHost = P.role !== 'guest';
  var S = {
    title: (P.title || 'Sales meeting').slice(0, 60),
    mid: (P.mid || '4829153307').replace(/\D/g, '').slice(0, 10),
    people: W.people(128, myName),
    page: 0, perPage: 25,
    layout: 'gallery',
    pinned: null,
    speaking: null,
    mic: P.mic !== '0',
    cam: P.cam !== '0',
    stream: null,
    rec: { on: true, paused: false, secs: 0 },
    view: 'gallery',
    tab: 'people',
    panelOpen: true,
    unread: 0,
    sort: false,
    filter: 'all',
    locked: false,
    captions: false,
    chatDisabled: false,
    chatFilter: 'all',
    chatQuery: '',
    attach: null
  };
  var me = S.people[0];
  me.mic = S.mic; me.cam = S.cam; me.host = isHost;
  var byId = function (id) { for (var i = 0; i < S.people.length; i++) if (S.people[i].id === id) return S.people[i]; return null; };
  var personByName = function (n) { for (var i = 0; i < S.people.length; i++) if (S.people[i].name === n) return S.people[i]; return null; };

  /* =====================================================================
     Header
     ===================================================================== */
  var fmtMid = function (m) { return m.slice(0, 3) + ' ' + m.slice(3, 6) + ' ' + m.slice(6); };
  document.title = S.title + ' — Wetroo';
  $('#mTitle, #sideTitle').text(S.title);
  $('#midText').text(fmtMid(S.mid));
  $('#meName').text(myName);
  $('#meRole').text(isHost ? 'Host' : 'Guest');
  $('#midChip').on('click', function () { W.copy(fmtMid(S.mid), 'Meeting ID'); });

  /* =====================================================================
     Local camera / microphone
     ===================================================================== */
  var analyser = null;
  function startMedia() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { if (S.cam) setCam(false, true); return; }
    navigator.mediaDevices.getUserMedia({ video: { width: 1280, height: 720 }, audio: true }).then(function (s) {
      S.stream = s;
      applyTracks();
      renderStage();
      try {
        var AC = window.AudioContext || window.webkitAudioContext, ctx = new AC();
        analyser = ctx.createAnalyser(); analyser.fftSize = 256;
        ctx.createMediaStreamSource(s).connect(analyser);
      } catch (e) { analyser = null; }
    }).catch(function () {
      S.stream = null;
      if (S.cam) { setCam(false, true); W.toast('Camera / mic not available — you joined with them off', { icon: 'video-off', error: true }); }
    });
  }
  function applyTracks() {
    if (!S.stream) return;
    S.stream.getVideoTracks().forEach(function (t) { t.enabled = S.cam; });
    S.stream.getAudioTracks().forEach(function (t) { t.enabled = S.mic; });
  }
  // Mic level → green ring on the mic button and "speaking" on my tile
  setInterval(function () {
    if (!analyser || !S.mic) { $('#btnMic').css('--lvl', 0); return; }
    var d = new Uint8Array(analyser.frequencyBinCount); analyser.getByteFrequencyData(d);
    var sum = 0; for (var i = 0; i < d.length; i++) sum += d[i];
    var lvl = Math.min(1, sum / d.length / 40);
    $('#btnMic').addClass('speaking-ring').css('--lvl', lvl.toFixed(2));
    $('.tile[data-id="me"]').toggleClass('speaking', lvl > .35);
  }, 120);

  function setMic(on, silent) {
    S.mic = me.mic = on; applyTracks();
    $('#btnMic').toggleClass('off', !on).attr('data-tip', on ? 'Mute (M)' : 'Unmute (M)').find('use').attr('href', on ? '#i-mic' : '#i-mic-off');
    updateTile(me); renderPeople();
    if (!silent) W.toast(on ? 'Microphone on' : 'You are muted', { icon: on ? 'mic' : 'mic-off' });
  }
  function setCam(on, silent) {
    S.cam = me.cam = on; applyTracks();
    $('#btnCam').toggleClass('off', !on).attr('data-tip', on ? 'Turn camera off (V)' : 'Turn camera on (V)').find('use').attr('href', on ? '#i-video' : '#i-video-off');
    updateTile(me); renderPeople();
    if (!silent) W.toast(on ? 'Camera on' : 'Camera off', { icon: on ? 'video' : 'video-off' });
  }
  $('#btnMic').on('click', function () { setMic(!S.mic); });
  $('#btnCam').on('click', function () {
    if (!S.cam && !S.stream) { S.cam = true; startMedia(); setCam(true, true); return; }
    setCam(!S.cam);
  });

  /* =====================================================================
     Stage: gallery & speaker layouts
     ===================================================================== */
  function tileHtml(p, opts) {
    opts = opts || {};
    var media;
    if (p.me && S.cam && S.stream) media = '<video autoplay muted playsinline></video>';
    else if (p.cam) media = '<img src="' + p.avatar + '" alt="" loading="lazy" draggable="false">';
    else media = '<div class="off"><span>' + esc(W.initials(p.name)) + '</span></div>';
    return '<div class="tile' + (opts.anim ? ' anim' : '') + (p.me ? ' me' : '') + (S.speaking === p.id ? ' speaking' : '') + '" data-id="' + p.id + '"' + (opts.delay ? ' style="animation-delay:' + opts.delay + 'ms"' : '') + '>' +
      media +
      (p.hand ? '<span class="hand">✋</span>' : '') +
      (S.pinned === p.id ? '<span class="pin-flag">' + icon('pin', 'ic-xs') + '</span>' : '<span class="eq"><i></i><i></i><i></i></span>') +
      '<span class="nm">' + icon(p.mic ? 'mic' : 'mic-off', p.mic ? 'live' : '') + esc(p.me ? 'Me' : p.name) + '</span>' +
      '<div class="t-act"><button data-pin="' + p.id + '" title="' + (S.pinned === p.id ? 'Unpin' : 'Pin') + '">' + icon('pin', 'ic-xs') + '</button></div>' +
    '</div>';
  }
  function attachVideo($scope) {
    $scope.find('.tile[data-id="me"] video').each(function () { if (S.stream && this.srcObject !== S.stream) this.srcObject = S.stream; });
  }
  function updateTile(p) {
    $('.tile[data-id="' + p.id + '"]').each(function () {
      var $n = $(tileHtml(p));
      $n.css('animation', 'none');
      $(this).replaceWith($n);
    });
    attachVideo($('#stage'));
  }

  function computeGrid() {
    var $g = $('#viewGallery');
    var w = $g.width() - 36, h = $g.height() - 18 - 36 - 10;
    var cols = w > 980 ? 5 : w > 720 ? 4 : w > 480 ? 3 : 2;
    var gap = 8, tileW = (w - gap * (cols - 1)) / cols, tileH = tileW * 10 / 16;
    var rows = Math.max(1, Math.min(5, Math.floor((h + gap) / (tileH + gap))));
    if (rows * (tileH + gap) - gap > h) tileH = (h - gap * (rows - 1)) / rows;
    S.perPage = cols * rows;
    $('#grid').css({ '--cols': cols, '--rowh': Math.floor(tileH) + 'px' });
  }

  function ordered() {
    // Me first, pinned next, raised hands, then everyone else
    var arr = S.people.slice(1);
    arr.sort(function (a, b) { return (b.id === S.pinned) - (a.id === S.pinned) || (b.hand ? 1 : 0) - (a.hand ? 1 : 0); });
    return [me].concat(arr);
  }

  var lastPageKey = '';
  function renderStage() {
    if (S.view === 'share') return renderFilmstrip();
    if (S.view !== 'gallery') return;
    var list = ordered(), html = '';
    if (S.layout === 'speaker') {
      var mainId = S.pinned || S.speaking || 'p1', main = byId(mainId) || list[1];
      $('#speakerMain').html(tileHtml(main, { anim: true })); lastPageKey = '';
      var strip = list.filter(function (p) { return p.id !== main.id; });
      var fit = Math.max(2, Math.floor(($('#viewGallery').width() - 36) / 176));
      strip.slice(0, fit).forEach(function (p, i) { html += tileHtml(p, { delay: i * 20 }); });
      $('#grid').html(html).css({ '--cols': '', '--rowh': '' });
      $('#pager').css('visibility', 'hidden');
    } else {
      computeGrid();
      var pages = Math.ceil(list.length / S.perPage);
      S.page = Math.min(S.page, pages - 1);
      var key = S.page + ':' + S.perPage, anim = key !== lastPageKey; lastPageKey = key;
      list.slice(S.page * S.perPage, (S.page + 1) * S.perPage).forEach(function (p, i) { html += tileHtml(p, { delay: i * 18, anim: anim }); });
      $('#grid').html(html);
      $('#pgText').text((S.page + 1) + ' / ' + pages);
      $('#pgPrev').prop('disabled', S.page === 0);
      $('#pgNext').prop('disabled', S.page >= pages - 1);
      $('#pager').css('visibility', pages > 1 ? 'visible' : 'hidden');
    }
    attachVideo($('#viewGallery'));
  }
  $('#pgPrev').on('click', function () { S.page--; renderStage(); });
  $('#pgNext').on('click', function () { S.page++; renderStage(); });

  function setLayout(l) {
    S.layout = l;
    $('.layout-switch button').removeClass('active').filter('[data-layout="' + l + '"]').addClass('active');
    $('#viewGallery').toggleClass('speaker', l === 'speaker');
    $('[data-more="layout"] span').text(l === 'speaker' ? 'Gallery view' : 'Speaker view');
    if (S.view !== 'gallery') showView('gallery');
    renderStage();
  }
  $('.layout-switch button').on('click', function () { setLayout($(this).data('layout')); });

  $('#stage').on('click', '[data-pin]', function (e) {
    e.stopPropagation();
    var id = $(this).data('pin');
    togglePin(id);
  });
  $('#stage').on('dblclick', '.tile', function () { togglePin($(this).data('id')); });
  function togglePin(id) {
    S.pinned = S.pinned === id ? null : id;
    var p = byId(id);
    W.toast(S.pinned ? (p.me ? 'You pinned yourself' : 'Pinned ' + p.name) : 'Unpinned', { icon: 'pin' });
    if (S.pinned) S.page = 0;
    renderStage();
  }

  $(window).on('resize', debounce(renderStage, 150));
  function debounce(fn, ms) { var t; return function () { clearTimeout(t); t = setTimeout(fn, ms); }; }

  /* Active speaker simulation */
  var LINES = [
    'Let’s start with the launch timeline for the event.', 'The venue confirmed availability for the second week.',
    'Can we get the design team to share the banners today?', 'Registrations are up compared to last quarter.',
    'I’ll add the speaker list to the whiteboard.', 'We should open early-bird pricing next Monday.',
    'Marketing will push the email campaign on Thursday.', 'Let’s keep the agenda tight — ninety minutes max.'
  ];
  setInterval(function () {
    var visible = $('#viewGallery .tile, #filmstrip .tile').map(function () { return $(this).data('id'); }).get().filter(function (id) { return id !== 'me'; });
    if (!visible.length) return;
    var id = visible[Math.floor(Math.random() * Math.min(visible.length, 12))];
    var prev = S.speaking; S.speaking = id;
    $('.tile[data-id="' + prev + '"]').removeClass('speaking');
    $('.tile[data-id="' + id + '"]').addClass('speaking');
    if (S.layout === 'speaker' && !S.pinned && S.view === 'gallery') renderStage();
    if (S.captions) {
      $('#captions').prop('hidden', false).find('b').text(byId(id).name + ':');
      $('#captions span').text(LINES[Math.floor(Math.random() * LINES.length)]);
    }
  }, 2600);

  /* =====================================================================
     Views (gallery / share / board / material)
     ===================================================================== */
  function showView(v) {
    if (S.view === v) return;
    var prev = S.view;
    if (prev === 'share') stopShare(true);
    if (prev === 'board') WetrooBoard.hide();
    if (prev === 'material') $('#materialBody').empty();
    S.view = v;
    $('.view').removeClass('active');
    $({ gallery: '#viewGallery', share: '#viewShare', board: '#viewBoard', material: '#viewMaterial' }[v]).addClass('active');
    $('#btnShare').toggleClass('active', v === 'share' || v === 'material');
    $('#btnBoard, #tbBoard').toggleClass('active', v === 'board');
    $('#btnBoard').attr('data-tip', v === 'board' ? 'Close whiteboard (W)' : 'Whiteboard (W)');
    $('#tbBoard span').text(v === 'board' ? 'Close board' : 'Whiteboard');
    $('[data-more="board"] span').text(v === 'board' ? 'Close whiteboard' : 'Open whiteboard');
    if (v === 'gallery') renderStage();
    if (v === 'board') WetrooBoard.show();
  }

  /* --- Share popover --- */
  function closePops(except) { $('.pop, .menu').not(except).prop('hidden', true); }
  function togglePop($p) { var open = $p.prop('hidden'); closePops($p); $p.prop('hidden', !open); }
  $('#btnShare').on('click', function (e) { e.stopPropagation(); togglePop($('#popShare')); });
  $('#btnReact').on('click', function (e) { e.stopPropagation(); togglePop($('#popReact')); if (!$('#popReact').prop('hidden')) $('#emojiSearch').val('').trigger('input').trigger('focus'); });
  $('#btnMore').on('click', function (e) { e.stopPropagation(); togglePop($('#popMore')); });
  $(document).on('click', function (e) { if (!$(e.target).closest('.pop, .menu').length) closePops(); });
  $('.pop, .menu').on('click', function (e) { e.stopPropagation(); });

  $('#popShare').on('click', '[data-share]', function () {
    closePops();
    var k = $(this).data('share');
    if (k === 'screen') startShare();
    if (k === 'board') toggleBoard();
    if (k === 'material') openMaterial();
  });

  /* --- Screen share --- */
  var FILES = [['folder', 'Brand assets'], ['folder', 'Campaigns'], ['folder', 'Event photos'], ['PDF', 'Q4 report', '#EF3B4F'], ['PNG', 'Venue map', '#2F6BFF'], ['MOV', 'Promo cut', '#7C5CFF'], ['XLS', 'Budget', '#16B47E'], ['PNG', 'Logo kit', '#2F6BFF'], ['DOC', 'Agenda', '#1F56E6'], ['MP4', 'Teaser', '#7C5CFF'], ['CSV', 'Speakers', '#16B47E'], ['PNG', 'Floor plan', '#2F6BFF'], ['KEY', 'Pitch deck', '#F5A524'], ['PDF', 'Contract', '#EF3B4F'], ['PNG', 'Banner', '#2F6BFF']];
  $('#mdFiles').html(FILES.map(function (f) {
    return '<div class="md-file"><div class="fi">' + (f[0] === 'folder' ? '<div class="folder"></div>' : '<div class="doc"><b style="background:' + f[2] + '">' + f[0] + '</b></div>') + '</div>' + esc(f[1]) + '</div>';
  }).join(''));

  var shareStream = null;
  function startShare() {
    showView('share');
    $('#shareScreen').removeClass('real');
    $('#shareBannerText').text('You are sharing your screen');
    if (navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia) {
      navigator.mediaDevices.getDisplayMedia({ video: true, audio: false }).then(function (s) {
        shareStream = s;
        $('#shareVideo')[0].srcObject = s;
        $('#shareScreen').addClass('real');
        $('#shareBannerText').text('You are sharing another application window');
        s.getVideoTracks()[0].addEventListener('ended', function () { if (S.view === 'share') showView('gallery'); });
        W.toast('Everyone can now see your screen', { icon: 'monitor' });
      }).catch(function () {
        $('#shareBannerText').text('You are sharing another application window (preview)');
        W.toast('Showing a sample screen — allow screen capture to share yours', { icon: 'info' });
      });
    } else W.toast('Showing a sample screen — this browser can’t capture the screen', { icon: 'info' });
  }
  function stopShare(silent) {
    if (shareStream) { shareStream.getTracks().forEach(function (t) { t.stop(); }); shareStream = null; }
    $('#shareVideo')[0].srcObject = null;
    if (!silent) W.toast('Screen sharing stopped', { icon: 'monitor' });
  }
  $('#stopShare').on('click', function () { stopShare(); S.view = 'share'; showView('gallery'); });
  function renderFilmstrip() {
    var list = ordered(), fit = Math.max(2, Math.floor(($('#filmstrip').height() + 8) / 121) - 1), html = '';
    list.slice(0, fit).forEach(function (p) { html += tileHtml(p); });
    html += '<div class="more-tile">+' + (list.length - fit) + ' more</div>';
    $('#filmstrip').html(html);
    attachVideo($('#filmstrip'));
  }

  /* --- Share material --- */
  function openMaterial() {
    var m = W.modal({
      title: 'Share material',
      body: '<div class="drop" id="drop">' + icon('upload') + '<b>Drop a file here or click to browse</b>Images, videos or PDFs — shown to everyone on the stage</div>',
      buttons: [{ label: 'Cancel', cls: 'btn-ghost' }]
    });
    var $d = m.$el.find('#drop');
    $d.on('click', function () { $('#materialInput').val('').trigger('click'); });
    $d.on('dragover', function (e) { e.preventDefault(); $d.addClass('over'); }).on('dragleave', function () { $d.removeClass('over'); });
    $d.on('drop', function (e) { e.preventDefault(); var f = e.originalEvent.dataTransfer.files[0]; if (f) { m.close(); presentFile(f); } });
    $('#materialInput').off('change').on('change', function () { if (this.files[0]) { m.close(); presentFile(this.files[0]); } });
  }
  function presentFile(f) {
    var url = URL.createObjectURL(f), $b = $('#materialBody').empty(), type = f.type || '';
    if (/^image\//.test(type)) $b.append($('<img alt="">').attr('src', url));
    else if (/^video\//.test(type)) $b.append($('<video controls autoplay></video>').attr('src', url));
    else if (type === 'application/pdf') $b.append($('<iframe title="Shared PDF"></iframe>').attr('src', url));
    else { W.toast('That file type can’t be presented — try an image, video or PDF', { error: true }); return; }
    S.view === 'material' || showView('material');
    $('#materialBody').append($b.children());
    $('#matName').text(f.name);
    W.toast('Presenting ' + f.name, { icon: 'file' });
  }
  // keep the new content when switching into material view
  var _show = showView;
  showView = function (v) { var kept = v === 'material' ? $('#materialBody').children().detach() : null; _show(v); if (kept) $('#materialBody').append(kept); };
  $('#stopMaterial').on('click', function () { showView('gallery'); W.toast('Stopped presenting', { icon: 'file' }); });

  /* --- Whiteboard --- */
  function toggleBoard() {
    dismissCoach();
    if (S.view === 'board') { showView('gallery'); return; }
    showView('board');
    W.toast('Whiteboard shared with everyone', { icon: 'pen' });
  }
  $('#btnBoard, #tbBoard').on('click', function (e) { e.stopPropagation(); closePops(); toggleBoard(); });
  var coachSeen = !!W.store.get('coachBoard', 0);
  function dismissCoach() { coachSeen = true; $('#coach').prop('hidden', true); W.store.set('coachBoard', 1); }
  // Any use of the dock or a menu counts as having seen the tip, so it never pops over an open menu
  // capture phase: dock buttons stop propagation, so listen before they do
  document.getElementById('dock').addEventListener('pointerdown', function (e) { if (!$(e.target).closest('#coach').length) dismissCoach(); }, true);
  $('#coachOk').on('click', function (e) { e.stopPropagation(); dismissCoach(); });
  setTimeout(function () { if (!coachSeen && S.view === 'gallery' && $('.pop:not([hidden]), .modal-back').length === 0) $('#coach').prop('hidden', false); }, 1800);
  WetrooBoard.init({ me: myName, people: S.people.slice(1, 6), onClose: function () { showView('gallery'); } });

  /* =====================================================================
     Reactions & raise hand
     ===================================================================== */
  var EMOJI = [['😀', 'grin smile happy'], ['😂', 'laugh joy lol'], ['🤣', 'rofl laugh'], ['😊', 'blush smile'], ['😍', 'love heart eyes'], ['😎', 'cool sunglasses'], ['🤩', 'star struck wow'],
    ['😮', 'wow surprised'], ['🤔', 'think hmm'], ['😅', 'sweat phew'], ['😇', 'angel'], ['🥳', 'party celebrate'], ['😴', 'sleep tired'], ['😢', 'sad cry'],
    ['😡', 'angry mad'], ['🤯', 'mind blown'], ['😬', 'grimace awkward'], ['🙃', 'upside down'], ['😉', 'wink'], ['😋', 'yum tasty'], ['🤗', 'hug'],
    ['😏', 'smirk'], ['🥺', 'please plead'], ['😱', 'scream shock'], ['🤝', 'handshake deal'], ['👏', 'clap applause'], ['👍', 'thumbs up yes like'], ['👎', 'thumbs down no'],
    ['🙌', 'hooray raise'], ['🙏', 'thanks pray please'], ['💪', 'strong muscle'], ['✌️', 'peace victory'], ['👋', 'wave hi hello bye'], ['🫶', 'heart hands love'], ['❤️', 'heart love red'],
    ['🔥', 'fire lit hot'], ['🎉', 'party tada celebrate'], ['💯', 'hundred perfect'], ['✅', 'done check yes'], ['⭐', 'star'], ['🚀', 'rocket launch ship'], ['💡', 'idea bulb']];
  var QUICK = ['👏', '❤️', '👍', '😂', '🎉', '🔥', '💯'];
  $('#emojiGrid').html(EMOJI.map(function (e) { return '<button data-e="' + e[0] + '" data-k="' + e[1] + '" title="' + e[1].split(' ')[0] + '">' + e[0] + '</button>'; }).join(''));
  $('#quickRow').html(QUICK.map(function (e) { return '<button data-e="' + e + '">' + e + '</button>'; }).join(''));
  $('#emojiSearch').on('input', function () {
    var q = this.value.toLowerCase().trim();
    $('#emojiGrid button').each(function () { $(this).toggle(!q || $(this).data('k').indexOf(q) >= 0); });
  });
  $('#popReact').on('click', '[data-e]', function () {
    react($(this).data('e'), me);
    closePops();
  });
  function react(e, who) {
    fly(e, who.me ? 'You' : who.name.split(' ')[0]);
    var $t = $('.tile[data-id="' + who.id + '"]');
    $t.find('.burst').remove();
    $t.append($('<span class="burst"></span>').text(e));
    setTimeout(function () { $t.find('.burst').remove(); }, 1700);
  }
  function fly(e, label) {
    var $l = $('#reactLayer'), x = 8 + Math.random() * 80;
    var $f = $('<span class="fly"></span>').text(e).css({ left: x + '%', '--dx1': rnd(-20, 20) + 'px', '--dx2': rnd(-60, 60) + 'px', '--dx3': rnd(-90, 90) + 'px', 'animation-duration': rnd(28, 38) / 10 + 's' });
    if (label) $f.append($('<small></small>').text(label));
    $l.append($f);
    setTimeout(function () { $f.remove(); }, 4000);
  }
  function rnd(a, b) { return Math.round(a + Math.random() * (b - a)); }

  $('#raiseHand').on('click', function () { setHand(me, !me.hand); closePops(); });
  function setHand(p, on, quiet) {
    p.hand = on;
    if (p.me) $('#raiseHand').toggleClass('on', on).text(on ? '✋ Lower Hand' : '✋ Raise Hand');
    if (!quiet) W.toast(p.me ? (on ? 'Your hand is raised' : 'Hand lowered') : p.name + (on ? ' raised a hand' : ' lowered their hand'), { icon: 'hand' });
    updateTile(p); renderPeople();
    if (on && !p.me) renderStage();
  }

  /* =====================================================================
     Side panel
     ===================================================================== */
  function moveInk() {
    var $a = $('.tabs button.active');
    if (!$a.length || !$a.is(':visible')) return;
    $('#tabInk').css({ left: $a.position().left + 12, width: $a.outerWidth() - 24 });
  }
  function setTab(t) {
    S.tab = t;
    $('.tabs button').removeClass('active').filter('[data-tab="' + t + '"]').addClass('active');
    $('.pane').removeClass('active').filter('[data-pane="' + t + '"]').addClass('active');
    moveInk();
    if (t === 'chat') { S.unread = 0; updateUnread(); scrollChat(); setTimeout(function () { $('#msgInput').trigger('focus'); }, 50); }
    syncDock();
  }
  function setPanel(open, tab) {
    S.panelOpen = open;
    if (tab) setTab(tab);
    $('#side').toggleClass('closed', !open);
    $('#panelBtn').toggleClass('on', open);
    syncDock();
    setTimeout(function () { renderStage(); moveInk(); }, 380);
  }
  function syncDock() {
    $('#btnPeople').toggleClass('active', S.panelOpen && S.tab === 'people');
    $('#btnChat').toggleClass('active', S.panelOpen && S.tab === 'chat');
    if (S.panelOpen && S.tab === 'chat') { S.unread = 0; updateUnread(); }
  }
  $('.tabs button').on('click', function () { setTab($(this).data('tab')); });
  $('#sideClose').on('click', function () { setPanel(false); });
  $('#panelBtn').on('click', function () { setPanel(!S.panelOpen); });
  $('#btnPeople').on('click', function () { setPanel(!(S.panelOpen && S.tab === 'people'), 'people'); });
  $('#btnChat').on('click', function () { setPanel(!(S.panelOpen && S.tab === 'chat'), 'chat'); });

  /* ---------------- Participants ---------------- */
  function renderPeople() {
    var q = $('#ppSearch').val().toLowerCase().trim();
    var list = S.people.filter(function (p) {
      if (q && p.name.toLowerCase().indexOf(q) < 0 && !(p.me && 'me'.indexOf(q) === 0)) return false;
      if (S.filter === 'hand') return p.hand;
      if (S.filter === 'unmuted') return p.mic;
      if (S.filter === 'camoff') return !p.cam;
      return true;
    });
    var rest = list.filter(function (p) { return !p.me; });
    rest.sort(function (a, b) { return (b.hand ? 1 : 0) - (a.hand ? 1 : 0) || (S.sort ? a.name.localeCompare(b.name) : 0); });
    if (list[0] && list[0].me) rest.unshift(list[0]);
    var html = rest.map(function (p) {
      var tag = p.me ? (isHost ? '<span class="tag">Host</span>' : '') : (p.cohost ? '<span class="tag co">Co-host</span>' : '');
      return '<li class="pp" data-id="' + p.id + '">' +
        '<span class="avatar"><img src="' + p.avatar + '" alt="" loading="lazy"></span>' +
        '<div class="pp-info"><b>' + esc(p.me ? 'Me' : p.name) + ' ' + tag + '</b><small>' + esc(p.status) + '</small></div>' +
        (p.hand ? '<span class="pp-hand" title="Hand raised">✋</span>' : '') +
        (!p.cam ? '<span class="pp-btn" title="Camera off">' + icon('video-off', 'ic-sm cam-off') + '</span>' : '') +
        '<div class="d-wrap"><button class="pp-btn pp-more" aria-label="More">' + icon('more-v', 'ic-sm') + '</button></div>' +
        '<button class="pp-btn pp-mic ' + (p.mic ? 'mic-on' : 'mic-off') + '" title="' + (p.mic ? 'Mute' : 'Muted') + '">' + icon(p.mic ? 'mic' : 'mic-off', 'ic-sm') + '</button>' +
      '</li>';
    }).join('');
    $('#ppList').html(html || '<li class="pp-empty">No one matches “' + esc(q || S.filter) + '”.</li>');
    var hands = S.people.filter(function (p) { return p.hand; }).length;
    $('#ppHands').prop('hidden', !hands).find('span').text(hands + ' raised hand' + (hands > 1 ? 's' : ''));
    $('#peopleCount, #tabCount').text(S.people.length);
  }
  $('#ppSearch').on('input', debounce(renderPeople, 80));
  $('#ppSort').on('click', function () { S.sort = !S.sort; $(this).toggleClass('on', S.sort); renderPeople(); W.toast(S.sort ? 'Sorted A–Z' : 'Sorted by join order', { icon: 'sort' }); });
  $('#ppFilterBtn').on('click', function (e) { e.stopPropagation(); togglePop($('#ppFilter')); });
  $('#ppFilter').on('click', 'button', function () {
    S.filter = $(this).data('f');
    $('#ppFilter button').removeClass('on'); $(this).addClass('on');
    $('#ppFilterBtn').toggleClass('on', S.filter !== 'all');
    closePops(); renderPeople();
  });
  $('#lowerAll').on('click', lowerAll);
  function lowerAll() {
    S.people.forEach(function (p) { p.hand = false; });
    $('#raiseHand').removeClass('on').text('✋ Raise Hand');
    renderPeople(); renderStage(); W.toast('All hands lowered', { icon: 'hand' });
  }

  $('#ppList').on('click', '.pp-mic', function () {
    var p = byId($(this).closest('.pp').data('id'));
    if (p.me) return setMic(!S.mic);
    if (!isHost) return W.toast('Only the host can mute others', { error: true });
    if (p.mic) { p.mic = false; updateTile(p); renderPeople(); W.toast('Muted ' + p.name, { icon: 'mic-off' }); }
    else W.toast('Asked ' + p.name + ' to unmute', { icon: 'mic' });
  });
  $('#ppList').on('click', '.pp-more', function (e) {
    e.stopPropagation();
    var $w = $(this).parent(), p = byId($(this).closest('.pp').data('id'));
    closePops();
    $('.pp-menu').remove();
    var items = '<button data-pm="pin">' + icon('pin', 'ic-sm') + (S.pinned === p.id ? 'Unpin' : 'Pin to stage') + '</button>';
    if (!p.me) {
      items += '<button data-pm="dm">' + icon('chat', 'ic-sm') + 'Send private message</button>';
      if (isHost) {
        items += '<button data-pm="cohost">' + icon('crown', 'ic-sm') + (p.cohost ? 'Remove co-host' : 'Make co-host') + '</button>';
        if (p.hand) items += '<button data-pm="lower">' + icon('hand', 'ic-sm') + 'Lower hand</button>';
        items += '<hr><button data-pm="remove" class="danger">' + icon('user-x', 'ic-sm') + 'Remove from meeting</button>';
      }
    } else items += '<button data-pm="rename">' + icon('pen', 'ic-sm') + 'Rename</button>';
    var $m = $('<div class="menu pp-menu">' + items + '</div>').appendTo($w);
    var r = $w[0].getBoundingClientRect();
    if (r.bottom + 230 > window.innerHeight) $m.addClass('up');
    $m.on('click', function (ev) { ev.stopPropagation(); });
    $m.on('click', '[data-pm]', function () {
      var a = $(this).data('pm'); $m.remove();
      if (a === 'pin') togglePin(p.id);
      if (a === 'dm') { setTab('chat'); setChatTo(p.id); }
      if (a === 'cohost') { p.cohost = !p.cohost; renderPeople(); W.toast(p.name + (p.cohost ? ' is now a co-host' : ' is no longer a co-host'), { icon: 'crown' }); }
      if (a === 'lower') setHand(p, false);
      if (a === 'rename') renameMe();
      if (a === 'remove') W.modal({
        title: 'Remove ' + p.name + '?', body: '<p class="muted" style="margin:0">They will be removed from this meeting and won’t be able to rejoin while it’s locked.</p>',
        buttons: [{ label: 'Cancel' }, { label: 'Remove', cls: 'btn-danger', onClick: function () { removePerson(p); } }]
      });
    });
  });
  $(document).on('click', function () { $('.pp-menu').remove(); });
  function removePerson(p) {
    S.people = S.people.filter(function (x) { return x !== p; });
    if (S.pinned === p.id) S.pinned = null;
    renderPeople(); renderStage(); sysMsg(p.name + ' was removed from the meeting');
    W.toast(p.name + ' removed', { icon: 'user-x' });
  }
  function renameMe() {
    W.modal({
      title: 'Rename', body: '<div class="field"><label>Display name</label><input class="input" id="rn" maxlength="40"></div>',
      onOpen: function ($b) { $b.find('#rn').val(myName); },
      buttons: [{ label: 'Cancel' }, { label: 'Save', cls: 'btn-primary', onClick: function ($b) {
        var v = $.trim($b.find('#rn').val()); if (v.length < 2) return false;
        myName = me.name = v; $('#meName').text(v); W.store.set('name', v); renderPeople(); W.toast('You are now “' + v + '”', { icon: 'check' });
      } }]
    });
  }

  $('#muteAll').on('click', function () {
    if (!isHost) return W.toast('Only the host can mute everyone', { error: true });
    S.people.forEach(function (p) { if (!p.me) p.mic = false; });
    renderPeople(); renderStage();
    W.toast('Everyone except you has been muted', { icon: 'mic-off' });
  });
  $('#actionsBtn').on('click', function (e) { e.stopPropagation(); togglePop($('#actionsMenu')); });
  $('#actionsMenu').on('click', '[data-a]', function () {
    var a = $(this).data('a'); closePops();
    if (!isHost && a !== 'export') return W.toast('Only the host can change meeting settings', { error: true });
    if (a === 'lower') lowerAll();
    if (a === 'lock') setLock(!S.locked);
    if (a === 'chat') {
      S.chatDisabled = !S.chatDisabled;
      $(this).text(S.chatDisabled ? 'Enable chat for attendees' : 'Disable chat for attendees');
      sysMsg(S.chatDisabled ? 'Host turned off chat for attendees' : 'Host turned chat back on');
      W.toast(S.chatDisabled ? 'Attendee chat disabled' : 'Attendee chat enabled', { icon: 'chat' });
    }
    if (a === 'waiting') { var on = $(this).text().indexOf('Enable') === 0; $(this).text(on ? 'Disable waiting room' : 'Enable waiting room'); W.toast(on ? 'Waiting room on — new people wait for approval' : 'Waiting room off', { icon: 'shield' }); }
    if (a === 'export') {
      var csv = 'Name,Joined,Mic,Camera\n' + S.people.map(function (p) { return '"' + p.name.replace(/"/g, '""') + '",' + p.status + ',' + (p.mic ? 'on' : 'off') + ',' + (p.cam ? 'on' : 'off'); }).join('\n');
      download('attendees-' + S.mid + '.csv', csv, 'text/csv');
    }
  });
  function setLock(on) {
    S.locked = on;
    $('#lockChip').prop('hidden', !on);
    $('[data-a="lock"]').text(on ? 'Unlock meeting' : 'Lock meeting');
    $('[data-more="lock"] span').text(on ? 'Unlock meeting' : 'Lock meeting');
    sysMsg(on ? 'Meeting locked — no one new can join' : 'Meeting unlocked');
    W.toast(on ? 'Meeting locked' : 'Meeting unlocked', { icon: 'lock' });
  }
  function download(name, text, type) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: type || 'text/plain' }));
    a.download = name; document.body.appendChild(a); a.click(); a.remove();
    W.toast('Downloaded ' + name, { icon: 'download' });
  }

  /* Invite */
  var link = 'https://meet.wetroo.com/j/' + S.mid;
  $('#inviteBtn').on('click', function () {
    var m = W.modal({
      title: 'Invite people', width: 480,
      body: '<div class="info-row">' + icon('link', 'ic-sm') + '<span>' + esc(link) + '</span><button class="btn btn-soft btn-sm" id="cpLink">Copy</button></div>' +
        '<div class="field" style="margin-top:14px"><label>Invite by email</label><div class="email-chips" id="chips"><input id="chipIn" placeholder="name@company.com, press Enter"></div></div>' +
        '<div class="field"><label>Message</label><textarea class="input" rows="3" id="invMsg">Join me in “' + esc(S.title) + '” on Wetroo.</textarea></div>',
      buttons: [{ label: 'Cancel' }, { label: icon('send', 'ic-sm') + ' Send invites', cls: 'btn-primary', onClick: function ($b) {
        var n = $b.find('.chip').length + ($.trim($b.find('#chipIn').val()) ? 1 : 0);
        if (!n) { $b.find('.email-chips').css('border-color', 'var(--danger)'); return false; }
        W.toast(n + ' invite' + (n > 1 ? 's' : '') + ' sent', { icon: 'mail' });
      } }]
    });
    var $b = m.$el;
    $b.find('#cpLink').on('click', function () { W.copy(link, 'Invite link'); });
    $b.find('#chipIn').on('keydown', function (e) {
      if ((e.key === 'Enter' || e.key === ',') && this.value.trim()) {
        e.preventDefault();
        var v = this.value.trim().replace(/,$/, '');
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) { W.toast('“' + v + '” isn’t a valid email', { error: true }); return; }
        $('<span class="chip"></span>').text(v).append('<button aria-label="Remove">' + icon('x', 'ic-xs') + '</button>').insertBefore(this);
        this.value = '';
      } else if (e.key === 'Backspace' && !this.value) $(this).prev('.chip').remove();
    });
    $b.on('click', '.chip button', function () { $(this).parent().remove(); });
  });

  /* ---------------- Chat ---------------- */
  var chat = [];
  var ME_ID = 'me';
  function now() { return W.time(); }
  function linkify(text) {
    var safe = esc(text);
    safe = safe.replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>');
    safe = safe.replace(/@([A-Z][a-z]+(?: [A-Z][a-z]+)?)/g, function (m, n) { return personByName(n) || n === myName ? '<span class="mention">@' + n + '</span>' : m; });
    return safe;
  }
  function firstUrl(t) { var m = String(t || '').match(/https?:\/\/[^\s]+/); return m ? m[0] : null; }
  function linkCard(url) {
    var host = url.replace(/^https?:\/\//, '').split('/')[0];
    return '<a class="link-card" href="' + esc(url) + '" target="_blank" rel="noopener"><div class="lc-top"><span class="lc-ic">' + icon('calendar') + '</span><div><b>Q4 Launch Event — Agenda &amp; registration</b><p>Everything you need for the launch: schedule, speakers, venue map and the registration form.</p></div></div>' +
      '<div class="lc-src"><img src="assets/img/wetroo-mark.svg" alt="">' + esc(host) + '</div></a>';
  }

  function msgHtml(m) {
    if (m.sys) return '<div class="sys-msg" data-mid="' + m.id + '">' + esc(m.text) + '</div>';
    var p = m.from === ME_ID ? me : byId(m.from) || { name: m.name, avatar: 'assets/img/avatars/a2.svg' };
    var out = m.from === ME_ID, body = '';
    if (m.file) {
      body = '<div class="file-chip">' + (m.file.img ? '<img class="thumb" src="' + m.file.url + '" alt="">' : '<span class="fi">' + icon('file', 'ic-sm') + '</span><div><b>' + esc(m.file.name) + '</b><small>' + esc(m.file.size) + '</small></div>') + '</div>';
      if (m.text) body = '<div class="bubble">' + linkify(m.text) + '</div>' + body;
    } else {
      body = '<div class="bubble">' + linkify(m.text) + (m.card ? linkCard(m.card) : '') + '</div>';
    }
    var reacts = '';
    if (m.reacts) Object.keys(m.reacts).forEach(function (e) {
      var r = m.reacts[e]; if (!r.n) return;
      reacts += '<button data-r="' + e + '" class="' + (r.mine ? 'mine' : '') + '">' + e + ' ' + r.n + '</button>';
    });
    return '<div class="msg' + (out ? ' out' : '') + (m.to ? ' private' : '') + '" data-mid="' + m.id + '">' +
      (out ? '' : '<span class="avatar"><img src="' + p.avatar + '" alt=""></span>') +
      '<div class="msg-body">' +
        '<div class="msg-name">' + (out ? 'You' : esc(p.name)) + (m.to ? '<span>privately' + (out ? ' to ' + esc((byId(m.to) || {}).name || '') : '') + '</span>' : '') + '</div>' +
        '<div class="msg-hover">' + body + '<div class="msg-tools">' + ['👍', '❤️', '😂', '🎉'].map(function (e) { return '<button data-qr="' + e + '">' + e + '</button>'; }).join('') + '</div></div>' +
        (reacts ? '<div class="reacts">' + reacts + '</div>' : '') +
        '<div class="msg-meta">' + m.time + (out ? icon(m.read ? 'check2' : 'check') : '') + '</div>' +
      '</div></div>';
  }
  function visibleMsg(m) {
    if (S.chatQuery && (m.text || '').toLowerCase().indexOf(S.chatQuery) < 0 && !(m.file && m.file.name.toLowerCase().indexOf(S.chatQuery) >= 0)) return false;
    if (S.chatFilter === 'mentions') return !m.sys && (m.text || '').indexOf('@' + myName) >= 0;
    if (S.chatFilter === 'files') return !m.sys && (m.file || firstUrl(m.text));
    return true;
  }
  function renderChat() {
    var list = chat.filter(visibleMsg);
    $('#chatList').html('<div class="day-sep">Today</div>' + (list.length ? list.map(msgHtml).join('') : '<div class="pp-empty">No messages here yet.</div>'));
    scrollChat();
  }
  function scrollChat() { var el = $('#chatList')[0]; el.scrollTop = el.scrollHeight; }
  function pushMsg(m) {
    m.id = m.id || 'm' + Date.now() + Math.random().toString(16).slice(2, 6);
    m.time = m.time || now();
    chat.push(m);
    if (visibleMsg(m)) {
      $('#chatList .pp-empty').remove();
      $('#chatList').append(msgHtml(m)); scrollChat();
    }
    if (!(S.panelOpen && S.tab === 'chat') && m.from !== ME_ID && !m.sys) { S.unread++; updateUnread(); }
    return m;
  }
  function sysMsg(t) { pushMsg({ sys: true, text: t }); }
  function updateUnread() {
    $('#chatBadge').prop('hidden', !S.unread).text(S.unread > 9 ? '9+' : S.unread);
    $('#tabChatBadge').prop('hidden', !S.unread);
  }

  // Seed conversation (mirrors the reference flow)
  var james = personByName('James Patrick') || S.people[12];
  james.name = 'James Patrick';
  var seed = [
    { from: james.id, text: 'Could anyone share the page link', time: '03:35 PM', reacts: { '😂': { n: 1 } } },
    { from: ME_ID, text: 'I will share with you @James Patrick', time: '03:37 PM', read: true },
    { from: ME_ID, text: 'https://meet.wetroo.com/events/q4-launch', card: 'https://meet.wetroo.com/events/q4-launch', time: '03:37 PM', read: true },
    { from: james.id, text: 'Thanks for Sharing the link', time: '03:38 PM' }
  ];
  seed.forEach(function (m) { m.id = 's' + chat.length; chat.push(m); });
  renderChat();

  // Composer
  var $in = $('#msgInput');
  function autosize() { $in.css('height', 'auto').css('height', Math.min(110, $in[0].scrollHeight) + 'px'); $('#sendBtn').prop('disabled', !$.trim($in.val()) && !S.attach); }
  $in.on('input', function () { autosize(); mentionCheck(); });
  $in.on('keydown', function (e) {
    if (!$('#mentionPop').prop('hidden')) {
      var $b = $('#mentionPop button'), i = $b.index($b.filter('.on'));
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); $b.removeClass('on').eq((i + (e.key === 'ArrowDown' ? 1 : -1) + $b.length) % $b.length).addClass('on')[0].scrollIntoView({ block: 'nearest' }); return; }
      if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); $b.filter('.on').trigger('click'); return; }
      if (e.key === 'Escape') { $('#mentionPop').prop('hidden', true); return; }
    }
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('#composer').trigger('submit'); }
  });
  function mentionCheck() {
    var v = $in.val().slice(0, $in[0].selectionStart), m = v.match(/@([A-Za-z ]{0,20})$/);
    if (!m) return $('#mentionPop').prop('hidden', true);
    var q = m[1].toLowerCase();
    var hits = S.people.filter(function (p) { return !p.me && p.name.toLowerCase().indexOf(q) === 0; }).slice(0, 6);
    if (!hits.length) return $('#mentionPop').prop('hidden', true);
    $('#mentionPop').html(hits.map(function (p, i) { return '<button type="button" class="' + (i ? '' : 'on') + '" data-n="' + esc(p.name) + '"><span class="avatar"><img src="' + p.avatar + '" alt=""></span>' + esc(p.name) + '</button>'; }).join('')).prop('hidden', false);
  }
  $('#mentionPop').on('mousedown', 'button', function (e) { e.preventDefault(); }).on('click', 'button', function () {
    var pos = $in[0].selectionStart, v = $in.val(), before = v.slice(0, pos).replace(/@([A-Za-z ]{0,20})$/, '@' + $(this).data('n') + ' ');
    $in.val(before + v.slice(pos)); $in[0].selectionStart = $in[0].selectionEnd = before.length;
    $('#mentionPop').prop('hidden', true); $in.trigger('focus'); autosize();
  });
  $('#emojiMini').html(['😀', '😂', '😍', '👍', '🙏', '🎉', '🔥', '👏', '😎', '🤔', '❤️', '✅', '🚀', '💡', '😅', '👋'].map(function (e) { return '<button type="button">' + e + '</button>'; }).join(''));
  $('#emojiBtn').on('click', function (e) { e.stopPropagation(); $('#emojiMini').prop('hidden', !$('#emojiMini').prop('hidden')); });
  $('#emojiMini').on('click', 'button', function (e) {
    e.stopPropagation();
    var el = $in[0], pos = el.selectionStart || el.value.length, t = $(this).text();
    el.value = el.value.slice(0, pos) + t + el.value.slice(pos);
    el.selectionStart = el.selectionEnd = pos + t.length;
    $in.trigger('focus'); autosize();
  });
  $(document).on('click', function (e) { if (!$(e.target).closest('#emojiMini, #emojiBtn').length) $('#emojiMini').prop('hidden', true); });

  $('#attachBtn').on('click', function () { $('#attachInput').val('').trigger('click'); });
  $('#attachInput').on('change', function () {
    var f = this.files[0]; if (!f) return;
    if (f.size > 25 * 1024 * 1024) return W.toast('Files up to 25 MB can be shared in chat', { error: true });
    S.attach = { name: f.name, size: (f.size / 1024 > 1024 ? (f.size / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(f.size / 1024)) + ' KB'), url: URL.createObjectURL(f), img: /^image\//.test(f.type) };
    $('#attachPreview').html(icon('clip', 'ic-sm') + '<b></b><button type="button" class="icon-btn" id="rmAttach" aria-label="Remove">' + icon('x', 'ic-sm') + '</button>').prop('hidden', false).find('b').text(f.name + ' · ' + S.attach.size);
    autosize(); $in.trigger('focus');
  });
  $('#composer').on('click', '#rmAttach', function () { S.attach = null; $('#attachPreview').prop('hidden', true); autosize(); });

  // To: selector
  $('#chatTo').append(S.people.slice(1, 9).map(function (p) { return '<option value="' + p.id + '">' + esc(p.name) + ' (privately)</option>'; }).join(''));
  function setChatTo(id) {
    if (!$('#chatTo option[value="' + id + '"]').length) $('#chatTo').append('<option value="' + id + '">' + esc(byId(id).name) + ' (privately)</option>');
    $('#chatTo').val(id); $in.trigger('focus');
  }

  $('#composer').on('submit', function (e) {
    e.preventDefault();
    var text = $.trim($in.val());
    if (!text && !S.attach) return;
    var to = $('#chatTo').val();
    var m = { from: ME_ID, text: text, to: to === 'all' ? null : to };
    if (S.attach) { m.file = S.attach; S.attach = null; $('#attachPreview').prop('hidden', true); }
    var url = firstUrl(text); if (url && !m.file) m.card = url;
    m = pushMsg(m);
    $in.val(''); autosize(); $('#mentionPop, #emojiMini').prop('hidden', true);
    setTimeout(function () { m.read = true; $('[data-mid="' + m.id + '"] .msg-meta use').attr('href', '#i-check2'); }, 1400);
    simReply(m);
  });

  // Reactions on messages
  $('#chatList').on('click', '[data-qr], .reacts [data-r]', function () {
    var id = $(this).closest('[data-mid]').data('mid'), e = $(this).data('qr') || $(this).data('r');
    var m = chat.filter(function (x) { return x.id === id; })[0]; if (!m) return;
    m.reacts = m.reacts || {};
    var r = m.reacts[e] = m.reacts[e] || { n: 0 };
    r.mine = !r.mine; r.n += r.mine ? 1 : -1;
    $('[data-mid="' + id + '"]').replaceWith(msgHtml(m));
  });

  $('#chatFilter').on('click', 'button', function () {
    $('#chatFilter button').removeClass('on'); $(this).addClass('on');
    S.chatFilter = $(this).data('cf'); renderChat();
  });
  $('#chatSearchBtn').on('click', function () {
    var $s = $('#chatSearch'); $s.prop('hidden', !$s.prop('hidden'));
    if (!$s.prop('hidden')) $s.find('input').trigger('focus'); else { S.chatQuery = ''; $s.find('input').val(''); renderChat(); }
  });
  $('#chatSearch input').on('input', debounce(function () { S.chatQuery = this.value.toLowerCase().trim(); renderChat(); }.bind($('#chatSearch input')[0]), 120));

  // Simulated replies
  var REPLIES = ['Sounds good 👍', 'Thanks! Checking it now.', 'Agreed — let’s go with that.', 'Can you drop the deck here after the call?', 'Great point 💡', 'I’ll add it to the notes.', '+1 from the design team 🎨', 'Got it, will follow up by EOD.'];
  function typing(p, cb, ms) {
    $('#typingLine').prop('hidden', false).find('b').text(p.name.split(' ')[0]);
    setTimeout(function () { $('#typingLine').prop('hidden', true); cb(); }, ms || 1600);
  }
  function simReply(m) {
    var mentioned = null;
    S.people.forEach(function (p) { if (!p.me && (m.text || '').indexOf('@' + p.name) >= 0) mentioned = p; });
    var target = m.to ? byId(m.to) : mentioned;
    if (!target && Math.random() > .55) return;
    var who = target || S.people[1 + Math.floor(Math.random() * 10)];
    setTimeout(function () {
      typing(who, function () {
        pushMsg({ from: who.id, to: m.to ? ME_ID : null, text: (mentioned && !m.to ? '@' + myName + ' ' : '') + REPLIES[Math.floor(Math.random() * REPLIES.length)] });
      });
    }, 900);
  }

  /* ---------------- Notes ---------------- */
  var NOTES_KEY = 'notes.' + S.mid;
  var defaultNotes = '<h3>' + esc(S.title) + ' — agenda</h3><ul><li>Launch event timeline</li><li>Venue &amp; registrations</li><li>Marketing plan</li></ul><p><b>Action items</b></p><ul class="todo"><li>Share banner designs</li><li class="done">Confirm venue booking</li></ul>';
  $('#notesEd').html(W.store.get(NOTES_KEY, defaultNotes));
  var saveT;
  $('#notesEd').on('input', function () {
    $('#notesSaved').addClass('busy').text('Saving…');
    clearTimeout(saveT);
    saveT = setTimeout(function () { W.store.set(NOTES_KEY, $('#notesEd').html()); $('#notesSaved').removeClass('busy').text('Saved'); }, 600);
  });
  $('#notesEd').on('click', '.todo li', function (e) { if (e.offsetX < 20) { $(this).toggleClass('done'); $('#notesEd').trigger('input'); } });
  $('.notes-bar').on('mousedown', 'button', function (e) { e.preventDefault(); }).on('click', 'button', function () {
    var c = $(this).data('n');
    $('#notesEd').trigger('focus');
    if (c === 'todo') {
      document.execCommand('insertHTML', false, '<ul class="todo"><li>New action item</li></ul>');
    } else document.execCommand(c, false, null);
    $('#notesEd').trigger('input');
  });
  $('#notesDl').on('click', function () { download('meeting-notes-' + S.mid + '.txt', $('#notesEd')[0].innerText); });
  $('#notesShare').on('click', function () {
    var txt = $('#notesEd')[0].innerText.trim().split('\n').filter(Boolean).slice(0, 8).join('\n');
    pushMsg({ from: ME_ID, text: '📝 Meeting notes\n' + txt });
    setTab('chat');
  });

  /* ---------------- Polls ---------------- */
  var polls = [
    { id: 1, q: 'Which date works best for the launch event?', opts: [['Tue, 9 Dec', 34], ['Thu, 11 Dec', 52], ['Mon, 15 Dec', 18]], mine: null, open: true, by: 'Jacquelin Roy' },
    { id: 2, q: 'Should we livestream the keynote?', opts: [['Yes', 71], ['No', 12], ['Not sure', 9]], mine: null, open: false, by: 'Robert Klein' }
  ];
  function renderPolls() {
    $('#polls').html(polls.map(function (p) {
      var total = p.opts.reduce(function (s, o) { return s + o[1]; }, 0) || 1;
      var voted = p.mine !== null || !p.open;
      return '<div class="poll" data-poll="' + p.id + '">' +
        '<div class="poll-h"><span class="st' + (p.open ? '' : ' closed') + '">' + (p.open ? 'Live' : 'Ended') + '</span><small>by ' + esc(p.by) + '</small></div>' +
        '<h4>' + esc(p.q) + '</h4>' +
        p.opts.map(function (o, i) {
          var pct = Math.round(o[1] / total * 100);
          return '<button class="opt-row' + (p.mine === i ? ' mine' : '') + '" data-opt="' + i + '"' + (p.open ? '' : ' disabled') + '><span class="fill" style="width:' + (voted ? pct : 0) + '%"></span><span>' + (p.mine === i ? '✓ ' : '') + esc(o[0]) + '</span><span class="pct">' + (voted ? pct + '%' : '') + '</span></button>';
        }).join('') +
        '<div class="poll-f"><span>' + total + ' vote' + (total === 1 ? '' : 's') + (p.anon ? ' · anonymous' : '') + '</span>' + (p.open && isHost ? '<button data-end="' + p.id + '">End poll</button>' : '') + '</div>' +
      '</div>';
    }).join(''));
  }
  renderPolls();
  $('#polls').on('click', '.opt-row', function () {
    var p = pollById($(this).closest('.poll').data('poll')), i = $(this).data('opt');
    if (!p.open) return;
    if (p.mine !== null) p.opts[p.mine][1]--;
    p.mine = p.mine === i ? null : i;
    if (p.mine !== null) p.opts[i][1]++;
    renderPolls();
    if (p.mine !== null) W.toast('Vote recorded', { icon: 'check' });
  });
  $('#polls').on('click', '[data-end]', function () {
    var p = pollById($(this).data('end')); p.open = false; renderPolls();
    sysMsg('Poll ended: ' + p.q);
  });
  function pollById(id) { return polls.filter(function (p) { return p.id === id; })[0]; }
  setInterval(function () { polls.forEach(function (p) { if (p.open && Math.random() > .4) { p.opts[Math.floor(Math.random() * p.opts.length)][1]++; } }); if (S.tab === 'polls') renderPolls(); }, 2500);

  $('#newPoll').on('click', function () {
    var optRow = function (v) { return '<div class="opt-edit"><input class="input" maxlength="60" placeholder="Option" value="' + esc(v || '') + '"><button type="button" class="icon-btn rm-opt" aria-label="Remove option">' + icon('x', 'ic-sm') + '</button></div>'; };
    W.modal({
      title: 'Create a poll',
      body: '<div class="field"><label>Question</label><input class="input" id="pq" maxlength="120" placeholder="What would you like to ask?"></div>' +
        '<label style="font-size:13px;font-weight:600;color:var(--ink-2);display:block;margin-bottom:6px">Options</label><div id="pOpts">' + optRow('') + optRow('') + '</div>' +
        '<button type="button" class="btn btn-soft btn-sm" id="addOpt">' + icon('plus', 'ic-sm') + ' Add option</button>' +
        '<div class="set-row" style="margin-top:12px"><div>Anonymous votes<small>Hide who voted for what</small></div><label class="switch"><input type="checkbox" id="pAnon"><span></span></label></div>',
      onOpen: function ($b) {
        $b.on('click', '#addOpt', function () { if ($b.find('.opt-edit').length < 6) $b.find('#pOpts').append(optRow('')); else W.toast('Up to 6 options', { error: true }); });
        $b.on('click', '.rm-opt', function () { if ($b.find('.opt-edit').length > 2) $(this).parent().remove(); });
      },
      buttons: [{ label: 'Cancel' }, { label: 'Launch poll', cls: 'btn-primary', onClick: function ($b) {
        var q = $.trim($b.find('#pq').val());
        var opts = $b.find('.opt-edit input').map(function () { return $.trim(this.value); }).get().filter(Boolean);
        if (!q) { $b.find('#pq').addClass('shake').css('border-color', 'var(--danger)'); return false; }
        if (opts.length < 2) { W.toast('Add at least two options', { error: true }); return false; }
        polls.unshift({ id: Date.now(), q: q, opts: opts.map(function (o) { return [o, 0]; }), mine: null, open: true, by: myName, anon: $b.find('#pAnon').is(':checked') });
        renderPolls(); setTab('polls'); sysMsg(myName + ' launched a poll: ' + q);
        W.toast('Poll is live for everyone', { icon: 'poll' });
      } }]
    });
  });

  /* =====================================================================
     Recording
     ===================================================================== */
  function fmtT(s) { var h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60; return (h ? h + ':' : '') + (m < 10 ? '0' : '') + m + ':' + (x < 10 ? '0' : '') + x; }
  setInterval(function () { if (S.rec.on && !S.rec.paused) { S.rec.secs++; $('#recTime').text(fmtT(S.rec.secs)); } }, 1000);
  $('#recPause').on('click', function () {
    S.rec.paused = !S.rec.paused;
    $('#dockRec, #recChip').toggleClass('paused', S.rec.paused);
    $(this).attr('data-tip', S.rec.paused ? 'Resume recording' : 'Pause recording').find('use').attr('href', S.rec.paused ? '#i-play' : '#i-pause');
    W.toast(S.rec.paused ? 'Recording paused' : 'Recording resumed', { icon: 'rec' });
  });
  $('#recStop').on('click', function () {
    W.modal({
      title: 'Stop recording?', body: '<p class="muted" style="margin:0">The recording (' + fmtT(S.rec.secs) + ') will be processed and shared with the host after the meeting.</p>',
      buttons: [{ label: 'Keep recording' }, { label: 'Stop recording', cls: 'btn-danger', onClick: function () {
        S.rec.on = false; $('#dockRec, #recChip').addClass('off');
        sysMsg('Recording stopped'); W.toast('Recording saved to your Wetroo library', { icon: 'check' });
      } }]
    });
  });

  /* =====================================================================
     More menu
     ===================================================================== */
  $('#popMore').on('click', '[data-more]', function () {
    var k = $(this).data('more'); closePops();
    if (k === 'board') toggleBoard();
    if (k === 'info') meetingInfo();
    if (k === 'layout') setLayout(S.layout === 'speaker' ? 'gallery' : 'speaker');
    if (k === 'captions') { S.captions = !S.captions; $('#captions').prop('hidden', true); $(this).find('span').text(S.captions ? 'Turn off captions' : 'Turn on captions'); W.toast(S.captions ? 'Live captions on' : 'Live captions off', { icon: 'type' }); }
    if (k === 'lock') { if (!isHost) return W.toast('Only the host can lock the meeting', { error: true }); setLock(!S.locked); }
    if (k === 'fullscreen') toggleFs();
    if (k === 'settings') settings();
    if (k === 'shortcuts') W.modal({
      title: 'Keyboard shortcuts',
      body: '<div class="kbd-list"><span>Mute / unmute</span><kbd>M</kbd><span>Camera on / off</span><kbd>V</kbd><span>Open chat</span><kbd>C</kbd><span>Participants</span><kbd>P</kbd><span>Raise / lower hand</span><kbd>H</kbd><span>Open / close whiteboard</span><kbd>W</kbd><span>Full screen</span><kbd>F</kbd><span>Close menus</span><kbd>Esc</kbd>' +
        '<span>Whiteboard: select / pen / eraser / text</span><span><kbd>V</kbd> <kbd>P</kbd> <kbd>E</kbd> <kbd>T</kbd></span><span>Whiteboard: undo / redo</span><span><kbd>Ctrl</kbd>+<kbd>Z</kbd> / <kbd>Y</kbd></span></div>'
    });
  });
  function meetingInfo() {
    W.modal({
      title: S.title, width: 470,
      body: '<div class="info-row">' + icon('calendar', 'ic-sm') + '<span><small>Meeting ID</small>' + fmtMid(S.mid) + '</span><button class="btn btn-soft btn-sm" data-cp="' + fmtMid(S.mid) + '">Copy</button></div>' +
        '<div class="info-row">' + icon('link', 'ic-sm') + '<span><small>Invite link</small>' + esc(link) + '</span><button class="btn btn-soft btn-sm" data-cp="' + esc(link) + '">Copy</button></div>' +
        '<div class="info-row">' + icon('crown', 'ic-sm') + '<span><small>Host</small>' + esc(isHost ? myName + ' (you)' : 'Jacquelin Roy') + '</span></div>' +
        '<div class="info-row">' + icon('shield', 'ic-sm') + '<span><small>Security</small>Encrypted · ' + (S.locked ? 'Locked' : 'Open to invitees') + '</span></div>',
      onOpen: function ($b) { $b.on('click', '[data-cp]', function () { W.copy($(this).data('cp')); }); }
    });
  }
  function settings() {
    var row = function (t, s, on, id) { return '<div class="set-row"><div>' + t + '<small>' + s + '</small></div><label class="switch"><input type="checkbox" id="' + id + '"' + (on ? ' checked' : '') + '><span></span></label></div>'; };
    W.modal({
      title: 'Settings', width: 480,
      body: '<div class="field"><label>Camera</label><select class="input" id="sCam"><option>Default camera</option></select></div>' +
        '<div class="field"><label>Microphone</label><select class="input" id="sMic"><option>Default microphone</option></select></div>' +
        row('Noise suppression', 'Filter keyboard and background noise', true, 'sNoise') +
        row('Mirror my video', 'Only affects how you see yourself', true, 'sMirror') +
        row('HD video', 'Uses more bandwidth', false, 'sHd') +
        row('Join / leave sounds', 'Play a chime when people come and go', true, 'sChime'),
      onOpen: function ($b) {
        if (navigator.mediaDevices && navigator.mediaDevices.enumerateDevices) navigator.mediaDevices.enumerateDevices().then(function (l) {
          l.forEach(function (d) { if (!d.label) return; if (d.kind === 'videoinput') $b.find('#sCam').append($('<option>').text(d.label)); if (d.kind === 'audioinput') $b.find('#sMic').append($('<option>').text(d.label)); });
        });
        $b.find('#sMirror').on('change', function () { $('<style id="mirrorCss">').text('.tile>video{transform:none!important}').appendTo('head'); if (this.checked) $('#mirrorCss').remove(); });
      },
      buttons: [{ label: 'Done', cls: 'btn-primary' }]
    });
  }
  function toggleFs() {
    if (!document.fullscreenElement) { if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(function () {}); }
    else if (document.exitFullscreen) document.exitFullscreen();
  }
  $('#fsBtn').on('click', toggleFs);
  $(document).on('fullscreenchange', function () { $('#fsBtn use').attr('href', document.fullscreenElement ? '#i-min' : '#i-max'); setTimeout(renderStage, 200); });

  /* =====================================================================
     Leave / end
     ===================================================================== */
  $('#btnEnd').on('click', function () {
    var btns = [{ label: 'Cancel' }, { label: 'Leave meeting', cls: isHost ? 'btn-ghost' : 'btn-danger', onClick: function () { leave(false); } }];
    if (isHost) btns.push({ label: 'End for all', cls: 'btn-danger', onClick: function () { leave(true); } });
    W.modal({ title: isHost ? 'Leave or end the meeting?' : 'Leave the meeting?', body: '<p class="muted" style="margin:0">' + (isHost ? 'Leave and the meeting keeps going with a co-host, or end it for all ' + S.people.length + ' participants.' : 'You can rejoin with the same meeting ID while it’s running.') + '</p>', buttons: btns });
  });
  function leave(all) {
    if (S.stream) S.stream.getTracks().forEach(function (t) { t.stop(); });
    stopShare(true);
    $('#endedTitle').text(all ? 'Meeting ended for everyone' : 'You left the meeting');
    $('#endedSub').text('Thanks for joining ' + S.title + ' · ' + fmtT(S.rec.secs) + (S.rec.on ? ' recorded' : ''));
    $('#ended').prop('hidden', false);
  }
  $('#stars').html([1, 2, 3, 4, 5].map(function (i) { return '<button data-s="' + i + '" aria-label="' + i + ' stars">★</button>'; }).join(''));
  $('#stars').on('click', 'button', function () {
    var n = $(this).data('s'); $('#stars button').each(function (i) { $(this).toggleClass('on', i < n); });
    W.toast('Thanks for the feedback!', { icon: 'star' });
  });
  $('#rejoin').on('click', function () { window.location.href = 'join-meeting.html?' + $.param({ mid: S.mid, name: myName, title: S.title, role: isHost ? 'host' : 'guest' }); });

  /* =====================================================================
     Keyboard shortcuts
     ===================================================================== */
  $(document).on('keydown', function (e) {
    if (e.key === 'Escape') { closePops(); $('#emojiMini, #mentionPop').prop('hidden', true); return; }
    if ($(e.target).is('input, textarea, select, [contenteditable="true"]') || e.ctrlKey || e.metaKey || e.altKey) return;
    if ($('.modal-back').length || !$('#ended').prop('hidden')) return;
    var k = e.key.toLowerCase();
    if (S.view === 'board' && 'vpet'.indexOf(k) >= 0) return; // (W still toggles the board) // whiteboard owns these
    if (k === 'm') setMic(!S.mic);
    else if (k === 'v') $('#btnCam').trigger('click');
    else if (k === 'c') setPanel(true, 'chat');
    else if (k === 'p') setPanel(true, 'people');
    else if (k === 'h') setHand(me, !me.hand);
    else if (k === 'f') toggleFs();
    else if (k === 'w') toggleBoard();
    else return;
    e.preventDefault();
  });

  /* =====================================================================
     Live-meeting simulation (replace with real events)
     ===================================================================== */
  setTimeout(function () { var p = byId('p4'); if (p) setHand(p, true); }, 7000);
  setTimeout(function () {
    var p = { id: 'p' + (S.people.length + 50), name: 'Nisha Verma', avatar: 'assets/img/avatars/a20.svg', status: 'Just joined', mic: false, cam: true };
    if (S.locked) return;
    S.people.push(p); renderPeople(); sysMsg(p.name + ' joined the meeting'); W.toast(p.name + ' joined', { icon: 'user-plus' });
  }, 12000);
  setTimeout(function () { var p = byId('p2'); typing(p, function () { pushMsg({ from: p.id, text: 'The venue confirmed the second week 🎉 I’ll add it to the board.' }); }, 1800); }, 9000);
  setInterval(function () {
    if (document.hidden || Math.random() > .45) return;
    var p = S.people[1 + Math.floor(Math.random() * Math.min(20, S.people.length - 1))];
    react(QUICK[Math.floor(Math.random() * QUICK.length)], p);
  }, 5000);

  /* =====================================================================
     Boot
     ===================================================================== */
  setMic(S.mic, true);
  setCam(S.cam, true);
  renderPeople();
  setPanel(window.innerWidth > 760, 'people');
  renderStage();
  if (S.cam || S.mic) startMedia();
  setTimeout(moveInk, 50);
  setTimeout(function () { W.toast('You joined “' + S.title + '” · recording is on', { icon: 'rec', ms: 3200 }); }, 400);
  window.WetrooMeeting = { state: S, showView: function (v) { showView(v); }, react: react, fly: fly, setTab: setTab, setPanel: setPanel };
});
