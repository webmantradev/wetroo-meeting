/**
 * Wetroo LiveKit Interactive Vector Whiteboard
 * Portable 1600x900 Dual-Layer Canvas with WebRTC DataChannel & MySQL Persistence
 * Based on LIVEKIT_WHITEBOARD_INTEGRATION_PLAN.md
 */
(function (window, document, $) {
  'use strict';

  var VIRTUAL_WIDTH = 1600;
  var VIRTUAL_HEIGHT = 900;

  var LivekitWhiteboard = {
    // State
    meetingId: '',
    userId: '',
    username: 'Participant',
    isHost: false,
    collaborative: false,
    canDraw: false,
    theme: 'white', // 'white' | 'grid' | 'ruled' | 'chalkboard'
    tool: 'pen',    // 'select' | 'pen' | 'highlighter' | 'eraser' | 'line' | 'arrow' | 'rect' | 'circle' | 'triangle' | 'sticky' | 'text'
    strokeColor: '#0F1B2D',
    fillColor: '#1E88F5',
    strokeWidth: 4,
    fontSize: 24,

    // Vector elements storage
    elements: [],
    redoStack: [],
    processedActionIds: new Set(),

    // References
    mainCanvas: null,
    mainCtx: null,
    previewCanvas: null,
    previewCtx: null,
    stageEl: null,

    // In-progress interaction
    isDrawing: false,
    currentPath: [],
    startPoint: null,
    hasSynced: false,
    broadcastCallback: null,

    /**
     * Initialize Whiteboard
     */
    init: function (options) {
      options = options || {};
      this.meetingId = options.meetingId || 'default';
      this.userId = options.userId || ('user_' + Math.random().toString(36).substr(2, 6));
      this.username = options.username || 'You';
      this.isHost = !!options.isHost;
      this.collaborative = !!options.collaborative;
      this.broadcastCallback = options.onBroadcast || null;
      this.updatePermissions();

      this.mainCanvas = document.getElementById('wbMainCanvas');
      this.previewCanvas = document.getElementById('wbPreviewCanvas');
      this.stageEl = document.getElementById('wbCanvasStage');

      if (!this.mainCanvas || !this.previewCanvas) {
        console.warn('Whiteboard canvas elements not found');
        return;
      }

      this.mainCtx = this.mainCanvas.getContext('2d');
      this.previewCtx = this.previewCanvas.getContext('2d');

      // Bind events
      this.bindPointerEvents();
      this.bindToolbarEvents();

      // Initial redraw
      this.redrawMain();

      // Load initial state from MySQL DB
      this.loadFromDatabase();

      // Broadcast SYNC_REQUEST over LiveKit DataChannel for late joiners
      var self = this;
      setTimeout(function () {
        self.requestSync();
      }, 800);
    },

    updatePermissions: function () {
      this.canDraw = this.isHost || this.collaborative;
      var $surf = $('#wbSurface');
      if ($surf.length) {
        $surf.toggleClass('readonly', !this.canDraw);
      }
      this.updateCollabUI();
    },

    setCollaborative: function (val, broadcast) {
      this.collaborative = !!val;
      this.updatePermissions();

      if (broadcast && this.isHost) {
        var action = {
          id: 'act_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
          type: 'COLLAB_CHANGE',
          collaborative: this.collaborative,
          sender: this.userId
        };
        this.broadcastAction(action);
        this.saveToDatabase();
      }
    },

    updateCollabUI: function () {
      var $badge = $('#wbCollabBadge');
      if (!$badge.length) return;

      if (this.collaborative) {
        $badge.removeClass('host-only').addClass('collab')
          .html('<span class="dot"></span> Everyone can draw')
          .attr('title', this.isHost ? 'Click to switch to Host Only mode' : 'Collaborative drawing enabled');
      } else {
        $badge.removeClass('collab').addClass('host-only')
          .html('<span class="dot"></span> ' + (this.isHost ? 'Host Only (Lecture)' : 'Host Only (Read Only)'))
          .attr('title', this.isHost ? 'Click to enable everyone to draw' : 'Only the host can draw');
      }
    },

    setTheme: function (themeName, broadcast) {
      if (!['white', 'grid', 'ruled', 'chalkboard'].includes(themeName)) return;
      this.theme = themeName;
      $('.wb-theme-btn').removeClass('active').filter('[data-theme="' + themeName + '"]').addClass('active');

      // Adjust default stroke color if chalkboard
      if (this.theme === 'chalkboard' && (this.strokeColor === '#0F1B2D' || this.strokeColor === '#000000')) {
        this.strokeColor = '#FFFFFF';
        $('#inkColors button').removeClass('on').filter('[data-c="#FFFFFF"]').addClass('on');
      } else if (this.theme !== 'chalkboard' && this.strokeColor === '#FFFFFF') {
        this.strokeColor = '#0F1B2D';
        $('#inkColors button').removeClass('on').filter('[data-c="#0F1B2D"]').addClass('on');
      }

      this.redrawMain();

      if (broadcast && (this.isHost || this.collaborative)) {
        var action = {
          id: 'act_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
          type: 'THEME_CHANGE',
          theme: this.theme,
          sender: this.userId
        };
        this.broadcastAction(action);
        this.saveToDatabase();
      }
    },

    getLogicalCoords: function (e) {
      var rect = this.previewCanvas.getBoundingClientRect();
      var scaleX = VIRTUAL_WIDTH / rect.width;
      var scaleY = VIRTUAL_HEIGHT / rect.height;
      return {
        x: Math.round((e.clientX - rect.left) * scaleX),
        y: Math.round((e.clientY - rect.top) * scaleY)
      };
    },

    bindPointerEvents: function () {
      var self = this;
      var canvas = this.previewCanvas;

      canvas.addEventListener('pointerdown', function (e) {
        if (!self.canDraw) {
          if (window.Wetroo && window.Wetroo.toast) {
            window.Wetroo.toast('Whiteboard is in Host-Only mode', { icon: 'lock', error: true });
          }
          return;
        }
        e.preventDefault();
        canvas.setPointerCapture(e.pointerId);
        self.isDrawing = true;
        var pt = self.getLogicalCoords(e);
        self.startPoint = pt;

        if (self.tool === 'pen' || self.tool === 'highlighter' || self.tool === 'eraser') {
          self.currentPath = [pt];
        }
      });

      canvas.addEventListener('pointermove', function (e) {
        if (!self.isDrawing || !self.canDraw) return;
        e.preventDefault();
        var pt = self.getLogicalCoords(e);

        if (self.tool === 'pen' || self.tool === 'highlighter') {
          self.currentPath.push(pt);
          self.renderPreviewStroke();
        } else if (self.tool === 'eraser') {
          self.currentPath.push(pt);
          self.eraseAt(pt);
          self.renderPreviewEraser(pt);
        } else if (['line', 'arrow', 'rect', 'circle', 'triangle', 'sticky'].includes(self.tool)) {
          self.renderPreviewShape(pt);
        }
      });

      var endHandler = function (e) {
        if (!self.isDrawing) return;
        self.isDrawing = false;
        var pt = self.getLogicalCoords(e);

        self.commitCurrentDrawing(pt);
        self.clearPreview();
      };

      canvas.addEventListener('pointerup', endHandler);
      canvas.addEventListener('pointercancel', endHandler);
    },

    commitCurrentDrawing: function (endPt) {
      var el = null;
      var id = 'el_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6);

      if (this.tool === 'pen') {
        if (this.currentPath.length < 2) return;
        el = {
          id: id,
          type: 'pen',
          points: this.currentPath,
          color: this.strokeColor,
          width: this.strokeWidth
        };
      } else if (this.tool === 'highlighter') {
        if (this.currentPath.length < 2) return;
        el = {
          id: id,
          type: 'highlighter',
          points: this.currentPath,
          color: this.strokeColor,
          width: Math.max(16, this.strokeWidth * 4)
        };
      } else if (this.tool === 'line') {
        if (!this.startPoint) return;
        el = {
          id: id,
          type: 'line',
          x1: this.startPoint.x,
          y1: this.startPoint.y,
          x2: endPt.x,
          y2: endPt.y,
          color: this.strokeColor,
          width: this.strokeWidth
        };
      } else if (this.tool === 'arrow') {
        if (!this.startPoint) return;
        el = {
          id: id,
          type: 'arrow',
          x1: this.startPoint.x,
          y1: this.startPoint.y,
          x2: endPt.x,
          y2: endPt.y,
          color: this.strokeColor,
          width: this.strokeWidth
        };
      } else if (this.tool === 'rect') {
        if (!this.startPoint) return;
        var x = Math.min(this.startPoint.x, endPt.x);
        var y = Math.min(this.startPoint.y, endPt.y);
        var w = Math.abs(endPt.x - this.startPoint.x);
        var h = Math.abs(endPt.y - this.startPoint.y);
        if (w < 4 && h < 4) return;
        el = {
          id: id,
          type: 'rect',
          x: x, y: y, w: w, h: h,
          stroke: this.strokeColor,
          fill: this.fillColor,
          width: this.strokeWidth
        };
      } else if (this.tool === 'circle') {
        if (!this.startPoint) return;
        var cx = Math.min(this.startPoint.x, endPt.x);
        var cy = Math.min(this.startPoint.y, endPt.y);
        var rw = Math.abs(endPt.x - this.startPoint.x);
        var rh = Math.abs(endPt.y - this.startPoint.y);
        if (rw < 4 && rh < 4) return;
        el = {
          id: id,
          type: 'circle',
          x: cx + rw / 2,
          y: cy + rh / 2,
          rx: rw / 2,
          ry: rh / 2,
          stroke: this.strokeColor,
          fill: this.fillColor,
          width: this.strokeWidth
        };
      } else if (this.tool === 'triangle') {
        if (!this.startPoint) return;
        var tx = Math.min(this.startPoint.x, endPt.x);
        var ty = Math.min(this.startPoint.y, endPt.y);
        var tw = Math.abs(endPt.x - this.startPoint.x);
        var th = Math.abs(endPt.y - this.startPoint.y);
        if (tw < 4 && th < 4) return;
        el = {
          id: id,
          type: 'triangle',
          x: tx, y: ty, w: tw, h: th,
          stroke: this.strokeColor,
          fill: this.fillColor,
          width: this.strokeWidth
        };
      } else if (this.tool === 'sticky') {
        if (!this.startPoint) return;
        var text = prompt('Enter note text:', 'Idea');
        if (text === null) return;
        var sx = Math.min(this.startPoint.x, endPt.x);
        var sy = Math.min(this.startPoint.y, endPt.y);
        var sw = Math.max(180, Math.abs(endPt.x - this.startPoint.x));
        var sh = Math.max(140, Math.abs(endPt.y - this.startPoint.y));
        el = {
          id: id,
          type: 'sticky',
          x: sx, y: sy, w: sw, h: sh,
          fill: this.fillColor || '#FFE27A',
          color: '#0F1B2D',
          text: text || 'Note'
        };
      }

      if (el) {
        this.elements.push(el);
        this.redoStack = [];
        this.redrawMain();

        // Broadcast action
        var action = {
          id: 'act_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
          type: 'ADD_ELEMENT',
          element: el,
          sender: this.userId
        };
        this.processedActionIds.add(action.id);
        this.broadcastAction(action);

        // Debounced save to MySQL
        this.saveToDatabase();
      }
    },

    eraseAt: function (pt) {
      var radius = 20;
      var initialLen = this.elements.length;
      this.elements = this.elements.filter(function (el) {
        if (el.type === 'pen' || el.type === 'highlighter') {
          for (var i = 0; i < el.points.length; i++) {
            var dx = el.points[i].x - pt.x;
            var dy = el.points[i].y - pt.y;
            if (dx * dx + dy * dy < radius * radius) {
              return false; // Erased
            }
          }
        } else if (el.type === 'line' || el.type === 'arrow') {
          var midX = (el.x1 + el.x2) / 2;
          var midY = (el.y1 + el.y2) / 2;
          var d1 = (el.x1 - pt.x) ** 2 + (el.y1 - pt.y) ** 2;
          var d2 = (el.x2 - pt.x) ** 2 + (el.y2 - pt.y) ** 2;
          var d3 = (midX - pt.x) ** 2 + (midY - pt.y) ** 2;
          if (Math.min(d1, d2, d3) < radius * radius) return false;
        } else if (el.x !== undefined && el.y !== undefined) {
          if (pt.x >= el.x && pt.x <= el.x + (el.w || 50) && pt.y >= el.y && pt.y <= el.y + (el.h || 50)) {
            return false;
          }
        }
        return true;
      });

      if (this.elements.length !== initialLen) {
        this.redrawMain();
        this.saveToDatabase();
      }
    },

    undo: function (broadcast) {
      if (!this.elements.length) return;
      var popped = this.elements.pop();
      this.redoStack.push(popped);
      this.redrawMain();

      if (broadcast !== false) {
        var action = {
          id: 'act_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
          type: 'UNDO',
          sender: this.userId
        };
        this.processedActionIds.add(action.id);
        this.broadcastAction(action);
        this.saveToDatabase();
      }
    },

    redo: function (broadcast) {
      if (!this.redoStack.length) return;
      var el = this.redoStack.pop();
      this.elements.push(el);
      this.redrawMain();

      if (broadcast !== false) {
        var action = {
          id: 'act_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
          type: 'REDO',
          element: el,
          sender: this.userId
        };
        this.processedActionIds.add(action.id);
        this.broadcastAction(action);
        this.saveToDatabase();
      }
    },

    clear: function (broadcast) {
      if (!this.elements.length) return;
      this.elements = [];
      this.redoStack = [];
      this.redrawMain();

      if (broadcast !== false) {
        var action = {
          id: 'act_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
          type: 'CLEAR',
          sender: this.userId
        };
        this.processedActionIds.add(action.id);
        this.broadcastAction(action);
        this.saveToDatabase();
      }
    },

    /**
     * Dual-Layer Rendering Engine
     */
    clearPreview: function () {
      if (this.previewCtx) {
        this.previewCtx.clearRect(0, 0, VIRTUAL_WIDTH, VIRTUAL_HEIGHT);
      }
    },

    renderPreviewStroke: function () {
      var ctx = this.previewCtx;
      ctx.clearRect(0, 0, VIRTUAL_WIDTH, VIRTUAL_HEIGHT);
      if (this.currentPath.length < 2) return;

      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (this.tool === 'highlighter') {
        ctx.globalAlpha = 0.35;
        ctx.strokeStyle = this.strokeColor;
        ctx.lineWidth = Math.max(16, this.strokeWidth * 4);
      } else {
        ctx.globalAlpha = 1.0;
        ctx.strokeStyle = this.strokeColor;
        ctx.lineWidth = this.strokeWidth;
      }

      ctx.beginPath();
      ctx.moveTo(this.currentPath[0].x, this.currentPath[0].y);
      for (var i = 1; i < this.currentPath.length; i++) {
        var midX = (this.currentPath[i - 1].x + this.currentPath[i].x) / 2;
        var midY = (this.currentPath[i - 1].y + this.currentPath[i].y) / 2;
        ctx.quadraticCurveTo(this.currentPath[i - 1].x, this.currentPath[i - 1].y, midX, midY);
      }
      ctx.stroke();
      ctx.restore();
    },

    renderPreviewEraser: function (pt) {
      var ctx = this.previewCtx;
      ctx.clearRect(0, 0, VIRTUAL_WIDTH, VIRTUAL_HEIGHT);
      ctx.save();
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.8)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 20, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    },

    renderPreviewShape: function (endPt) {
      var ctx = this.previewCtx;
      ctx.clearRect(0, 0, VIRTUAL_WIDTH, VIRTUAL_HEIGHT);
      if (!this.startPoint) return;

      ctx.save();
      ctx.strokeStyle = this.strokeColor;
      ctx.lineWidth = this.strokeWidth;
      ctx.fillStyle = this.fillColor || 'transparent';

      if (this.tool === 'line') {
        ctx.beginPath();
        ctx.moveTo(this.startPoint.x, this.startPoint.y);
        ctx.lineTo(endPt.x, endPt.y);
        ctx.stroke();
      } else if (this.tool === 'arrow') {
        this.drawArrowShape(ctx, this.startPoint.x, this.startPoint.y, endPt.x, endPt.y, this.strokeColor, this.strokeWidth);
      } else if (this.tool === 'rect') {
        var x = Math.min(this.startPoint.x, endPt.x);
        var y = Math.min(this.startPoint.y, endPt.y);
        var w = Math.abs(endPt.x - this.startPoint.x);
        var h = Math.abs(endPt.y - this.startPoint.y);
        if (this.fillColor && this.fillColor !== 'none') ctx.fillRect(x, y, w, h);
        ctx.strokeRect(x, y, w, h);
      } else if (this.tool === 'circle') {
        var cx = (this.startPoint.x + endPt.x) / 2;
        var cy = (this.startPoint.y + endPt.y) / 2;
        var rx = Math.abs(endPt.x - this.startPoint.x) / 2;
        var ry = Math.abs(endPt.y - this.startPoint.y) / 2;
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        if (this.fillColor && this.fillColor !== 'none') ctx.fill();
        ctx.stroke();
      } else if (this.tool === 'triangle') {
        var x = Math.min(this.startPoint.x, endPt.x);
        var y = Math.min(this.startPoint.y, endPt.y);
        var w = Math.abs(endPt.x - this.startPoint.x);
        var h = Math.abs(endPt.y - this.startPoint.y);
        ctx.beginPath();
        ctx.moveTo(x + w / 2, y);
        ctx.lineTo(x + w, y + h);
        ctx.lineTo(x, y + h);
        ctx.closePath();
        if (this.fillColor && this.fillColor !== 'none') ctx.fill();
        ctx.stroke();
      } else if (this.tool === 'sticky') {
        var x = Math.min(this.startPoint.x, endPt.x);
        var y = Math.min(this.startPoint.y, endPt.y);
        var w = Math.max(180, Math.abs(endPt.x - this.startPoint.x));
        var h = Math.max(140, Math.abs(endPt.y - this.startPoint.y));
        ctx.fillStyle = this.fillColor || '#FFE27A';
        ctx.fillRect(x, y, w, h);
        ctx.strokeRect(x, y, w, h);
      }
      ctx.restore();
    },

    drawArrowShape: function (ctx, x1, y1, x2, y2, color, width) {
      var headlen = Math.max(14, width * 3.5);
      var angle = Math.atan2(y2 - y1, x2 - x1);
      ctx.save();
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      // Arrowhead
      ctx.beginPath();
      ctx.moveTo(x2, y2);
      ctx.lineTo(x2 - headlen * Math.cos(angle - Math.PI / 6), y2 - headlen * Math.sin(angle - Math.PI / 6));
      ctx.lineTo(x2 - headlen * Math.cos(angle + Math.PI / 6), y2 - headlen * Math.sin(angle + Math.PI / 6));
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    },

    /**
     * Redraw Main Canvas (Background + Committed Elements)
     */
    redrawMain: function () {
      var ctx = this.mainCtx;
      if (!ctx) return;

      ctx.clearRect(0, 0, VIRTUAL_WIDTH, VIRTUAL_HEIGHT);

      // 1. Draw Background Theme
      this.drawThemeBackground(ctx);

      // 2. Draw Committed Vector Elements
      for (var i = 0; i < this.elements.length; i++) {
        this.renderSingleElement(ctx, this.elements[i]);
      }
    },

    drawThemeBackground: function (ctx) {
      if (this.theme === 'chalkboard') {
        ctx.fillStyle = '#1B2C24'; // Deep chalkboard slate green
        ctx.fillRect(0, 0, VIRTUAL_WIDTH, VIRTUAL_HEIGHT);

        // Subtle chalkboard texture
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.02)';
        ctx.lineWidth = 1;
        for (var x = 0; x < VIRTUAL_WIDTH; x += 60) {
          ctx.beginPath();
          ctx.moveTo(x, 0); ctx.lineTo(x, VIRTUAL_HEIGHT);
          ctx.stroke();
        }
      } else if (this.theme === 'grid') {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, VIRTUAL_WIDTH, VIRTUAL_HEIGHT);

        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = 1;
        for (var gx = 40; gx < VIRTUAL_WIDTH; gx += 40) {
          ctx.beginPath();
          ctx.moveTo(gx, 0); ctx.lineTo(gx, VIRTUAL_HEIGHT);
          ctx.stroke();
        }
        for (var gy = 40; gy < VIRTUAL_HEIGHT; gy += 40) {
          ctx.beginPath();
          ctx.moveTo(0, gy); ctx.lineTo(VIRTUAL_WIDTH, gy);
          ctx.stroke();
        }
      } else if (this.theme === 'ruled') {
        ctx.fillStyle = '#FCFBF8'; // Notebook sheet
        ctx.fillRect(0, 0, VIRTUAL_WIDTH, VIRTUAL_HEIGHT);

        // Horizontal ruled lines
        ctx.strokeStyle = '#D7E0EA';
        ctx.lineWidth = 1.2;
        for (var ry = 50; ry < VIRTUAL_HEIGHT; ry += 36) {
          ctx.beginPath();
          ctx.moveTo(0, ry); ctx.lineTo(VIRTUAL_WIDTH, ry);
          ctx.stroke();
        }

        // Left margin line
        ctx.strokeStyle = '#FCA5A5';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(140, 0); ctx.lineTo(140, VIRTUAL_HEIGHT);
        ctx.stroke();
      } else {
        // Plain white
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, VIRTUAL_WIDTH, VIRTUAL_HEIGHT);
      }
    },

    renderSingleElement: function (ctx, el) {
      ctx.save();
      if (el.type === 'pen') {
        if (!el.points || el.points.length < 2) { ctx.restore(); return; }
        ctx.strokeStyle = el.color || '#0F1B2D';
        ctx.lineWidth = el.width || 4;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(el.points[0].x, el.points[0].y);
        for (var i = 1; i < el.points.length; i++) {
          var midX = (el.points[i - 1].x + el.points[i].x) / 2;
          var midY = (el.points[i - 1].y + el.points[i].y) / 2;
          ctx.quadraticCurveTo(el.points[i - 1].x, el.points[i - 1].y, midX, midY);
        }
        ctx.stroke();
      } else if (el.type === 'highlighter') {
        if (!el.points || el.points.length < 2) { ctx.restore(); return; }
        ctx.globalAlpha = 0.35;
        ctx.strokeStyle = el.color || '#FFD84D';
        ctx.lineWidth = el.width || 24;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(el.points[0].x, el.points[0].y);
        for (var j = 1; j < el.points.length; j++) {
          var midX2 = (el.points[j - 1].x + el.points[j].x) / 2;
          var midY2 = (el.points[j - 1].y + el.points[j].y) / 2;
          ctx.quadraticCurveTo(el.points[j - 1].x, el.points[j - 1].y, midX2, midY2);
        }
        ctx.stroke();
      } else if (el.type === 'line') {
        ctx.strokeStyle = el.color || '#0F1B2D';
        ctx.lineWidth = el.width || 3;
        ctx.beginPath();
        ctx.moveTo(el.x1, el.y1);
        ctx.lineTo(el.x2, el.y2);
        ctx.stroke();
      } else if (el.type === 'arrow') {
        this.drawArrowShape(ctx, el.x1, el.y1, el.x2, el.y2, el.color || '#0F1B2D', el.width || 3);
      } else if (el.type === 'rect') {
        if (el.fill && el.fill !== 'none') {
          ctx.fillStyle = el.fill;
          ctx.fillRect(el.x, el.y, el.w, el.h);
        }
        if (el.stroke && el.stroke !== 'none') {
          ctx.strokeStyle = el.stroke;
          ctx.lineWidth = el.width || 2;
          ctx.strokeRect(el.x, el.y, el.w, el.h);
        }
      } else if (el.type === 'circle') {
        ctx.beginPath();
        ctx.ellipse(el.x, el.y, el.rx, el.ry, 0, 0, Math.PI * 2);
        if (el.fill && el.fill !== 'none') {
          ctx.fillStyle = el.fill;
          ctx.fill();
        }
        if (el.stroke && el.stroke !== 'none') {
          ctx.strokeStyle = el.stroke;
          ctx.lineWidth = el.width || 2;
          ctx.stroke();
        }
      } else if (el.type === 'triangle') {
        ctx.beginPath();
        ctx.moveTo(el.x + el.w / 2, el.y);
        ctx.lineTo(el.x + el.w, el.y + el.h);
        ctx.lineTo(el.x, el.y + el.h);
        ctx.closePath();
        if (el.fill && el.fill !== 'none') {
          ctx.fillStyle = el.fill;
          ctx.fill();
        }
        if (el.stroke && el.stroke !== 'none') {
          ctx.strokeStyle = el.stroke;
          ctx.lineWidth = el.width || 2;
          ctx.stroke();
        }
      } else if (el.type === 'sticky') {
        // Drop shadow
        ctx.shadowColor = 'rgba(15, 27, 45, 0.15)';
        ctx.shadowBlur = 10;
        ctx.shadowOffsetY = 4;

        ctx.fillStyle = el.fill || '#FFE27A';
        ctx.fillRect(el.x, el.y, el.w, el.h);

        // Folded bottom-right corner
        ctx.shadowColor = 'transparent';
        var fold = 24;
        ctx.fillStyle = 'rgba(0, 0, 0, 0.12)';
        ctx.beginPath();
        ctx.moveTo(el.x + el.w - fold, el.y + el.h);
        ctx.lineTo(el.x + el.w, el.y + el.h - fold);
        ctx.lineTo(el.x + el.w - fold, el.y + el.h - fold);
        ctx.closePath();
        ctx.fill();

        // Text
        ctx.font = '500 16px Inter, sans-serif';
        ctx.fillStyle = el.color || '#0F1B2D';
        this.wrapText(ctx, el.text || '', el.x + 16, el.y + 32, el.w - 32, 22);
      } else if (el.type === 'text') {
        ctx.font = (el.fontSize || 24) + 'px Inter, sans-serif';
        ctx.fillStyle = el.color || '#0F1B2D';
        ctx.fillText(el.text || '', el.x, el.y);
      }
      ctx.restore();
    },

    wrapText: function (ctx, text, x, y, maxWidth, lineHeight) {
      var words = String(text).split(' ');
      var line = '';
      for (var n = 0; n < words.length; n++) {
        var testLine = line + words[n] + ' ';
        var metrics = ctx.measureText(testLine);
        if (metrics.width > maxWidth && n > 0) {
          ctx.fillText(line, x, y);
          line = words[n] + ' ';
          y += lineHeight;
        } else {
          line = testLine;
        }
      }
      ctx.fillText(line, x, y);
    },

    /**
     * LiveKit WebRTC DataChannel Action Protocol
     */
    broadcastAction: function (action) {
      if (typeof this.broadcastCallback === 'function') {
        this.broadcastCallback(action);
      }
    },

    handleDataReceived: function (action) {
      if (!action || !action.type) return;

      // Deduplicate action
      if (action.id && this.processedActionIds.has(action.id)) {
        return;
      }
      if (action.id) {
        this.processedActionIds.add(action.id);
      }

      switch (action.type) {
        case 'ADD_ELEMENT':
          if (action.element) {
            this.elements.push(action.element);
            this.redrawMain();
          }
          break;

        case 'UNDO':
          this.undo(false);
          break;

        case 'REDO':
          if (action.element) {
            this.elements.push(action.element);
            this.redrawMain();
          } else {
            this.redo(false);
          }
          break;

        case 'CLEAR':
          this.clear(false);
          break;

        case 'THEME_CHANGE':
          if (action.theme) {
            this.setTheme(action.theme, false);
          }
          break;

        case 'COLLAB_CHANGE':
          if (typeof action.collaborative === 'boolean') {
            this.setCollaborative(action.collaborative, false);
          }
          break;

        case 'SYNC_REQUEST':
          // If we have elements or are host, respond with full state
          if (this.isHost || this.elements.length > 0) {
            var syncResponse = {
              id: 'sync_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
              type: 'SYNC_RESPONSE',
              elements: this.elements,
              theme: this.theme,
              collaborative: this.collaborative,
              sender: this.userId
            };
            this.broadcastAction(syncResponse);
          }
          break;

        case 'SYNC_RESPONSE':
          if (action.elements && Array.isArray(action.elements)) {
            this.elements = action.elements;
            if (action.theme) this.theme = action.theme;
            if (typeof action.collaborative === 'boolean') {
              this.collaborative = action.collaborative;
              this.updatePermissions();
            }
            this.hasSynced = true;
            this.redrawMain();
          }
          break;
      }
    },

    requestSync: function () {
      var action = {
        id: 'req_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
        type: 'SYNC_REQUEST',
        sender: this.userId
      };
      this.broadcastAction(action);
    },

    /**
     * MySQL Database Persistence
     */
    saveTimeout: null,
    saveToDatabase: function () {
      var self = this;
      clearTimeout(this.saveTimeout);
      this.saveTimeout = setTimeout(function () {
        $.ajax({
          url: 'api/whiteboard.php',
          method: 'POST',
          contentType: 'application/json',
          data: JSON.stringify({
            meeting_id: self.meetingId,
            elements: self.elements,
            theme: self.theme,
            collaborative: self.collaborative ? 1 : 0,
            is_active: 1,
            user_id: self.userId
          }),
          success: function () {
            // Saved successfully
          },
          error: function (xhr) {
            console.warn('Failed to save whiteboard to DB:', xhr.statusText);
          }
        });
      }, 500);
    },

    loadFromDatabase: function () {
      var self = this;
      $.ajax({
        url: 'api/whiteboard.php?mid=' + encodeURIComponent(this.meetingId),
        method: 'GET',
        dataType: 'json',
        success: function (res) {
          if (res && res.success && res.elements && res.elements.length > 0 && !self.hasSynced) {
            self.elements = res.elements;
            if (res.theme) self.theme = res.theme;
            if (typeof res.collaborative === 'boolean') {
              self.collaborative = res.collaborative;
              self.updatePermissions();
            }
            self.redrawMain();
          }
        }
      });
    },

    /**
     * Export Whiteboard to High-Resolution PNG
     */
    exportPNG: function () {
      var dataUrl = this.mainCanvas.toDataURL('image/png');
      var a = document.createElement('a');
      a.href = dataUrl;
      a.download = 'whiteboard-' + this.meetingId + '-' + Date.now() + '.png';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    },

    /**
     * Bind UI Buttons
     */
    bindToolbarEvents: function () {
      var self = this;

      // Tool buttons
      $('[data-tool]').on('click', function () {
        var t = $(this).data('tool');
        self.tool = t;
        $('[data-tool]').removeClass('active').filter('[data-tool="' + t + '"]').addClass('active');
        $('#wbSurface').removeClass('tool-pen tool-highlighter tool-eraser tool-text').addClass('tool-' + t);
        $('#inkOpts').toggleClass('show', t === 'pen' || t === 'highlighter');
      });

      // Shapes popover
      $('[data-cmd="shapes"]').on('click', function (e) {
        e.stopPropagation();
        var $pop = $('#shapePop');
        $pop.prop('hidden', !$pop.prop('hidden'));
      });
      $(document).on('click', function () { $('#shapePop').prop('hidden', true); });
      $('#shapePop').on('click', '[data-shape]', function () {
        var sh = $(this).data('shape');
        if (sh === 'rect') self.tool = 'rect';
        else if (sh === 'ellipse' || sh === 'circle') self.tool = 'circle';
        else if (sh === 'triangle') self.tool = 'triangle';
        else if (sh === 'arrow') self.tool = 'arrow';
        else if (sh === 'sticky') self.tool = 'sticky';

        $('[data-tool]').removeClass('active');
        $('[data-cmd="shapes"]').addClass('active');
        $('#shapePop').prop('hidden', true);
      });

      // Text tool
      $('[data-cmd="text"]').on('click', function () {
        var text = prompt('Enter text to place on whiteboard:', '');
        if (!text) return;
        var el = {
          id: 'el_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
          type: 'text',
          x: VIRTUAL_WIDTH / 2 - 100,
          y: VIRTUAL_HEIGHT / 2,
          text: text,
          color: self.strokeColor,
          fontSize: 28
        };
        self.elements.push(el);
        self.redrawMain();

        var action = {
          id: 'act_' + Date.now(),
          type: 'ADD_ELEMENT',
          element: el,
          sender: self.userId
        };
        self.processedActionIds.add(action.id);
        self.broadcastAction(action);
        self.saveToDatabase();
      });

      // Colors
      var COLORS = ['#0F1B2D', '#EF3B4F', '#1E88F5', '#16B47E', '#F5A524', '#7C5CFF', '#FFFFFF'];
      var $colWrap = $('#inkColors');
      if ($colWrap.length) {
        $colWrap.html(COLORS.map(function (c, i) {
          return '<button type="button" class="' + (i === 0 ? 'on' : '') + '" data-c="' + c + '" style="background:' + c + ';' + (c === '#FFFFFF' ? 'border:1px solid #ccc;' : '') + '"></button>';
        }).join(''));

        $colWrap.on('click', 'button', function () {
          var c = $(this).data('c');
          self.strokeColor = c;
          $colWrap.find('button').removeClass('on');
          $(this).addClass('on');
        });
      }

      // Stroke width range
      $('#inkWidth').on('input', function () {
        self.strokeWidth = parseInt(this.value, 10) || 4;
      });

      // Undo / Redo / Clear
      $('[data-cmd="undo"]').on('click', function () { self.undo(); });
      $('[data-cmd="redo"]').on('click', function () { self.redo(); });
      $('[data-cmd="clear"]').on('click', function () {
        if (confirm('Clear the entire whiteboard?')) {
          self.clear();
        }
      });

      // Export
      $('#wbExport').on('click', function () { self.exportPNG(); });

      // Theme Buttons
      $(document).on('click', '.wb-theme-btn', function () {
        var t = $(this).data('theme');
        self.setTheme(t, true);
      });

      // Collaborative Badge toggle
      $(document).on('click', '#wbCollabBadge', function () {
        if (!self.isHost) {
          if (window.Wetroo && window.Wetroo.toast) {
            window.Wetroo.toast('Only the meeting host can change drawing mode', { icon: 'lock', error: true });
          }
          return;
        }
        self.setCollaborative(!self.collaborative, true);
        if (window.Wetroo && window.Wetroo.toast) {
          window.Wetroo.toast(self.collaborative ? 'Collaborative mode: Everyone can draw' : 'Lecture mode: Host only drawing', { icon: 'pen' });
        }
      });
    }
  };

  window.LivekitWhiteboard = LivekitWhiteboard;
})(window, document, window.jQuery || window.$);
