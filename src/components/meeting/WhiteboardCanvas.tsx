"use client";

import React, { useRef, useState, useEffect, useCallback } from "react";
import {
  BackgroundTheme,
  WhiteboardTool,
  WhiteboardElement,
  WhiteboardAction,
  Point,
} from "@/types/whiteboard";

interface WhiteboardCanvasProps {
  meetingId: string;
  userId: string;
  userName: string;
  isHost: boolean;
  onClose: () => void;
  broadcastAction: (action: WhiteboardAction) => void;
  registerActionListener: (listener: (action: WhiteboardAction) => void) => () => void;
}

const VIRTUAL_WIDTH = 1600;
const VIRTUAL_HEIGHT = 900;
const SWATCH_COLORS = ["#0F1B2D", "#EF3B4F", "#1E88F5", "#16B47E", "#F5A524", "#7C5CFF", "#FFFFFF"];

export function WhiteboardCanvas({
  meetingId,
  userId,
  isHost,
  onClose,
  broadcastAction,
  registerActionListener,
}: WhiteboardCanvasProps) {
  const [theme, setThemeState] = useState<BackgroundTheme>("white");
  const [collaborative, setCollaborativeState] = useState(true);
  const [tool, setTool] = useState<WhiteboardTool>("pen");
  const [strokeColor, setStrokeColor] = useState("#0F1B2D");
  const [fillColor] = useState("#1E88F5");
  const [strokeWidth, setStrokeWidth] = useState(4);
  const [showShapePop, setShowShapePop] = useState(false);
  const [readOnlyNotice, setReadOnlyNotice] = useState(false);

  const elementsRef = useRef<WhiteboardElement[]>([]);
  const redoStackRef = useRef<WhiteboardElement[]>([]);
  const processedActionIdsRef = useRef<Set<string>>(new Set());

  const mainCanvasRef = useRef<HTMLCanvasElement>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);

  const isDrawingRef = useRef(false);
  const currentPathRef = useRef<Point[]>([]);
  const startPointRef = useRef<Point | null>(null);

  const canDraw = isHost || collaborative;

  // 1. Logical coordinate scaling (maps any screen size to 1600x900)
  const getLogicalCoords = (e: React.PointerEvent<HTMLCanvasElement>): Point => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = VIRTUAL_WIDTH / rect.width;
    const scaleY = VIRTUAL_HEIGHT / rect.height;
    return {
      x: Math.round((e.clientX - rect.left) * scaleX),
      y: Math.round((e.clientY - rect.top) * scaleY),
    };
  };

  // 2. Draw Theme Background on Bottom Canvas
  const drawThemeBackground = useCallback((ctx: CanvasRenderingContext2D, th: BackgroundTheme) => {
    if (th === "chalkboard") {
      ctx.fillStyle = "#1B2C24";
      ctx.fillRect(0, 0, VIRTUAL_WIDTH, VIRTUAL_HEIGHT);
      ctx.strokeStyle = "rgba(255, 255, 255, 0.02)";
      ctx.lineWidth = 1;
      for (let x = 0; x < VIRTUAL_WIDTH; x += 60) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, VIRTUAL_HEIGHT);
        ctx.stroke();
      }
    } else if (th === "grid") {
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, VIRTUAL_WIDTH, VIRTUAL_HEIGHT);
      ctx.strokeStyle = "#E2E8F0";
      ctx.lineWidth = 1;
      for (let gx = 40; gx < VIRTUAL_WIDTH; gx += 40) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, VIRTUAL_HEIGHT);
        ctx.stroke();
      }
      for (let gy = 40; gy < VIRTUAL_HEIGHT; gy += 40) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(VIRTUAL_WIDTH, gy);
        ctx.stroke();
      }
    } else if (th === "ruled") {
      ctx.fillStyle = "#FCFBF8";
      ctx.fillRect(0, 0, VIRTUAL_WIDTH, VIRTUAL_HEIGHT);
      ctx.strokeStyle = "#D7E0EA";
      ctx.lineWidth = 1.2;
      for (let ry = 50; ry < VIRTUAL_HEIGHT; ry += 36) {
        ctx.beginPath();
        ctx.moveTo(0, ry);
        ctx.lineTo(VIRTUAL_WIDTH, ry);
        ctx.stroke();
      }
      ctx.strokeStyle = "#FCA5A5";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(140, 0);
      ctx.lineTo(140, VIRTUAL_HEIGHT);
      ctx.stroke();
    } else {
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, VIRTUAL_WIDTH, VIRTUAL_HEIGHT);
    }
  }, []);

  // 3. Render Single Element
  const renderSingleElement = (ctx: CanvasRenderingContext2D, el: WhiteboardElement) => {
    ctx.save();
    if (el.type === "pen") {
      if (!el.points || el.points.length < 2) {
        ctx.restore();
        return;
      }
      ctx.strokeStyle = el.color || "#0F1B2D";
      ctx.lineWidth = el.width || 4;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(el.points[0].x, el.points[0].y);
      for (let i = 1; i < el.points.length; i++) {
        const midX = (el.points[i - 1].x + el.points[i].x) / 2;
        const midY = (el.points[i - 1].y + el.points[i].y) / 2;
        ctx.quadraticCurveTo(el.points[i - 1].x, el.points[i - 1].y, midX, midY);
      }
      ctx.stroke();
    } else if (el.type === "highlighter") {
      if (!el.points || el.points.length < 2) {
        ctx.restore();
        return;
      }
      ctx.globalAlpha = 0.35;
      ctx.strokeStyle = el.color || "#FFD84D";
      ctx.lineWidth = el.width || 24;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(el.points[0].x, el.points[0].y);
      for (let j = 1; j < el.points.length; j++) {
        const midX2 = (el.points[j - 1].x + el.points[j].x) / 2;
        const midY2 = (el.points[j - 1].y + el.points[j].y) / 2;
        ctx.quadraticCurveTo(el.points[j - 1].x, el.points[j - 1].y, midX2, midY2);
      }
      ctx.stroke();
    } else if (el.type === "line") {
      ctx.strokeStyle = el.color || "#0F1B2D";
      ctx.lineWidth = el.width || 3;
      ctx.beginPath();
      ctx.moveTo(el.x1, el.y1);
      ctx.lineTo(el.x2, el.y2);
      ctx.stroke();
    } else if (el.type === "arrow") {
      drawArrow(ctx, el.x1, el.y1, el.x2, el.y2, el.color || "#0F1B2D", el.width || 3);
    } else if (el.type === "rect") {
      if (el.fill && el.fill !== "none") {
        ctx.fillStyle = el.fill;
        ctx.fillRect(el.x, el.y, el.w, el.h);
      }
      if (el.stroke && el.stroke !== "none") {
        ctx.strokeStyle = el.stroke;
        ctx.lineWidth = el.width || 2;
        ctx.strokeRect(el.x, el.y, el.w, el.h);
      }
    } else if (el.type === "circle") {
      ctx.beginPath();
      ctx.ellipse(el.x, el.y, el.rx, el.ry, 0, 0, Math.PI * 2);
      if (el.fill && el.fill !== "none") {
        ctx.fillStyle = el.fill;
        ctx.fill();
      }
      if (el.stroke && el.stroke !== "none") {
        ctx.strokeStyle = el.stroke;
        ctx.lineWidth = el.width || 2;
        ctx.stroke();
      }
    } else if (el.type === "triangle") {
      ctx.beginPath();
      ctx.moveTo(el.x + el.w / 2, el.y);
      ctx.lineTo(el.x + el.w, el.y + el.h);
      ctx.lineTo(el.x, el.y + el.h);
      ctx.closePath();
      if (el.fill && el.fill !== "none") {
        ctx.fillStyle = el.fill;
        ctx.fill();
      }
      if (el.stroke && el.stroke !== "none") {
        ctx.strokeStyle = el.stroke;
        ctx.lineWidth = el.width || 2;
        ctx.stroke();
      }
    } else if (el.type === "sticky") {
      ctx.shadowColor = "rgba(15, 27, 45, 0.15)";
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 4;
      ctx.fillStyle = el.fill || "#FFE27A";
      ctx.fillRect(el.x, el.y, el.w, el.h);

      ctx.shadowColor = "transparent";
      const fold = 24;
      ctx.fillStyle = "rgba(0, 0, 0, 0.12)";
      ctx.beginPath();
      ctx.moveTo(el.x + el.w - fold, el.y + el.h);
      ctx.lineTo(el.x + el.w, el.y + el.h - fold);
      ctx.lineTo(el.x + el.w - fold, el.y + el.h - fold);
      ctx.closePath();
      ctx.fill();

      ctx.font = "500 16px Inter, sans-serif";
      ctx.fillStyle = el.color || "#0F1B2D";
      wrapText(ctx, el.text || "", el.x + 16, el.y + 32, el.w - 32, 22);
    } else if (el.type === "text") {
      ctx.font = `${el.fontSize || 24}px Inter, sans-serif`;
      ctx.fillStyle = el.color || "#0F1B2D";
      ctx.fillText(el.text || "", el.x, el.y);
    }
    ctx.restore();
  };

  const drawArrow = (
    ctx: CanvasRenderingContext2D,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    color: string,
    width: number
  ) => {
    const headlen = Math.max(14, width * 3.5);
    const angle = Math.atan2(y2 - y1, x2 - x1);
    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - headlen * Math.cos(angle - Math.PI / 6), y2 - headlen * Math.sin(angle - Math.PI / 6));
    ctx.lineTo(x2 - headlen * Math.cos(angle + Math.PI / 6), y2 - headlen * Math.sin(angle + Math.PI / 6));
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };

  const wrapText = (
    ctx: CanvasRenderingContext2D,
    text: string,
    x: number,
    y: number,
    maxWidth: number,
    lineHeight: number
  ) => {
    const words = String(text).split(" ");
    let line = "";
    let curY = y;
    for (let n = 0; n < words.length; n++) {
      const testLine = line + words[n] + " ";
      const metrics = ctx.measureText(testLine);
      if (metrics.width > maxWidth && n > 0) {
        ctx.fillText(line, x, curY);
        line = words[n] + " ";
        curY += lineHeight;
      } else {
        line = testLine;
      }
    }
    ctx.fillText(line, x, curY);
  };

  // 4. Redraw Main Canvas
  const redrawMain = useCallback(() => {
    const canvas = mainCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.clearRect(0, 0, VIRTUAL_WIDTH, VIRTUAL_HEIGHT);
    drawThemeBackground(ctx, theme);

    for (const el of elementsRef.current) {
      renderSingleElement(ctx, el);
    }
  }, [theme, drawThemeBackground]);

  useEffect(() => {
    redrawMain();
  }, [theme, redrawMain]);

  // 5. Save to MySQL with Debounce (500ms)
  const saveTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const saveToDatabase = useCallback(() => {
    if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    saveTimeoutRef.current = setTimeout(() => {
      fetch("/api/whiteboard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          meeting_id: meetingId,
          elements: elementsRef.current,
          theme,
          collaborative: collaborative ? 1 : 0,
          is_active: 1,
          user_id: userId,
        }),
      }).catch((e) => console.warn("Failed to persist whiteboard snapshot:", e));
    }, 500);
  }, [meetingId, theme, collaborative, userId]);

  // 6. Action Handlers (Undo, Redo, Clear, Theme, Collab)
  const handleUndo = useCallback(
    (broadcast = true) => {
      if (!elementsRef.current.length) return;
      const popped = elementsRef.current.pop()!;
      redoStackRef.current.push(popped);
      redrawMain();

      if (broadcast) {
        const action: WhiteboardAction = {
          id: `act_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          type: "UNDO",
          sender: userId,
        };
        processedActionIdsRef.current.add(action.id);
        broadcastAction(action);
        saveToDatabase();
      }
    },
    [userId, broadcastAction, redrawMain, saveToDatabase]
  );

  const handleRedo = useCallback(
    (broadcast = true) => {
      if (!redoStackRef.current.length) return;
      const el = redoStackRef.current.pop()!;
      elementsRef.current.push(el);
      redrawMain();

      if (broadcast) {
        const action: WhiteboardAction = {
          id: `act_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          type: "REDO",
          element: el,
          sender: userId,
        };
        processedActionIdsRef.current.add(action.id);
        broadcastAction(action);
        saveToDatabase();
      }
    },
    [userId, broadcastAction, redrawMain, saveToDatabase]
  );

  const handleClear = useCallback(
    (broadcast = true) => {
      elementsRef.current = [];
      redoStackRef.current = [];
      redrawMain();

      if (broadcast) {
        const action: WhiteboardAction = {
          id: `act_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          type: "CLEAR",
          sender: userId,
        };
        processedActionIdsRef.current.add(action.id);
        broadcastAction(action);
        saveToDatabase();
      }
    },
    [userId, broadcastAction, redrawMain, saveToDatabase]
  );

  const handleSetTheme = useCallback(
    (newTheme: BackgroundTheme, broadcast = true) => {
      setThemeState(newTheme);
      if (newTheme === "chalkboard" && strokeColor === "#0F1B2D") {
        setStrokeColor("#FFFFFF");
      } else if (newTheme !== "chalkboard" && strokeColor === "#FFFFFF") {
        setStrokeColor("#0F1B2D");
      }

      if (broadcast && (isHost || collaborative)) {
        const action: WhiteboardAction = {
          id: `act_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          type: "THEME_CHANGE",
          theme: newTheme,
          sender: userId,
        };
        processedActionIdsRef.current.add(action.id);
        broadcastAction(action);
        saveToDatabase();
      }
    },
    [strokeColor, isHost, collaborative, userId, broadcastAction, saveToDatabase]
  );

  const handleToggleCollab = useCallback(() => {
    if (!isHost) return;
    const nextCollab = !collaborative;
    setCollaborativeState(nextCollab);

    const action: WhiteboardAction = {
      id: `act_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      type: "COLLAB_CHANGE",
      collaborative: nextCollab,
      sender: userId,
    };
    processedActionIdsRef.current.add(action.id);
    broadcastAction(action);
    saveToDatabase();
  }, [isHost, collaborative, userId, broadcastAction, saveToDatabase]);

  // 7. Load from MySQL + Register DataChannel Listener
  useEffect(() => {
    // A. Load snapshot from DB
    fetch(`/api/whiteboard?mid=${meetingId}`)
      .then((res) => res.json())
      .then((res) => {
        if (res.success && Array.isArray(res.elements) && res.elements.length > 0) {
          elementsRef.current = res.elements;
          if (res.theme) setThemeState(res.theme);
          if (typeof res.collaborative === "boolean") setCollaborativeState(res.collaborative);
          redrawMain();
        }
      })
      .catch(() => {});

    // B. Register WebRTC DataChannel action receiver
    const unregister = registerActionListener((action: WhiteboardAction) => {
      if (!action || !action.id || processedActionIdsRef.current.has(action.id)) {
        return;
      }
      processedActionIdsRef.current.add(action.id);

      switch (action.type) {
        case "ADD_ELEMENT":
          if (action.element) {
            elementsRef.current.push(action.element);
            redrawMain();
          }
          break;
        case "UNDO":
          handleUndo(false);
          break;
        case "REDO":
          if (action.element) {
            elementsRef.current.push(action.element);
            redrawMain();
          } else {
            handleRedo(false);
          }
          break;
        case "CLEAR":
          handleClear(false);
          break;
        case "THEME_CHANGE":
          if (action.theme) handleSetTheme(action.theme, false);
          break;
        case "COLLAB_CHANGE":
          if (typeof action.collaborative === "boolean") {
            setCollaborativeState(action.collaborative);
          }
          break;
        case "SYNC_REQUEST":
          if (isHost || elementsRef.current.length > 0) {
            broadcastAction({
              id: `sync_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
              type: "SYNC_RESPONSE",
              elements: elementsRef.current,
              theme,
              collaborative,
              sender: userId,
            });
          }
          break;
        case "SYNC_RESPONSE":
          if (Array.isArray(action.elements)) {
            elementsRef.current = action.elements;
            if (action.theme) setThemeState(action.theme);
            if (typeof action.collaborative === "boolean") {
              setCollaborativeState(action.collaborative);
            }
            redrawMain();
          }
          break;
      }
    });

    // Send SYNC_REQUEST after 800ms for late-joiner sync
    const syncTimer = setTimeout(() => {
      broadcastAction({
        id: `req_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        type: "SYNC_REQUEST",
        sender: userId,
      });
    }, 800);

    return () => {
      unregister();
      clearTimeout(syncTimer);
    };
  }, [
    meetingId,
    isHost,
    theme,
    collaborative,
    userId,
    broadcastAction,
    registerActionListener,
    redrawMain,
    handleUndo,
    handleRedo,
    handleClear,
    handleSetTheme,
  ]);

  // Prevent browser scroll / pull-to-refresh on mobile touch drawing (non-passive listener)
  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const preventTouchScroll = (e: TouchEvent) => {
      if (canDraw) {
        e.preventDefault();
      }
    };
    canvas.addEventListener("touchstart", preventTouchScroll, { passive: false });
    canvas.addEventListener("touchmove", preventTouchScroll, { passive: false });
    return () => {
      canvas.removeEventListener("touchstart", preventTouchScroll);
      canvas.removeEventListener("touchmove", preventTouchScroll);
    };
  }, [canDraw]);

  // 8. Pointer Event Handlers (Preview Canvas - Desktop Mouse + Mobile Touch/Stylus)
  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    if (!canDraw) {
      setReadOnlyNotice(true);
      setTimeout(() => setReadOnlyNotice(false), 2500);
      return;
    }
    const canvas = previewCanvasRef.current;
    if (!canvas) return;

    isDrawingRef.current = true;
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // Some mobile Safari / WebViews throw on setPointerCapture for touch pointers
    }

    const pt = getLogicalCoords(e);
    startPointRef.current = pt;

    if (tool === "pen" || tool === "highlighter" || tool === "eraser") {
      currentPathRef.current = [pt];
      if (tool === "pen" || tool === "highlighter") {
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.save();
          ctx.fillStyle = strokeColor;
          ctx.globalAlpha = tool === "highlighter" ? 0.35 : 1.0;
          const r = tool === "highlighter" ? Math.max(8, strokeWidth * 2) : Math.max(2, strokeWidth / 2);
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      } else if (tool === "eraser") {
        eraseAt(pt);
      }
    }
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || !canDraw) return;
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const pt = getLogicalCoords(e);

    if (tool === "pen" || tool === "highlighter") {
      currentPathRef.current.push(pt);
      ctx.clearRect(0, 0, VIRTUAL_WIDTH, VIRTUAL_HEIGHT);
      if (currentPathRef.current.length < 2) return;

      ctx.save();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      if (tool === "highlighter") {
        ctx.globalAlpha = 0.35;
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = Math.max(16, strokeWidth * 4);
      } else {
        ctx.globalAlpha = 1.0;
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = strokeWidth;
      }
      ctx.beginPath();
      ctx.moveTo(currentPathRef.current[0].x, currentPathRef.current[0].y);
      for (let i = 1; i < currentPathRef.current.length; i++) {
        const midX = (currentPathRef.current[i - 1].x + currentPathRef.current[i].x) / 2;
        const midY = (currentPathRef.current[i - 1].y + currentPathRef.current[i].y) / 2;
        ctx.quadraticCurveTo(currentPathRef.current[i - 1].x, currentPathRef.current[i - 1].y, midX, midY);
      }
      ctx.stroke();
      ctx.restore();
    } else if (tool === "eraser") {
      currentPathRef.current.push(pt);
      eraseAt(pt);
      ctx.clearRect(0, 0, VIRTUAL_WIDTH, VIRTUAL_HEIGHT);
      ctx.save();
      ctx.strokeStyle = "rgba(239, 68, 68, 0.8)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 20, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    } else if (["line", "arrow", "rect", "circle", "triangle", "sticky"].includes(tool)) {
      ctx.clearRect(0, 0, VIRTUAL_WIDTH, VIRTUAL_HEIGHT);
      const startPt = startPointRef.current;
      if (!startPt) return;

      ctx.save();
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = strokeWidth;
      ctx.fillStyle = fillColor || "transparent";

      if (tool === "line") {
        ctx.beginPath();
        ctx.moveTo(startPt.x, startPt.y);
        ctx.lineTo(pt.x, pt.y);
        ctx.stroke();
      } else if (tool === "arrow") {
        drawArrow(ctx, startPt.x, startPt.y, pt.x, pt.y, strokeColor, strokeWidth);
      } else if (tool === "rect") {
        const x = Math.min(startPt.x, pt.x);
        const y = Math.min(startPt.y, pt.y);
        const w = Math.abs(pt.x - startPt.x);
        const h = Math.abs(pt.y - startPt.y);
        if (fillColor && fillColor !== "none") ctx.fillRect(x, y, w, h);
        ctx.strokeRect(x, y, w, h);
      } else if (tool === "circle") {
        const cx = (startPt.x + pt.x) / 2;
        const cy = (startPt.y + pt.y) / 2;
        const rx = Math.abs(pt.x - startPt.x) / 2;
        const ry = Math.abs(pt.y - startPt.y) / 2;
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        if (fillColor && fillColor !== "none") ctx.fill();
        ctx.stroke();
      } else if (tool === "triangle") {
        const x = Math.min(startPt.x, pt.x);
        const y = Math.min(startPt.y, pt.y);
        const w = Math.abs(pt.x - startPt.x);
        const h = Math.abs(pt.y - startPt.y);
        ctx.beginPath();
        ctx.moveTo(x + w / 2, y);
        ctx.lineTo(x + w, y + h);
        ctx.lineTo(x, y + h);
        ctx.closePath();
        if (fillColor && fillColor !== "none") ctx.fill();
        ctx.stroke();
      } else if (tool === "sticky") {
        const x = Math.min(startPt.x, pt.x);
        const y = Math.min(startPt.y, pt.y);
        const w = Math.max(180, Math.abs(pt.x - startPt.x));
        const h = Math.max(140, Math.abs(pt.y - startPt.y));
        ctx.fillStyle = fillColor || "#FFE27A";
        ctx.fillRect(x, y, w, h);
        ctx.strokeRect(x, y, w, h);
      }
      ctx.restore();
    }
  };

  const onPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if capture was not set
    }
    const pt = getLogicalCoords(e);
    commitDrawing(pt);

    // Clear preview canvas
    const canvas = previewCanvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext("2d");
      ctx?.clearRect(0, 0, VIRTUAL_WIDTH, VIRTUAL_HEIGHT);
    }
  };

  const commitDrawing = (endPt: Point) => {
    let el: WhiteboardElement | null = null;
    const id = `el_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const startPt = startPointRef.current;

    if (tool === "pen") {
      if (currentPathRef.current.length === 0) return;
      const pts =
        currentPathRef.current.length === 1
          ? [currentPathRef.current[0], { x: currentPathRef.current[0].x + 1, y: currentPathRef.current[0].y + 1 }]
          : currentPathRef.current;
      el = {
        id,
        type: "pen",
        points: pts,
        color: strokeColor,
        width: strokeWidth,
      };
    } else if (tool === "highlighter") {
      if (currentPathRef.current.length === 0) return;
      const pts =
        currentPathRef.current.length === 1
          ? [currentPathRef.current[0], { x: currentPathRef.current[0].x + 1, y: currentPathRef.current[0].y + 1 }]
          : currentPathRef.current;
      el = {
        id,
        type: "highlighter",
        points: pts,
        color: strokeColor,
        width: Math.max(16, strokeWidth * 4),
      };
    } else if (tool === "line") {
      if (!startPt) return;
      el = {
        id,
        type: "line",
        x1: startPt.x,
        y1: startPt.y,
        x2: endPt.x,
        y2: endPt.y,
        color: strokeColor,
        width: strokeWidth,
      };
    } else if (tool === "arrow") {
      if (!startPt) return;
      el = {
        id,
        type: "arrow",
        x1: startPt.x,
        y1: startPt.y,
        x2: endPt.x,
        y2: endPt.y,
        color: strokeColor,
        width: strokeWidth,
      };
    } else if (tool === "rect") {
      if (!startPt) return;
      const x = Math.min(startPt.x, endPt.x);
      const y = Math.min(startPt.y, endPt.y);
      const w = Math.abs(endPt.x - startPt.x);
      const h = Math.abs(endPt.y - startPt.y);
      if (w < 4 && h < 4) return;
      el = {
        id,
        type: "rect",
        x,
        y,
        w,
        h,
        stroke: strokeColor,
        fill: fillColor,
        width: strokeWidth,
      };
    } else if (tool === "circle") {
      if (!startPt) return;
      const cx = (startPt.x + endPt.x) / 2;
      const cy = (startPt.y + endPt.y) / 2;
      const rx = Math.abs(endPt.x - startPt.x) / 2;
      const ry = Math.abs(endPt.y - startPt.y) / 2;
      if (rx < 4 && ry < 4) return;
      el = {
        id,
        type: "circle",
        x: cx,
        y: cy,
        rx,
        ry,
        stroke: strokeColor,
        fill: fillColor,
        width: strokeWidth,
      };
    } else if (tool === "triangle") {
      if (!startPt) return;
      const x = Math.min(startPt.x, endPt.x);
      const y = Math.min(startPt.y, endPt.y);
      const w = Math.abs(endPt.x - startPt.x);
      const h = Math.abs(endPt.y - startPt.y);
      if (w < 4 && h < 4) return;
      el = {
        id,
        type: "triangle",
        x,
        y,
        w,
        h,
        stroke: strokeColor,
        fill: fillColor,
        width: strokeWidth,
      };
    } else if (tool === "sticky") {
      if (!startPt) return;
      const text = prompt("Enter note text:", "Idea");
      if (text === null) return;
      const x = Math.min(startPt.x, endPt.x);
      const y = Math.min(startPt.y, endPt.y);
      const w = Math.max(180, Math.abs(endPt.x - startPt.x));
      const h = Math.max(140, Math.abs(endPt.y - startPt.y));
      el = {
        id,
        type: "sticky",
        x,
        y,
        w,
        h,
        fill: fillColor || "#FFE27A",
        color: "#0F1B2D",
        text: text || "Note",
      };
    }

    if (el) {
      elementsRef.current.push(el);
      redoStackRef.current = [];
      redrawMain();

      const action: WhiteboardAction = {
        id: `act_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        type: "ADD_ELEMENT",
        element: el,
        sender: userId,
      };
      processedActionIdsRef.current.add(action.id);
      broadcastAction(action);
      saveToDatabase();
    }
  };

  const eraseAt = (pt: Point) => {
    const radius = 20;
    const initialLen = elementsRef.current.length;
    elementsRef.current = elementsRef.current.filter((el) => {
      if (el.type === "pen" || el.type === "highlighter") {
        for (const p of el.points) {
          const dx = p.x - pt.x;
          const dy = p.y - pt.y;
          if (dx * dx + dy * dy < radius * radius) return false;
        }
      } else if (el.type === "line" || el.type === "arrow") {
        const midX = (el.x1 + el.x2) / 2;
        const midY = (el.y1 + el.y2) / 2;
        const d1 = (el.x1 - pt.x) ** 2 + (el.y1 - pt.y) ** 2;
        const d2 = (el.x2 - pt.x) ** 2 + (el.y2 - pt.y) ** 2;
        const d3 = (midX - pt.x) ** 2 + (midY - pt.y) ** 2;
        if (Math.min(d1, d2, d3) < radius * radius) return false;
      } else if ("x" in el && "y" in el) {
        const w = (el as any).w || 50;
        const h = (el as any).h || 50;
        if (pt.x >= el.x && pt.x <= el.x + w && pt.y >= el.y && pt.y <= el.y + h) {
          return false;
        }
      }
      return true;
    });

    if (elementsRef.current.length !== initialLen) {
      redrawMain();
      saveToDatabase();
    }
  };

  const handleTextTool = () => {
    const text = prompt("Enter text to place on whiteboard:", "");
    if (!text) return;
    const el: WhiteboardElement = {
      id: `el_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      type: "text",
      x: VIRTUAL_WIDTH / 2 - 100,
      y: VIRTUAL_HEIGHT / 2,
      text,
      color: strokeColor,
      fontSize: 28,
    };
    elementsRef.current.push(el);
    redrawMain();

    const action: WhiteboardAction = {
      id: `act_${Date.now()}`,
      type: "ADD_ELEMENT",
      element: el,
      sender: userId,
    };
    processedActionIdsRef.current.add(action.id);
    broadcastAction(action);
    saveToDatabase();
  };

  // 9. Export PNG
  const handleExportPNG = () => {
    const canvas = mainCanvasRef.current;
    if (!canvas) return;
    const url = canvas.toDataURL("image/png");
    const a = document.createElement("a");
    a.href = url;
    a.download = `whiteboard-${meetingId}-${Date.now()}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  return (
    <div className="wb h-full flex flex-col">
      {/* Whiteboard Header */}
      <div className="wb-head flex items-center justify-between p-3 border-b border-[#2C384A] bg-[#0E1624]">
        <div className="wb-title flex items-center gap-2 font-semibold text-white">
          <svg className="ic ic-sm">
            <use href="#i-pen" />
          </svg>
          <span>Whiteboard</span>
        </div>

        {/* Theme Picker */}
        <div className="wb-theme-picker flex items-center gap-1 bg-[#1A2636] p-1 rounded-lg">
          {(["white", "grid", "ruled", "chalkboard"] as BackgroundTheme[]).map((th) => (
            <button
              key={th}
              type="button"
              className={`wb-theme-btn ${theme === th ? "active" : ""}`}
              onClick={() => handleSetTheme(th)}
            >
              {th === "white" ? "Blank" : th === "grid" ? "Math Grid" : th === "ruled" ? "Ruled Sheet" : "Chalkboard"}
            </button>
          ))}
        </div>

        {/* Collab Badge */}
        <button
          type="button"
          className={`wb-collab-badge ${collaborative ? "collab" : "host-only"}`}
          onClick={handleToggleCollab}
          title={isHost ? "Click to toggle drawing permissions" : "Host drawing permission mode"}
        >
          <span className="dot" />
          {collaborative ? "Everyone can draw" : isHost ? "Host Only (Lecture)" : "Host Only (Read Only)"}
        </button>

        <div className="wb-head-r flex items-center gap-2">
          <button type="button" className="btn btn-ghost btn-sm" onClick={handleExportPNG}>
            <svg className="ic ic-sm">
              <use href="#i-download" />
            </svg>
            <span>Export PNG</span>
          </button>
          <button type="button" className="btn btn-soft btn-sm" onClick={onClose}>
            <svg className="ic ic-sm">
              <use href="#i-x" />
            </svg>
            <span>Close board</span>
          </button>
        </div>
      </div>

      {/* 1600x900 Dual-Layer Canvas Stage */}
      <div className="wb-surface flex-1 flex items-center justify-center p-2 sm:p-4 bg-[#202124] overflow-hidden relative">
        {readOnlyNotice && (
          <div
            style={{
              position: "absolute",
              top: "12px",
              left: "50%",
              transform: "translateX(-50%)",
              background: "rgba(15, 23, 42, 0.92)",
              color: "#fff",
              padding: "6px 14px",
              borderRadius: "20px",
              fontSize: "12px",
              zIndex: 20,
              whiteSpace: "nowrap",
            }}
          >
            Host-only mode is active. Ask the host to enable drawing.
          </div>
        )}
        <div
          className="wb-canvas-stage relative shadow-2xl rounded-lg overflow-hidden"
          style={{ width: "100%", maxHeight: "100%", aspectRatio: "16 / 9" }}
        >
          {/* Bottom Canvas: Committed Elements & Background Theme */}
          <canvas
            id="wbMainCanvas"
            ref={mainCanvasRef}
            width={VIRTUAL_WIDTH}
            height={VIRTUAL_HEIGHT}
            className="absolute inset-0 w-full h-full"
            style={{ pointerEvents: "none" }}
          />

          {/* Top Canvas: 60fps Active Drawing Preview */}
          <canvas
            id="wbPreviewCanvas"
            ref={previewCanvasRef}
            width={VIRTUAL_WIDTH}
            height={VIRTUAL_HEIGHT}
            className="absolute inset-0 w-full h-full cursor-crosshair touch-none"
            style={{ touchAction: "none", userSelect: "none", WebkitUserSelect: "none" }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
          />
        </div>
      </div>

      {/* Bottom Tools Toolbar */}
      <div className="wb-tools">
        <div className="wb-group">
          <button type="button" data-cmd="undo" onClick={() => handleUndo(true)} title="Undo (Ctrl+Z)">
            <svg className="ic">
              <use href="#i-undo" />
            </svg>
          </button>
          <button type="button" data-cmd="redo" onClick={() => handleRedo(true)} title="Redo (Ctrl+Y)">
            <svg className="ic">
              <use href="#i-redo" />
            </svg>
          </button>
        </div>

        <div className="wb-group main">
          <button
            type="button"
            className={tool === "select" ? "active" : ""}
            onClick={() => setTool("select")}
            title="Select"
          >
            <svg className="ic">
              <use href="#i-pin" />
            </svg>
          </button>
          <button
            type="button"
            className={tool === "pen" ? "active" : ""}
            onClick={() => setTool("pen")}
            title="Pen"
          >
            <svg className="ic">
              <use href="#i-pen" />
            </svg>
          </button>
          <button
            type="button"
            className={tool === "highlighter" ? "active" : ""}
            onClick={() => setTool("highlighter")}
            title="Highlighter"
          >
            <svg className="ic">
              <use href="#i-highlighter" />
            </svg>
          </button>
          <button
            type="button"
            className={tool === "eraser" ? "active" : ""}
            onClick={() => setTool("eraser")}
            title="Eraser"
          >
            <svg className="ic">
              <use href="#i-eraser" />
            </svg>
          </button>

          {/* Color swatches & stroke width */}
          {(tool === "pen" || tool === "highlighter") && (
            <div className="wb-ink-opts show flex items-center gap-2 px-2">
              <div className="wb-swatches small flex items-center gap-1">
                {SWATCH_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    className={strokeColor === c ? "on" : ""}
                    style={{ background: c, border: c === "#FFFFFF" ? "1px solid #ccc" : "none" }}
                    onClick={() => setStrokeColor(c)}
                  />
                ))}
              </div>
              <input
                type="range"
                min="1"
                max="24"
                value={strokeWidth}
                onChange={(e) => setStrokeWidth(Number(e.target.value))}
                aria-label="Stroke width"
                style={{ width: "70px" }}
              />
            </div>
          )}
        </div>

        <div className="wb-group relative">
          <div className="shape-wrap relative">
            <button
              type="button"
              data-cmd="shapes"
              onClick={() => setShowShapePop((prev) => !prev)}
              title="Shapes"
            >
              <svg className="ic">
                <use href="#i-shapes" />
              </svg>
            </button>

            {showShapePop && (
              <div className="shape-pop absolute bottom-full mb-2 bg-[#1A2636] p-2 rounded-lg flex gap-1 shadow-lg z-50">
                <button
                  type="button"
                  onClick={() => {
                    setTool("rect");
                    setShowShapePop(false);
                  }}
                  title="Rectangle"
                >
                  <svg className="ic">
                    <use href="#i-shapes" />
                  </svg>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTool("circle");
                    setShowShapePop(false);
                  }}
                  title="Circle"
                >
                  <svg className="ic">
                    <use href="#i-shapes" />
                  </svg>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTool("triangle");
                    setShowShapePop(false);
                  }}
                  title="Triangle"
                >
                  <svg className="ic">
                    <use href="#i-shapes" />
                  </svg>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTool("arrow");
                    setShowShapePop(false);
                  }}
                  title="Arrow"
                >
                  <svg className="ic">
                    <use href="#i-share" />
                  </svg>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTool("sticky");
                    setShowShapePop(false);
                  }}
                  title="Sticky note"
                >
                  <svg className="ic">
                    <use href="#i-file" />
                  </svg>
                </button>
              </div>
            )}
          </div>

          <button type="button" onClick={handleTextTool} title="Text">
            <svg className="ic">
              <use href="#i-type" />
            </svg>
          </button>

          <button
            type="button"
            onClick={() => {
              if (confirm("Clear the entire whiteboard?")) handleClear(true);
            }}
            title="Clear board"
          >
            <svg className="ic">
              <use href="#i-trash" />
            </svg>
          </button>
        </div>
      </div>
    </div>
  );
}

export default WhiteboardCanvas;
