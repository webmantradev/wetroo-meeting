"use client";

import React from "react";

interface MeetingTopBarProps {
  title: string;
  formattedMid: string;
  isLocked: boolean;
  isRecording?: boolean;
  isUploadingRecording?: boolean;
  layout: "gallery" | "speaker";
  onLayoutChange: (l: "gallery" | "speaker") => void;
  isWhiteboardActive: boolean;
  onToggleWhiteboard: () => void;
  isPanelOpen: boolean;
  onTogglePanel: () => void;
  userName: string;
  isHost: boolean;
  onCopyMid: () => void;
}

export function MeetingTopBar({
  title,
  formattedMid,
  isLocked,
  isRecording = false,
  isUploadingRecording = false,
  layout,
  onLayoutChange,
  isWhiteboardActive,
  onToggleWhiteboard,
  isPanelOpen,
  onTogglePanel,
  userName,
  isHost,
  onCopyMid,
}: MeetingTopBarProps) {
  const toggleFullScreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  };

  return (
    <header className="topbar">
      <div className="tb-title">
        <button
          className="mid-chip tip-down"
          id="midChip"
          data-tip="Copy meeting ID"
          onClick={onCopyMid}
        >
          <span id="midText">{formattedMid}</span>
          <svg className="ic ic-xs">
            <use href="#i-copy"></use>
          </svg>
        </button>
        <span className="tb-div"></span>
        <h1 id="mTitle">{title}</h1>
        {isLocked && (
          <span className="lock-chip" id="lockChip">
            <svg className="ic ic-xs">
              <use href="#i-lock"></use>
            </svg>{" "}
            Locked
          </span>
        )}
      </div>

      <div className="tb-right">
        {isRecording && (
          <span className="rec-chip" id="recChip">
            <span className="rec-dot"></span> REC
          </span>
        )}

        {isUploadingRecording && (
          <span
            className="rec-chip"
            style={{
              background: "rgba(117, 57, 255, 0.2)",
              color: "#DDD6FE",
              borderColor: "rgba(117, 57, 255, 0.45)",
            }}
          >
            Saving to Drive…
          </span>
        )}

        <span className="net tip-down" data-tip="LiveKit SFU: Connected">
          <svg className="ic ic-sm">
            <use href="#i-wifi"></use>
          </svg>
        </span>
        <div className="layout-switch" role="group" aria-label="Layout">
          <button
            className={layout === "gallery" ? "active tip-down" : "tip-down"}
            data-tip="Gallery view"
            onClick={() => onLayoutChange("gallery")}
          >
            <svg className="ic ic-sm">
              <use href="#i-grid"></use>
            </svg>
          </button>
          <button
            className={layout === "speaker" ? "active tip-down" : "tip-down"}
            data-tip="Speaker view"
            onClick={() => onLayoutChange("speaker")}
          >
            <svg className="ic ic-sm">
              <use href="#i-speaker"></use>
            </svg>
          </button>
        </div>

        <button
          className={`tb-board ${isWhiteboardActive ? "active" : ""}`}
          id="tbBoard"
          onClick={onToggleWhiteboard}
        >
          <svg className="ic ic-sm">
            <use href="#i-pen"></use>
          </svg>
          <span>{isWhiteboardActive ? "Close board" : "Whiteboard"}</span>
        </button>

        <button
          className="tb-btn tip-down"
          id="fsBtn"
          data-tip="Full screen"
          onClick={toggleFullScreen}
        >
          <svg className="ic ic-sm">
            <use href="#i-max"></use>
          </svg>
        </button>

        <button
          className={`tb-btn tip-down ${isPanelOpen ? "on" : ""}`}
          id="panelBtn"
          data-tip="Toggle side panel"
          onClick={onTogglePanel}
        >
          <svg className="ic ic-sm">
            <use href="#i-panel"></use>
          </svg>
        </button>

        <div className="me-chip">
          <img id="meAvatar" src="/img/avatars/a1.svg" alt="" />
          <span id="meName">{userName || "You"}</span>
          <em id="meRole">{isHost ? "HOST" : "GUEST"}</em>
        </div>
      </div>
    </header>
  );
}
