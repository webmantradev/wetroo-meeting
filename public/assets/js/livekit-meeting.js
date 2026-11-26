/**
 * Wetroo LiveKit Meeting Controller
 * Full WebRTC Audio/Video Conferencing, HD Screen Share, Local Recording,
 * DataChannel Whiteboard Bridge, and Real-Time Chat.
 * Based on LIVEKIT_WHITEBOARD_INTEGRATION_PLAN.md
 */
(function (window, document, $) {
  'use strict';

  var W = window.Wetroo || {};
  var LivekitClient = window.LivekitClient || {};
  var Room = LivekitClient.Room;
  var RoomEvent = LivekitClient.RoomEvent;
  var Track = LivekitClient.Track;
  var VideoPresets = LivekitClient.VideoPresets;

  var LivekitMeeting = {
    // Meeting parameters
    mid: '',
    roomName: '',
    userId: '',
    userName: '',
    title: 'Sales meeting',
    isHost: false,
    token: '',
    wsUrl: '',

    // LiveKit instances
    room: null,
    localParticipant: null,
    remoteParticipants: new Map(),

    // State
    isMicOn: true,
    isCameraOn: true,
    isScreenSharing: false,
    remoteScreenActive: false,
    remotePresenterName: '',
    isWhiteboardActive: false,
    layout: 'gallery', // 'gallery' | 'speaker'
    pinnedId: null,
    activeSpeakerId: null,
    isLocked: false,
    panelOpen: true,
    activeTab: 'people',

    // Recording
    mediaRecorder: null,
    recordedChunks: [],
    recTimer: null,
    recSeconds: 0,
    isRecording: false,

    // Heartbeat
    heartbeatInterval: null,

    /**
     * Initialize Meeting
     */
    init: function () {
      var P = W.params ? W.params() : {};
      this.mid = String(P.mid || '4829153307').replace(/\D/g, '').slice(0, 10);
      if (!this.mid) this.mid = '4829153307';
      this.roomName = 'room_' + this.mid;
      this.userName = (P.name || (W.store && W.store.get('name')) || 'You').slice(0, 40);
      this.title = (P.title || 'Sales meeting').slice(0, 60);
      this.isHost = P.role === 'host' || P.role === 'admin';
      this.userId = P.userId || ('user_' + Math.random().toString(36).substr(2, 7));

      this.isMicOn = P.mic !== '0';
      this.isCameraOn = P.cam !== '0';

      // Update UI headers
      this.updateHeaders();
      this.syncDock();

      // Connect to LiveKit Room
      this.connect();

      // Bind UI event listeners
      this.bindControls();

      // Start presence heartbeat
      this.startHeartbeat();
    },

    updateHeaders: function () {
      var fmtMid = this.mid.slice(0, 3) + ' ' + this.mid.slice(3, 6) + ' ' + this.mid.slice(6);
      document.title = this.title + ' — Wetroo';
      $('#mTitle, #sideTitle').text(this.title);
      $('#midText').text(fmtMid);
      $('#meName').text(this.userName);
      $('#meRole').text(this.isHost ? 'Host' : 'Guest');
      $('#midChip').on('click', function () {
        if (W.copy) W.copy(fmtMid, 'Meeting ID');
      });
    },

    /**
     * Connect to LiveKit SFU Server
     */
    connect: function () {
      var self = this;
      var tokenUrl = 'api/token.php?room=' + encodeURIComponent(this.mid) +
        '&username=' + encodeURIComponent(this.userName) +
        '&userId=' + encodeURIComponent(this.userId) +
        '&isHost=' + (this.isHost ? 'true' : 'false') +
        '&title=' + encodeURIComponent(this.title);

      if (W.toast) W.toast('Connecting to meeting room…', { icon: 'wifi' });

      $.ajax({
        url: tokenUrl,
        method: 'GET',
        dataType: 'json',
        success: function (res) {
          if (!res || !res.token) {
            alert('Failed to obtain meeting access token: ' + (res.error || 'Unknown error'));
            return;
          }
          self.token = res.token;
          self.wsUrl = res.url;
          self.userId = res.userId || self.userId;
          self.isLocked = !!(res.meeting && res.meeting.is_locked);
          $('#lockChip').prop('hidden', !self.isLocked);

          self.joinLivekitRoom();
        },
        error: function (xhr) {
          var err = 'Connection error';
          try {
            var j = JSON.parse(xhr.responseText);
            if (j.error) err = j.error;
          } catch (e) {}
          alert('Cannot join meeting: ' + err);
          window.location.href = 'join-meeting.php?mid=' + self.mid;
        }
      });
    },

    joinLivekitRoom: function () {
      var self = this;
      if (!Room) {
        console.error('LiveKit Client library not loaded');
        alert('LiveKit client library failed to load. Please check your connection.');
        return;
      }

      var room = new Room({
        adaptiveStream: true,
        dynacast: true,
        videoCaptureDefaults: {
          resolution: VideoPresets && VideoPresets.h720 ? VideoPresets.h720.resolution : { width: 1280, height: 720 }
        },
        publishDefaults: {
          screenShareEncoding: VideoPresets && VideoPresets.h1080 ? VideoPresets.h1080.encoding : undefined
        }
      });

      this.room = room;

      // 1. Remote Media Tracks (Microphone, Camera, Screen Share)
      room.on(RoomEvent.TrackSubscribed, function (track, publication, participant) {
        if (track.source === Track.Source.Microphone) {
          var audioEl = track.attach();
          audioEl.id = 'audio_' + participant.identity;
          audioEl.style.display = 'none';
          document.body.appendChild(audioEl);
        } else if (track.source === Track.Source.ScreenShare) {
          self.remoteScreenActive = true;
          self.remotePresenterName = participant.name || 'Presenter';
          self.showView('share');
          $('#shareBannerText').text(self.remotePresenterName + ' is sharing screen');
          $('#shareScreen').addClass('real');
          setTimeout(function () {
            var $vid = $('#shareVideo');
            if ($vid.length) {
              track.attach($vid[0]);
            }
          }, 100);
        }
        self.syncParticipants();
      });

      room.on(RoomEvent.TrackUnsubscribed, function (track, publication, participant) {
        track.detach();
        if (track.source === Track.Source.ScreenShare) {
          self.remoteScreenActive = false;
          $('#shareScreen').removeClass('real');
          if (self.isWhiteboardActive) {
            self.showView('board');
          } else {
            self.showView('gallery');
          }
        }
        if (track.source === Track.Source.Microphone) {
          $('#audio_' + participant.identity).remove();
        }
        self.syncParticipants();
      });

      // 2. Whiteboard, Chat & Reaction DataChannel Receiver
      room.on(RoomEvent.DataReceived, function (payload, participant, kind, topic) {
        var text = new TextDecoder().decode(payload);
        try {
          var data = JSON.parse(text);
          if (topic === 'whiteboard') {
            if (window.LivekitWhiteboard && window.LivekitWhiteboard.handleDataReceived) {
              window.LivekitWhiteboard.handleDataReceived(data);
            }
          } else if (topic === 'whiteboard_toggle') {
            self.handleWhiteboardToggle(data);
          } else if (topic === 'chat') {
            self.handleIncomingChat(data, participant);
          } else if (topic === 'reaction') {
            self.showFloatingReaction(data.emoji, participant ? participant.name : 'Someone');
          } else if (topic === 'hand') {
            self.syncParticipants();
          } else if (topic === 'participant_state') {
            var targetP = (self.currentParticipants || []).find(function (item) {
              return String(item.id) === String(data.userId) || String(item.userId) === String(data.userId);
            });
            if (targetP) {
              if (data.mic !== undefined) targetP.mic = !!data.mic;
              if (data.cam !== undefined) targetP.cam = !!data.cam;
              self.renderPeopleList();
              self.renderStage();
            }
          } else if (topic === 'mute_command') {
            if (String(data.targetId) === String(self.userId) || data.targetId === 'all') {
              self.setMic(false);
              if (W.toast) W.toast('The host muted your microphone', { icon: 'mic-off' });
            }
          } else if (topic === 'unmute_request') {
            if (String(data.targetId) === String(self.userId)) {
              if (confirm((data.from || 'A participant') + ' requested you to unmute your microphone. Unmute now?')) {
                self.setMic(true);
              }
            }
          } else if (topic === 'cam_request') {
            if (String(data.targetId) === String(self.userId)) {
              if (confirm((data.from || 'A participant') + ' requested you to turn on your camera. Turn on now?')) {
                self.setCam(true);
              }
            }
          } else if (topic === 'stop_cam_command') {
            if (String(data.targetId) === String(self.userId)) {
              self.setCam(false);
              if (W.toast) W.toast('The host asked you to turn off your camera', { icon: 'video-off' });
            }
          } else if (topic === 'kick_command') {
            if (String(data.targetId) === String(self.userId)) {
              alert('You have been removed from the meeting by the host.');
              if (self.room) self.room.disconnect();
              window.location.href = './';
            }
          }
        } catch (e) {
          console.warn('DataChannel message parse error:', e);
        }
      });

      // 3. Room & Participant State Events
      room.on(RoomEvent.ParticipantConnected, function (p) {
        if (W.toast) W.toast((p.name || 'A participant') + ' joined the meeting', { icon: 'users' });
        self.syncParticipants();
      });

      room.on(RoomEvent.ParticipantDisconnected, function (p) {
        if (W.toast) W.toast((p.name || 'A participant') + ' left the meeting', { icon: 'user-x' });
        $('#audio_' + p.identity).remove();
        self.syncParticipants();
      });

      room.on(RoomEvent.ActiveSpeakersChanged, function (speakers) {
        var activeId = speakers.length ? speakers[0].identity : null;
        self.activeSpeakerId = activeId;
        $('.tile').removeClass('speaking');
        if (activeId) {
          $('.tile[data-id="' + activeId + '"]').addClass('speaking');
          if (self.layout === 'speaker' && !self.pinnedId) {
            self.renderSpeakerStage();
          }
        }
      });

      room.on(RoomEvent.TrackPublished, function () { self.syncParticipants(); });
      room.on(RoomEvent.TrackUnpublished, function () { self.syncParticipants(); });
      room.on(RoomEvent.TrackMuted, function () { self.syncParticipants(); });
      room.on(RoomEvent.TrackUnmuted, function () { self.syncParticipants(); });
      room.on(RoomEvent.LocalTrackPublished, function () { self.syncParticipants(); });
      room.on(RoomEvent.LocalTrackUnpublished, function () { self.syncParticipants(); });
      room.on(RoomEvent.ParticipantMetadataChanged, function () { self.syncParticipants(); });
      room.on(RoomEvent.Disconnected, function () {
        if (W.toast) W.toast('Disconnected from meeting', { icon: 'wifi', error: true });
      });

      // Connect to LiveKit Room
      room.connect(this.wsUrl, this.token).then(function () {
        self.localParticipant = room.localParticipant;
        if (W.toast) W.toast('Connected to meeting room', { icon: 'check' });

        // Initialize Whiteboard Bridge with DataChannel
        if (window.LivekitWhiteboard) {
          window.LivekitWhiteboard.init({
            meetingId: self.mid,
            userId: self.userId,
            username: self.userName,
            isHost: self.isHost,
            collaborative: false,
            onBroadcast: function (action) {
              self.broadcastData('whiteboard', action);
            }
          });
        }

        // Publish local camera and mic tracks if enabled
        if (self.isMicOn) {
          room.localParticipant.setMicrophoneEnabled(true).catch(function (e) {
            console.warn('Microphone publish error:', e);
            self.setMic(false);
          });
        } else {
          self.setMic(false);
        }

        if (self.isCameraOn) {
          room.localParticipant.setCameraEnabled(true).then(function () {
            self.attachLocalVideo();
          }).catch(function (e) {
            console.warn('Camera publish error:', e);
            self.setCam(false);
          });
        } else {
          self.setCam(false);
        }

        self.syncParticipants();
      }).catch(function (err) {
        console.error('Failed to connect to LiveKit room:', err);
        alert('Could not connect to WebRTC room: ' + err.message);
      });
    },

    attachLocalVideo: function () {
      var self = this;
      setTimeout(function () {
        var pub = self.localParticipant ? self.localParticipant.getTrackPublication(Track.Source.Camera) : null;
        if (pub && pub.track) {
          $('.tile[data-id="me"] video, .tile[data-id="' + self.userId + '"] video').each(function () {
            pub.track.attach(this);
          });
        }
      }, 100);
    },

    /**
     * Broadcast Action / Message over LiveKit DataChannel
     */
    broadcastData: function (topic, payloadObj) {
      if (!this.room || this.room.state !== 'connected') return;
      try {
        var payload = new TextEncoder().encode(JSON.stringify(payloadObj));
        this.room.localParticipant.publishData(payload, {
          reliable: true,
          topic: topic
        });
      } catch (e) {
        console.warn('Error broadcasting data on topic ' + topic + ':', e);
      }
    },

    /**
     * Synchronize & Render All Participants on Stage & Panel
     */
    syncParticipants: function () {
      var list = [];

      // 1. Me (Local Participant)
      var myMic = this.isMicOn;
      var myCam = this.isCameraOn;

      list.push({
        id: 'me',
        userId: this.userId,
        name: this.userName + ' (You)',
        rawName: this.userName,
        isLocal: true,
        isHost: this.isHost,
        mic: myMic,
        cam: myCam,
        avatar: 'assets/img/avatars/a1.svg',
        hand: false
      });

      // 2. Remote Participants from LiveKit Room
      if (this.room && this.room.remoteParticipants) {
        this.room.remoteParticipants.forEach(function (p) {
          var camPub = p.getTrackPublication(Track.Source.Camera);
          var micPub = p.getTrackPublication(Track.Source.Microphone);
          var hasMic = typeof p.isMicrophoneEnabled === 'boolean' ? p.isMicrophoneEnabled : (micPub ? !micPub.isMuted : false);
          var hasCam = typeof p.isCameraEnabled === 'boolean' ? p.isCameraEnabled : (camPub ? !camPub.isMuted : false);

          var meta = {};
          try { meta = JSON.parse(p.metadata || '{}'); } catch (e) {}

          list.push({
            id: p.identity,
            userId: p.identity,
            name: p.name || 'Participant',
            rawName: p.name || 'Participant',
            isLocal: false,
            isHost: !!meta.isHost,
            mic: !!hasMic,
            cam: !!hasCam,
            trackPub: camPub,
            avatar: 'assets/img/avatars/a' + ((Math.abs(p.identity.split('').reduce(function (a, b) { return a + b.charCodeAt(0); }, 0)) % 30) + 2) + '.svg',
            hand: false
          });
        });
      }

      this.currentParticipants = list;
      $('#peopleCount, #tabCount').text(list.length);

      // Render Stage Grid
      this.renderStage();

      // Render Participants Side Pane
      this.renderPeopleList();
    },

    renderStage: function () {
      if (this.isWhiteboardActive) {
        return; // Whiteboard fills stage
      }
      if (this.isScreenSharing || this.remoteScreenActive) {
        return this.renderFilmstrip();
      }

      var list = this.currentParticipants || [];
      var html = '';

      if (this.layout === 'speaker') {
        this.renderSpeakerStage();
        return;
      }

      // Responsive Grid Calculation
      var w = $('#viewGallery').width() - 36;
      var cols = list.length === 1 ? 1 : list.length === 2 ? 2 : (w > 980 ? 4 : w > 640 ? 3 : 2);
      $('#grid').css({ '--cols': cols });

      var self = this;
      list.forEach(function (p) {
        html += self.buildTileHtml(p);
      });

      $('#grid').html(html);
      $('#pager').css('visibility', 'hidden');

      // Attach video elements for camera tracks
      this.attachAllVideos();
    },

    renderSpeakerStage: function () {
      var list = this.currentParticipants || [];
      if (!list.length) return;

      var mainUser = list[0];
      if (this.pinnedId) {
        mainUser = list.find(function (p) { return p.id === this.pinnedId || p.userId === this.pinnedId; }) || mainUser;
      } else if (this.activeSpeakerId) {
        mainUser = list.find(function (p) { return p.id === this.activeSpeakerId || p.userId === this.activeSpeakerId; }) || mainUser;
      }

      $('#speakerMain').html(this.buildTileHtml(mainUser));

      var others = list.filter(function (p) { return p !== mainUser; });
      var stripHtml = '';
      var self = this;
      others.forEach(function (p) {
        stripHtml += self.buildTileHtml(p);
      });
      $('#grid').html(stripHtml).css({ '--cols': '' });
      this.attachAllVideos();
    },

    renderFilmstrip: function () {
      var list = this.currentParticipants || [];
      var html = '';
      var self = this;
      list.forEach(function (p) {
        html += self.buildTileHtml(p);
      });
      $('#filmstrip').html(html);
      this.attachAllVideos();
    },

    buildTileHtml: function (p) {
      var isSpeaking = this.activeSpeakerId === p.id || this.activeSpeakerId === p.userId;
      var isPinned = this.pinnedId === p.id || this.pinnedId === p.userId;
      var mediaHtml = '';

      if (p.cam) {
        mediaHtml = '<video autoplay ' + (p.isLocal ? 'muted ' : '') + 'playsinline></video>';
      } else {
        mediaHtml = '<img src="' + p.avatar + '" alt="" draggable="false">';
      }

      return '<div class="tile ' + (p.isLocal ? 'me ' : '') + (isSpeaking ? 'speaking ' : '') + '" data-id="' + p.id + '">' +
        mediaHtml +
        (isPinned ? '<span class="pin-flag"><svg class="ic ic-xs"><use href="#i-pin"></use></svg></span>' : '<span class="eq"><i></i><i></i><i></i></span>') +
        '<span class="nm">' +
          '<svg class="ic ' + (p.mic ? 'live' : '') + '"><use href="#i-' + (p.mic ? 'mic' : 'mic-off') + '"></use></svg>' +
          $('<div>').text(p.name).html() +
        '</span>' +
        '<div class="t-act"><button data-pin="' + p.id + '" title="' + (isPinned ? 'Unpin' : 'Pin') + '"><svg class="ic ic-xs"><use href="#i-pin"></use></svg></button></div>' +
      '</div>';
    },

    attachAllVideos: function () {
      var self = this;
      // 1. Local Video
      this.attachLocalVideo();

      // 2. Remote Videos
      if (this.room && this.room.remoteParticipants) {
        this.room.remoteParticipants.forEach(function (p) {
          var pub = p.getTrackPublication(Track.Source.Camera);
          if (pub && pub.track && pub.isSubscribed && !pub.isMuted) {
            $('.tile[data-id="' + p.identity + '"] video').each(function () {
              pub.track.attach(this);
            });
          }
        });
      }
    },

    renderPeopleList: function () {
      var list = this.currentParticipants || [];
      var html = '';
      var self = this;

      list.forEach(function (p) {
        var micClass = p.mic ? 'mic-on' : 'mic-off';
        var micIcon = p.mic ? 'mic' : 'mic-off';
        var micTitle = p.isLocal
          ? (p.mic ? 'Mute my microphone' : 'Unmute my microphone')
          : (p.mic
              ? (self.isHost ? 'Mute ' + p.name : p.name + ' is speaking (click to mute for you)')
              : 'Ask ' + p.name + ' to unmute');

        var camClass = p.cam ? 'cam-on' : 'cam-off';
        var camIcon = p.cam ? 'video' : 'video-off';
        var camTitle = p.isLocal
          ? (p.cam ? 'Turn off my camera' : 'Turn on my camera')
          : (p.cam
              ? (self.isHost ? 'Ask ' + p.name + ' to turn off camera' : p.name + "'s camera is on")
              : 'Ask ' + p.name + ' to turn on camera');

        var roleTag = p.isHost
          ? '<span class="tag" style="background:#EEF2FF; color:#2F6BFF; font-size:10px; font-weight:700; padding:2px 6px; border-radius:4px; margin-left:6px;">Host</span>'
          : '<span class="tag" style="background:#F1F5F9; color:#64748B; font-size:10px; font-weight:600; padding:2px 6px; border-radius:4px; margin-left:6px;">Guest</span>';

        html += '<li class="pp" data-id="' + p.id + '">' +
          '<span class="avatar"><img src="' + p.avatar + '" alt=""></span>' +
          '<div class="pp-info">' +
            '<b>' + $('<div>').text(p.name).html() + ' ' + roleTag + '</b>' +
            '<small>' + (p.isLocal ? (p.isHost ? 'Host · You' : 'Guest · You') : (p.isHost ? 'Meeting Host' : 'Participant')) + '</small>' +
          '</div>' +
          '<div class="pp-act" style="display:flex; align-items:center; gap:4px;">' +
            '<button type="button" class="pp-btn pp-cam ' + camClass + '" title="' + camTitle + '" data-id="' + p.id + '">' +
              '<svg class="ic ic-sm"><use href="#i-' + camIcon + '"></use></svg>' +
            '</button>' +
            '<button type="button" class="pp-btn pp-mic ' + micClass + '" title="' + micTitle + '" data-id="' + p.id + '">' +
              '<svg class="ic ic-sm"><use href="#i-' + micIcon + '"></use></svg>' +
            '</button>' +
            (self.isHost && !p.isLocal ? '<button type="button" class="pp-btn pp-kick" data-kick="' + p.id + '" title="Remove from meeting" style="color:#EF3B4F;"><svg class="ic ic-sm"><use href="#i-user-x"></use></svg></button>' : '') +
          '</div>' +
        '</li>';
      });

      $('#ppList').html(html || '<li class="pp-empty">No participants yet.</li>');
    },

    /**
     * Hardware Controls (Mic, Camera, Screen Share)
     */
    setMic: function (on) {
      this.isMicOn = on;
      if (this.room && this.room.localParticipant) {
        this.room.localParticipant.setMicrophoneEnabled(on).catch(function (e) {
          console.warn('Set microphone error:', e);
        });
      }
      $('#btnMic').toggleClass('off', !on)
        .attr('data-tip', on ? 'Mute (M)' : 'Unmute (M)')
        .find('use').attr('href', on ? '#i-mic' : '#i-mic-off');
      this.broadcastData('participant_state', { userId: this.userId, mic: on, cam: this.isCameraOn });
      this.syncParticipants();
      if (W.toast) W.toast(on ? 'Microphone on' : 'Microphone muted', { icon: on ? 'mic' : 'mic-off' });
      this.sendHeartbeat();
    },

    setCam: function (on) {
      var self = this;
      this.isCameraOn = on;
      if (this.room && this.room.localParticipant) {
        this.room.localParticipant.setCameraEnabled(on).then(function () {
          if (on) self.attachLocalVideo();
        }).catch(function (e) {
          console.warn('Set camera error:', e);
        });
      }
      $('#btnCam').toggleClass('off', !on)
        .attr('data-tip', on ? 'Turn camera off (V)' : 'Turn camera on (V)')
        .find('use').attr('href', on ? '#i-video' : '#i-video-off');
      this.broadcastData('participant_state', { userId: this.userId, mic: this.isMicOn, cam: on });
      this.syncParticipants();
      if (W.toast) W.toast(on ? 'Camera on' : 'Camera off', { icon: on ? 'video' : 'video-off' });
      this.sendHeartbeat();
    },

    toggleScreenShare: function () {
      var self = this;
      if (this.isScreenSharing) {
        // Stop sharing
        if (this.room && this.room.localParticipant) {
          this.room.localParticipant.setScreenShareEnabled(false);
        }
        this.isScreenSharing = false;
        $('#shareScreen').removeClass('real');
        this.showView(this.isWhiteboardActive ? 'board' : 'gallery');
        if (W.toast) W.toast('Screen sharing stopped', { icon: 'monitor' });
      } else {
        // Start sharing
        if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
          alert('Screen sharing is not supported by your browser');
          return;
        }

        if (this.room && this.room.localParticipant) {
          this.room.localParticipant.setScreenShareEnabled(true, {
            audio: true,
            contentHint: 'motion'
          }).then(function (publication) {
            self.isScreenSharing = true;
            self.showView('share');
            $('#shareBannerText').text('You are sharing your screen');
            $('#shareScreen').addClass('real');

            if (publication && publication.track) {
              publication.track.attach($('#shareVideo')[0]);
              publication.track.mediaStreamTrack.onended = function () {
                self.toggleScreenShare();
              };
            }
            if (W.toast) W.toast('Screen sharing started', { icon: 'monitor' });
          }).catch(function (err) {
            console.warn('Screen share cancelled/failed:', err);
          });
        }
      }
    },

    /**
     * Whiteboard Toggle Stage & DataChannel Synchronization
     */
    toggleWhiteboard: function (forceState) {
      var nextState = typeof forceState === 'boolean' ? forceState : !this.isWhiteboardActive;
      this.isWhiteboardActive = nextState;

      if (nextState) {
        this.showView('board');
        if (window.LivekitWhiteboard) {
          window.LivekitWhiteboard.redrawMain();
        }
      } else {
        this.showView(this.isScreenSharing || this.remoteScreenActive ? 'share' : 'gallery');
      }

      // If Host toggles whiteboard, broadcast to all participants to auto-open/close
      if (this.isHost) {
        this.broadcastData('whiteboard_toggle', {
          active: nextState,
          collaborative: window.LivekitWhiteboard ? window.LivekitWhiteboard.collaborative : false
        });

        // Also update database meeting record
        $.ajax({
          url: 'api/meeting.php',
          method: 'POST',
          contentType: 'application/json',
          data: JSON.stringify({
            action: 'toggle_whiteboard',
            mid: this.mid,
            active: nextState ? 1 : 0,
            collaborative: (window.LivekitWhiteboard && window.LivekitWhiteboard.collaborative) ? 1 : 0
          })
        });
      }
    },

    handleWhiteboardToggle: function (data) {
      if (!data || typeof data.active !== 'boolean') return;
      this.isWhiteboardActive = data.active;
      if (data.active) {
        this.showView('board');
        if (typeof data.collaborative === 'boolean' && window.LivekitWhiteboard) {
          window.LivekitWhiteboard.setCollaborative(data.collaborative, false);
        }
        if (W.toast) W.toast('Host opened the whiteboard', { icon: 'pen' });
      } else {
        this.showView(this.isScreenSharing || this.remoteScreenActive ? 'share' : 'gallery');
        if (W.toast) W.toast('Host closed the whiteboard', { icon: 'pen' });
      }
    },

    showView: function (v) {
      $('.view').removeClass('active');
      $({ gallery: '#viewGallery', share: '#viewShare', board: '#viewBoard' }[v]).addClass('active');

      $('#btnShare').toggleClass('active', v === 'share');
      $('#btnBoard, #tbBoard').toggleClass('active', v === 'board');
      $('#btnBoard').attr('data-tip', v === 'board' ? 'Close whiteboard (W)' : 'Whiteboard (W)');
      $('#tbBoard span').text(v === 'board' ? 'Close board' : 'Whiteboard');
      $('[data-more="board"] span').text(v === 'board' ? 'Close whiteboard' : 'Open whiteboard');

      if (v === 'gallery') this.renderStage();
      if (v === 'share') this.renderFilmstrip();
    },

    /**
     * Local Audio + Screen Recording
     */
    toggleRecording: function () {
      if (this.isRecording) {
        this.stopRecording();
      } else {
        this.startRecording();
      }
    },

    startRecording: function () {
      var self = this;
      if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
        alert('Screen recording is not supported in this browser.');
        return;
      }

      navigator.mediaDevices.getDisplayMedia({ video: true, audio: true }).then(function (stream) {
        self.recordedChunks = [];
        try {
          // Mix local mic audio track + display audio
          var AudioContext = window.AudioContext || window.webkitAudioContext;
          var actx = new AudioContext();
          var dest = actx.createMediaStreamDestination();

          if (stream.getAudioTracks().length > 0) {
            actx.createMediaStreamSource(stream).connect(dest);
          }

          // Combined stream
          var combinedStream = new MediaStream([
            stream.getVideoTracks()[0]
          ]);
          dest.stream.getAudioTracks().forEach(function (t) { combinedStream.addTrack(t); });

          var recorder = new MediaRecorder(combinedStream, { mimeType: 'video/webm;codecs=vp9,opus' });
          recorder.ondataavailable = function (e) {
            if (e.data && e.data.size > 0) {
              self.recordedChunks.push(e.data);
            }
          };
          recorder.onstop = function () {
            self.downloadRecording();
            stream.getTracks().forEach(function (t) { t.stop(); });
          };

          recorder.start(1000);
          self.mediaRecorder = recorder;
          self.isRecording = true;

          // Recording timer UI
          $('#recChip, #dockRec').css('display', 'flex');
          self.recSeconds = 0;
          self.recTimer = setInterval(function () {
            self.recSeconds++;
            var m = Math.floor(self.recSeconds / 60);
            var s = self.recSeconds % 60;
            $('#recTime').text((m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s);
          }, 1000);

          if (W.toast) W.toast('Meeting recording started', { icon: 'rec' });
        } catch (e) {
          console.error('Recording error:', e);
          alert('Recording failed: ' + e.message);
        }
      }).catch(function (err) {
        console.warn('User cancelled screen recording');
      });
    },

    stopRecording: function () {
      if (this.mediaRecorder && this.isRecording) {
        this.mediaRecorder.stop();
        this.isRecording = false;
        clearInterval(this.recTimer);
        $('#recChip, #dockRec').hide();
        if (W.toast) W.toast('Recording stopped and preparing download', { icon: 'download' });
      }
    },

    downloadRecording: function () {
      var blob = new Blob(this.recordedChunks, { type: 'video/webm' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'meeting-recording-' + this.mid + '-' + Date.now() + '.webm';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    },

    /**
     * Real-Time Chat & File Attachments
     */
    sendChat: function (text, attachment) {
      text = String(text || '').trim();
      if (!text && !attachment) return;

      var toUser = $('#chatTo').val();
      var msg = {
        message_id: 'm_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6),
        from_user_id: this.userId,
        from_name: this.userName,
        to_user_id: toUser === 'all' ? null : toUser,
        message: text,
        file_url: attachment ? attachment.url : null,
        file_name: attachment ? attachment.name : null,
        file_size: attachment ? attachment.size : null,
        created_at: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      };

      // 1. Broadcast over LiveKit DataChannel
      this.broadcastData('chat', msg);

      // 2. Render locally
      this.appendChatMessage(msg, true);

      // 3. Persist to MySQL Database
      $.ajax({
        url: 'api/chat.php',
        method: 'POST',
        contentType: 'application/json',
        data: JSON.stringify({
          mid: this.mid,
          message_id: msg.message_id,
          from_user_id: msg.from_user_id,
          from_name: msg.from_name,
          to_user_id: msg.to_user_id,
          message: msg.message,
          file_url: msg.file_url,
          file_name: msg.file_name,
          file_size: msg.file_size
        })
      });
    },

    handleIncomingChat: function (msg, participant) {
      if (!msg) return;
      this.appendChatMessage(msg, false);

      // Increment unread if panel not open
      var isChatOpen = $('#side').is(':visible') && $('[data-tab="chat"]').hasClass('active');
      if (!isChatOpen) {
        var count = parseInt($('#chatBadge').text() || '0', 10) + 1;
        $('#chatBadge').text(count).prop('hidden', false);
      }
    },

    appendChatMessage: function (msg, isMe) {
      var time = msg.created_at || new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      var html = '<div class="msg ' + (isMe ? 'out' : '') + '">' +
        (isMe ? '' : '<span class="avatar"><img src="assets/img/avatars/a2.svg" alt=""></span>') +
        '<div class="msg-body">' +
          '<div class="msg-name">' + (isMe ? 'You' : $('<div>').text(msg.from_name || 'Participant').html()) + (msg.to_user_id ? ' <span>(Privately)</span>' : '') + '</div>' +
          (msg.message ? '<div class="bubble">' + $('<div>').text(msg.message).html() + '</div>' : '') +
          (msg.file_url ? '<div class="file-chip"><a href="' + msg.file_url + '" target="_blank"><svg class="ic ic-sm"><use href="#i-file"></use></svg> ' + $('<div>').text(msg.file_name || 'Attachment').html() + '</a></div>' : '') +
          '<div class="msg-meta">' + time + '</div>' +
        '</div>' +
      '</div>';

      $('#chatList .pp-empty').remove();
      $('#chatList').append(html);
      var chatEl = $('#chatList')[0];
      if (chatEl) chatEl.scrollTop = chatEl.scrollHeight;
    },

    loadChatHistory: function () {
      var self = this;
      $.ajax({
        url: 'api/chat.php?mid=' + encodeURIComponent(this.mid) + '&user_id=' + encodeURIComponent(this.userId),
        method: 'GET',
        dataType: 'json',
        success: function (res) {
          if (res && res.messages && res.messages.length) {
            $('#chatList').empty();
            res.messages.forEach(function (m) {
              self.appendChatMessage(m, m.from_user_id === self.userId);
            });
          }
        }
      });
    },

    /**
     * Floating Emojis / Reactions
     */
    sendReaction: function (emoji) {
      this.broadcastData('reaction', { emoji: emoji });
      this.showFloatingReaction(emoji, 'You');
    },

    showFloatingReaction: function (emoji, senderName) {
      var $layer = $('#reactLayer');
      if (!$layer.length) return;

      var x = 20 + Math.random() * 60;
      var $el = $('<div class="floating-emoji" style="left:' + x + '%; position:absolute; bottom:20px; font-size:36px; z-index:999; animation: floatUp 2.4s ease-out forwards; pointer-events:none;">' + emoji + '</div>');
      $layer.append($el);
      setTimeout(function () { $el.remove(); }, 2500);
    },

    /**
     * Presence Heartbeat
     */
    startHeartbeat: function () {
      var self = this;
      this.sendHeartbeat();
      this.heartbeatInterval = setInterval(function () {
        self.sendHeartbeat();
      }, 15000);
    },

    sendHeartbeat: function () {
      var self = this;
      $.ajax({
        url: 'api/participants.php',
        method: 'POST',
        contentType: 'application/json',
        data: JSON.stringify({
          action: 'heartbeat',
          mid: this.mid,
          user_id: this.userId,
          name: this.userName,
          role: this.isHost ? 'host' : 'guest',
          is_muted: this.isMicOn ? 0 : 1,
          is_camera_off: this.isCameraOn ? 0 : 1,
          hand_raised: 0
        }),
        success: function (res) {
          if (res && res.is_locked !== undefined) {
            self.isLocked = !!res.is_locked;
            $('#lockChip').prop('hidden', !self.isLocked);
          }
        }
      });
    },

    setPanel: function (open, tab) {
      this.panelOpen = !!open;
      if (tab) this.setTab(tab);
      var $side = $('#side');
      $side.toggleClass('closed', !this.panelOpen);
      $('#panelBtn').toggleClass('on', this.panelOpen);
      this.syncDock();
    },

    setTab: function (tab) {
      this.activeTab = tab;
      $('.tabs button').removeClass('active').filter('[data-tab="' + tab + '"]').addClass('active');
      $('.pane').removeClass('active').filter('[data-pane="' + tab + '"]').addClass('active');

      if (tab === 'chat') {
        $('#chatBadge').text('').prop('hidden', true);
        this.loadChatHistory();
        setTimeout(function () { $('#msgInput').trigger('focus'); }, 50);
      }
      this.syncDock();
    },

    syncDock: function () {
      $('#btnPeople').toggleClass('active', this.panelOpen && this.activeTab === 'people');
      $('#btnChat').toggleClass('active', this.panelOpen && this.activeTab === 'chat');
      if (this.panelOpen && this.activeTab === 'chat') {
        $('#chatBadge').text('').prop('hidden', true);
      }
    },

    /**
     * Event Listeners Binding
     */
    bindControls: function () {
      var self = this;

      // Mic & Cam dock buttons
      $('#btnMic').on('click', function () { self.setMic(!self.isMicOn); });
      $('#btnCam').on('click', function () { self.setCam(!self.isCameraOn); });

      // Screen share dock button
      $('#btnShare, [data-share="screen"]').on('click', function () {
        $('.pop').prop('hidden', true);
        self.toggleScreenShare();
      });

      // Whiteboard buttons
      $('#btnBoard, #tbBoard, [data-share="board"], [data-more="board"]').on('click', function () {
        $('.pop').prop('hidden', true);
        self.toggleWhiteboard();
      });
      $('#wbClose').on('click', function () {
        self.toggleWhiteboard(false);
      });

      // Layout buttons (Gallery vs Speaker)
      $('.layout-switch button').on('click', function () {
        $('.layout-switch button').removeClass('active');
        $(this).addClass('active');
        self.layout = $(this).data('layout');
        self.renderStage();
      });

      // Pinning
      $('#stage').on('click', '[data-pin]', function (e) {
        e.stopPropagation();
        var id = $(this).data('pin');
        self.pinnedId = self.pinnedId === id ? null : id;
        self.renderStage();
      });

      // Reactions popover
      $('#btnReact').on('click', function (e) {
        e.stopPropagation();
        var $pop = $('#popReact');
        $pop.prop('hidden', !$pop.prop('hidden'));
      });
      $('#quickRow button').on('click', function () {
        self.sendReaction($(this).text());
        $('#popReact').prop('hidden', true);
      });
      $('#raiseHand').on('click', function () {
        self.sendReaction('✋');
        $('#popReact').prop('hidden', true);
      });

      // Chat composer form
      $('#composer').on('submit', function (e) {
        e.preventDefault();
        var text = $('#msgInput').val();
        self.sendChat(text, null);
        $('#msgInput').val('').trigger('input');
      });

      // Recording buttons
      $('#dockRec, #recStop').on('click', function () {
        self.stopRecording();
      });

      // End / Leave meeting button
      $('#btnEnd').on('click', function () {
        if (confirm('Are you sure you want to leave this meeting?')) {
          if (self.room) {
            self.room.disconnect();
          }
          $.ajax({
            url: 'api/participants.php',
            method: 'POST',
            contentType: 'application/json',
            data: JSON.stringify({ action: 'leave', mid: self.mid, user_id: self.userId })
          });
          window.location.href = './';
        }
      });

      // Users & Chat dock buttons
      $('#btnPeople').on('click', function () {
        self.setPanel(!(self.panelOpen && self.activeTab === 'people'), 'people');
      });

      $('#btnChat').on('click', function () {
        self.setPanel(!(self.panelOpen && self.activeTab === 'chat'), 'chat');
      });

      // Side panel tabs (Participants, Chat, Notes)
      $('.tabs button').on('click', function () {
        self.setTab($(this).data('tab'));
      });

      // Toggle side panel button
      $('#panelBtn').on('click', function () {
        self.setPanel(!self.panelOpen);
      });

      $('#sideClose').on('click', function () {
        self.setPanel(false);
      });

      // Bottom-left info bar & "Your meeting's ready" card (Google Meet Style)
      var joinUrl = window.location.origin + window.location.pathname.replace(/\/[^\/]*$/, '') + '/join-meeting.php?mid=' + self.mid;
      $('#mrcLinkText').text(joinUrl);

      function updateBottomLeftClock() {
        var d = new Date();
        var h = d.getHours();
        var m = d.getMinutes();
        var ampm = h >= 12 ? 'PM' : 'AM';
        h = h % 12;
        h = h ? h : 12;
        $('#blTime').text(h + ':' + String(m).padStart(2, '0') + ' ' + ampm);
      }
      updateBottomLeftClock();
      setInterval(updateBottomLeftClock, 30000);

      function copyMeetingLinkInfo() {
        var url = window.location.origin + window.location.pathname.replace(/\/[^\/]*$/, '') + '/join-meeting.php?mid=' + self.mid;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(url).then(function () {
            if (W.toast) W.toast('Meeting link copied to clipboard', { icon: 'check' });
          });
        } else {
          var $inp = $('<input>').val(url).appendTo('body').select();
          document.execCommand('copy');
          $inp.remove();
          if (W.toast) W.toast('Meeting link copied to clipboard', { icon: 'check' });
        }
      }

      $('#btnMrcCopy, #btnMrcMiniCopy, #btnBottomLeftCopy, #midChip').on('click', function (e) {
        e.preventDefault();
        copyMeetingLinkInfo();
        if ($(this).is('#btnBottomLeftCopy, #midChip')) {
          $('#meetingReadyCard').prop('hidden', false);
        }
      });

      $('#btnMrcClose').on('click', function () {
        $('#meetingReadyCard').prop('hidden', true);
      });

      // Click camera button in participants list
      $('#ppList').on('click', '.pp-cam', function (e) {
        e.stopPropagation();
        var pId = String($(this).attr('data-id') || $(this).closest('.pp').attr('data-id') || '');
        var p = (self.currentParticipants || []).find(function (item) {
          return String(item.id) === pId || String(item.userId) === pId;
        });
        if (!p) return;

        if (p.isLocal || p.id === 'me' || String(p.userId) === String(self.userId)) {
          // Toggle local camera
          self.setCam(!self.isCameraOn);
          return;
        }

        // Action on another participant
        if (!p.cam) {
          // Remote participant's camera is off -> ask them to turn on camera
          self.broadcastData('cam_request', { targetId: p.userId, from: self.userName });
          if (W.toast) W.toast('Asked ' + p.name + ' to turn on camera', { icon: 'video' });
        } else {
          // Remote participant's camera is on
          if (self.isHost) {
            self.broadcastData('stop_cam_command', { targetId: p.userId, from: self.userName });
            if (W.toast) W.toast('Asked ' + p.name + ' to turn off camera', { icon: 'video-off' });
          } else {
            if (W.toast) W.toast(p.name + "'s camera is active", { icon: 'video' });
          }
        }
      });

      // Click microphone button in participants list
      $('#ppList').on('click', '.pp-mic', function (e) {
        e.stopPropagation();
        var pId = String($(this).attr('data-id') || $(this).closest('.pp').attr('data-id') || '');
        var p = (self.currentParticipants || []).find(function (item) {
          return String(item.id) === pId || String(item.userId) === pId;
        });
        if (!p) return;

        if (p.isLocal || p.id === 'me' || String(p.userId) === String(self.userId)) {
          // Toggle local mic
          self.setMic(!self.isMicOn);
          return;
        }

        // Action on another participant
        if (!p.mic) {
          // Remote participant is muted -> Anyone can ask them to unmute
          self.broadcastData('unmute_request', { targetId: p.userId, from: self.userName });
          if (W.toast) W.toast('Asked ' + p.name + ' to unmute', { icon: 'mic' });
        } else {
          // Remote participant is unmuted
          if (self.isHost) {
            // Host mutes participant room-wide
            self.broadcastData('mute_command', { targetId: p.userId });
            p.mic = false;
            $(this).removeClass('mic-on').addClass('mic-off')
              .attr('title', 'Muted')
              .find('use').attr('href', '#i-mic-off');
            if (W.toast) W.toast('Muted ' + p.name, { icon: 'mic-off' });
          } else {
            // Guest can mute remote participant audio locally
            var $audio = $('#audio_' + p.userId);
            if ($audio.length) {
              var isMuted = $audio.prop('muted');
              $audio.prop('muted', !isMuted);
              if (W.toast) W.toast((!isMuted ? 'Muted ' : 'Unmuted ') + p.name + ' for yourself', { icon: !isMuted ? 'mic-off' : 'mic' });
            } else {
              if (W.toast) W.toast('Only the meeting host can mute other participants for everyone', { icon: 'lock' });
            }
          }
        }
      });

      // Remove / Kick participant (Host only)
      $('#ppList').on('click', '.pp-kick', function (e) {
        e.stopPropagation();
        var pId = $(this).data('kick');
        var p = (self.currentParticipants || []).find(function (item) {
          return item.id === pId || item.userId === pId;
        });
        if (!p || !self.isHost) return;
        if (confirm('Remove ' + p.name + ' from the meeting?')) {
          self.broadcastData('kick_command', { targetId: p.userId });
          if (W.toast) W.toast('Removed ' + p.name, { icon: 'user-x' });
        }
      });

      // Load initial chat history
      this.loadChatHistory();
    }
  };

  window.LivekitMeeting = LivekitMeeting;
})(window, document, window.jQuery || window.$);
