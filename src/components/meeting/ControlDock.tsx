"use client";

import React, { useState, useEffect, useRef } from "react";
import type { RecordingMode } from "@/hooks/useMeetingRecorder";

interface ControlDockProps {
  isMicOn: boolean;
  onToggleMic: () => void;
  isCameraOn: boolean;
  onToggleCam: () => void;
  isScreenSharing: boolean;
  onToggleScreenShare: () => void;
  isWhiteboardActive: boolean;
  onToggleWhiteboard: () => void;
  participantCount: number;
  unreadChatCount: number;
  isPanelOpen: boolean;
  activeTab: "people" | "chat" | "notes" | "polls";
  onToggleTab: (tab: "people" | "chat" | "notes" | "polls") => void;
  onSendReaction: (emoji: string) => void;
  onLeaveMeeting: () => void;
  isRecording?: boolean;
  isRecordingPaused?: boolean;
  isRecordingUploading?: boolean;
  recordSeconds?: number;
  onStartRecording?: (mode?: RecordingMode) => void;
  onTogglePauseRecording?: () => void;
  onStopRecording?: () => void;
  isHandRaised?: boolean;
  onToggleHand?: () => void;
  layout?: "gallery" | "speaker";
  onToggleLayout?: () => void;
  onOpenInfo?: () => void;
  isLocked?: boolean;
  onToggleLock?: () => void;
  isAiNotesEnabled?: boolean;
  onToggleAiNotes?: () => void;
}

export function ControlDock({
  isMicOn,
  onToggleMic,
  isCameraOn,
  onToggleCam,
  isScreenSharing,
  onToggleScreenShare,
  isWhiteboardActive,
  onToggleWhiteboard,
  participantCount,
  unreadChatCount,
  isPanelOpen,
  activeTab,
  onToggleTab,
  onSendReaction,
  onLeaveMeeting,
  isRecording = false,
  isRecordingPaused = false,
  isRecordingUploading = false,
  recordSeconds = 0,
  onStartRecording,
  onTogglePauseRecording,
  onStopRecording,
  isHandRaised = false,
  onToggleHand,
  layout = "gallery",
  onToggleLayout,
  onOpenInfo,
  isLocked = false,
  onToggleLock,
  isAiNotesEnabled = false,
  onToggleAiNotes,
}: ControlDockProps) {
  const [showReactPop, setShowReactPop] = useState(false);
  const [showRecPop, setShowRecPop] = useState(false);
  const [showMorePop, setShowMorePop] = useState(false);
  const [showMobileRecModes, setShowMobileRecModes] = useState(false);
  const dockRef = useRef<HTMLElement>(null);
  const moreSheetRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      const inDock = dockRef.current && dockRef.current.contains(target);
      const inMoreSheet = moreSheetRef.current && moreSheetRef.current.contains(target);
      if (!inDock && !inMoreSheet) {
        setShowReactPop(false);
        setShowRecPop(false);
        setShowMorePop(false);
        setShowMobileRecModes(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setShowReactPop(false);
        setShowRecPop(false);
        setShowMorePop(false);
        setShowMobileRecModes(false);
      }
    };
    document.addEventListener("click", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("click", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m < 10 ? "0" : ""}${m}:${s < 10 ? "0" : ""}${s}`;
  };

  const handleEmojiClick = (emoji: string) => {
    onSendReaction(emoji);
    setShowReactPop(false);
    setShowMorePop(false);
    setShowMobileRecModes(false);
  };

  const closeMoreMenu = () => {
    setShowMorePop(false);
    setShowMobileRecModes(false);
  };

  const hasActiveOverflow =
    isRecording ||
    isAiNotesEnabled ||
    isScreenSharing ||
    isWhiteboardActive ||
    isHandRaised ||
    (isPanelOpen && activeTab === "polls");

  const recordingModes = [
    {
      mode: "audio" as RecordingMode,
      title: "Voice Call (Audio only)",
      desc: "All participants' voices · No screen share",
      icon: "#i-mic",
    },
    {
      mode: "video" as RecordingMode,
      title: "Video Call (Video + Audio)",
      desc: "Meeting cameras & voices · No screen share",
      icon: "#i-video",
    },
    {
      mode: "screen" as RecordingMode,
      title: "Screen Recording",
      desc: "Capture tab, window, or full screen",
      icon: "#i-monitor",
    },
  ] as const;

  return (
    <>
      <nav className="dock" id="dock" ref={dockRef} aria-label="Meeting controls">
        {/* Recording Pill on Left */}
        {isRecording && (
          <div
            className={`dock-rec ${isRecordingPaused ? "paused" : ""}`}
            id="dockRec"
          >
            <span className="rec-dot"></span>
            <span className="rec-time" id="recTime">
              {formatTime(recordSeconds)}
            </span>
            <button
              type="button"
              className="d-mini"
              id="recPause"
              data-tip={isRecordingPaused ? "Resume recording" : "Pause recording"}
              onClick={onTogglePauseRecording}
            >
              <svg className="ic ic-sm">
                <use href={isRecordingPaused ? "#i-play" : "#i-pause"}></use>
              </svg>
            </button>
            <button
              type="button"
              className="d-mini"
              id="recStop"
              data-tip="Stop recording"
              onClick={onStopRecording}
            >
              <svg className="ic ic-sm">
                <use href="#i-stop"></use>
              </svg>
            </button>
          </div>
        )}

        <div className="dock-main">
          {/* Camera Toggle */}
          <button
            type="button"
            className={`d-btn ${!isCameraOn ? "off" : ""}`}
            id="btnCam"
            data-tip={isCameraOn ? "Turn camera off (V)" : "Turn camera on (V)"}
            onClick={onToggleCam}
          >
            <svg className="ic">
              <use href={`#i-${isCameraOn ? "video" : "video-off"}`}></use>
            </svg>
          </button>

          {/* Mic Toggle */}
          <button
            type="button"
            className={`d-btn ${!isMicOn ? "off" : ""}`}
            id="btnMic"
            data-tip={isMicOn ? "Mute (M)" : "Unmute (M)"}
            onClick={onToggleMic}
          >
            <svg className="ic">
              <use href={`#i-${isMicOn ? "mic" : "mic-off"}`}></use>
            </svg>
          </button>

          {/* Screen Share Toggle (Desktop main bar, Mobile 3-dot menu) */}
          <div className="d-wrap dock-desktop-only">
            <button
              type="button"
              className={`d-btn ${isScreenSharing ? "active" : ""}`}
              id="btnShare"
              data-tip={isScreenSharing ? "Stop sharing screen" : "Share screen"}
              onClick={onToggleScreenShare}
            >
              <svg className="ic">
                <use href="#i-monitor"></use>
              </svg>
            </button>
          </div>

          {/* Whiteboard Toggle (Desktop main bar, Mobile 3-dot menu) */}
          <div className="d-wrap dock-desktop-only">
            <button
              type="button"
              className={`d-btn ${isWhiteboardActive ? "active" : ""}`}
              id="btnBoard"
              data-tip={isWhiteboardActive ? "Close whiteboard (W)" : "Whiteboard (W)"}
              onClick={onToggleWhiteboard}
            >
              <svg className="ic">
                <use href="#i-pen"></use>
              </svg>
            </button>
          </div>

          {/* Participants Panel Toggle */}
          <button
            type="button"
            className={`d-btn ${isPanelOpen && activeTab === "people" ? "active" : ""}`}
            id="btnPeople"
            data-tip="Participants"
            onClick={() => onToggleTab("people")}
          >
            <svg className="ic">
              <use href="#i-users"></use>
            </svg>
            <span className="badge" id="peopleCount">
              {participantCount}
            </span>
          </button>

          {/* Chat Panel Toggle */}
          <button
            type="button"
            className={`d-btn ${isPanelOpen && activeTab === "chat" ? "active" : ""}`}
            id="btnChat"
            data-tip="Chat"
            onClick={() => onToggleTab("chat")}
          >
            <svg className="ic">
              <use href="#i-chat"></use>
            </svg>
            {unreadChatCount > 0 && (
              <span className="badge dot" id="chatBadge">
                {unreadChatCount}
              </span>
            )}
          </button>

          {/* Record Meeting Toggle + Mode Picker (Desktop main bar, Mobile 3-dot menu) */}
          {onStartRecording && (
            <div className="d-wrap dock-desktop-only" style={{ position: "relative" }}>
              <button
                type="button"
                className={`d-btn ${isRecording || showRecPop ? "active" : ""}`}
                id="btnRec"
                disabled={isRecordingUploading}
                data-tip={
                  isRecordingUploading
                    ? "Saving recording to Google Drive…"
                    : isRecording
                      ? "Stop recording & save to Google Drive"
                      : "Record meeting"
                }
                onClick={(e) => {
                  e.stopPropagation();
                  if (isRecording) {
                    setShowRecPop(false);
                    onStopRecording?.();
                  } else {
                    setShowReactPop(false);
                    setShowRecPop((prev) => !prev);
                  }
                }}
                style={
                  isRecording
                    ? { background: "#EF4444", color: "#FFFFFF", boxShadow: "0 0 0 3px rgba(239, 68, 68, 0.35)" }
                    : undefined
                }
              >
                <svg className="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="12" cy="12" r="9" />
                  <circle cx="12" cy="12" r="4" fill={isRecording ? "#FFFFFF" : "#EF4444"} stroke="none" />
                </svg>
              </button>

              {showRecPop && !isRecording && (
                <div
                  className="pop"
                  onClick={(e) => e.stopPropagation()}
                  style={{
                    position: "absolute",
                    bottom: "calc(100% + 14px)",
                    left: "50%",
                    transform: "translateX(-50%)",
                    width: 296,
                    maxWidth: "calc(100vw - 24px)",
                    boxSizing: "border-box",
                    background: "#FFFFFF",
                    border: "1px solid #E2E8F0",
                    borderRadius: 14,
                    padding: "10px 10px 8px",
                    boxShadow: "0 14px 36px rgba(15, 23, 42, 0.24)",
                    zIndex: 60,
                    display: "flex",
                    flexDirection: "column",
                    gap: 4,
                    color: "#0F172A",
                    whiteSpace: "normal",
                  }}
                >
                  <div
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      color: "#64748B",
                      padding: "2px 8px 6px",
                      textTransform: "uppercase",
                      letterSpacing: "0.06em",
                      borderBottom: "1px solid #F1F5F9",
                      marginBottom: 4,
                    }}
                  >
                    Choose recording mode
                  </div>
                  {recordingModes.map((item) => (
                    <button
                      key={item.mode}
                      type="button"
                      onClick={() => {
                        setShowRecPop(false);
                        onStartRecording(item.mode);
                      }}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 12,
                        width: "100%",
                        boxSizing: "border-box",
                        textAlign: "left",
                        padding: "9px 10px",
                        borderRadius: 10,
                        border: "none",
                        background: "transparent",
                        cursor: "pointer",
                        color: "#0F172A",
                        whiteSpace: "normal",
                        transition: "background 0.15s ease",
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.background = "#F5F3FF")}
                      onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                    >
                      <span
                        style={{
                          width: 34,
                          height: 34,
                          borderRadius: 9,
                          background: "#F3E8FF",
                          color: "#6C2BD9",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          flexShrink: 0,
                        }}
                      >
                        <svg className="ic" style={{ width: 17, height: 17 }}>
                          <use href={item.icon}></use>
                        </svg>
                      </span>
                      <span
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          gap: 2,
                          minWidth: 0,
                          flex: 1,
                          whiteSpace: "normal",
                        }}
                      >
                        <span
                          style={{
                            fontSize: 13,
                            fontWeight: 600,
                            lineHeight: 1.25,
                            color: "#0F172A",
                          }}
                        >
                          {item.title}
                        </span>
                        <span
                          style={{
                            fontSize: 11.5,
                            color: "#64748B",
                            lineHeight: 1.35,
                            overflowWrap: "break-word",
                          }}
                        >
                          {item.desc}
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* AI Note Taker Toggle (Desktop main bar, Mobile 3-dot menu) */}
          {onToggleAiNotes && (
            <button
              type="button"
              className={`d-btn dock-desktop-only ${isAiNotesEnabled ? "active" : ""}`}
              id="btnAiNotes"
              data-tip={isAiNotesEnabled ? "AI Note Taker ON (click to pause)" : "Enable AI Note Taker"}
              onClick={onToggleAiNotes}
              style={
                isAiNotesEnabled
                  ? { background: "#7539FF", color: "#FFFFFF", boxShadow: "0 0 0 3px rgba(117, 57, 255, 0.35)" }
                  : undefined
              }
            >
              <svg className="ic">
                <use href="#i-sparkle-mic"></use>
              </svg>
            </button>
          )}

          {/* Polls Panel Toggle (Desktop main bar, Mobile 3-dot menu) */}
          <button
            type="button"
            className={`d-btn dock-desktop-only ${isPanelOpen && activeTab === "polls" ? "active" : ""}`}
            id="btnPolls"
            data-tip="Polls"
            onClick={() => onToggleTab("polls")}
          >
            <svg className="ic">
              <use href="#i-poll"></use>
            </svg>
          </button>

          {/* Reactions Toggle (Desktop main bar, Mobile 3-dot menu) */}
          <div className="d-wrap dock-desktop-only">
            <button
              type="button"
              className={`d-btn ${showReactPop ? "active" : ""}`}
              id="btnReact"
              data-tip="Reactions"
              onClick={(e) => {
                e.stopPropagation();
                setShowRecPop(false);
                setShowReactPop(!showReactPop);
              }}
            >
              <svg className="ic">
                <use href="#i-smile"></use>
              </svg>
            </button>

            {showReactPop && (
              <div className="pop pop-react" id="popReact" onClick={(e) => e.stopPropagation()}>
                <div className="quick-row" id="quickRow">
                  {["😀", "❤️", "👍", "🎉", "😂", "🔥"].map((em) => (
                    <button key={em} type="button" onClick={() => handleEmojiClick(em)}>
                      {em}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className={`btn btn-primary btn-block raise ${isHandRaised ? "on" : ""}`}
                  id="raiseHand"
                  onClick={() => {
                    if (onToggleHand) onToggleHand();
                    else handleEmojiClick("✋");
                    setShowReactPop(false);
                  }}
                >
                  {isHandRaised ? "✋ Lower Hand" : "✋ Raise Hand"}
                </button>
              </div>
            )}
          </div>

          {/* Mobile-only 3-Dot More Options Button */}
          <div className="d-wrap dock-mobile-only">
            <button
              type="button"
              className={`d-btn ${showMorePop ? "active" : ""}`}
              id="btnMore"
              aria-label="More options"
              aria-expanded={showMorePop}
              onClick={(e) => {
                e.stopPropagation();
                setShowMobileRecModes(false);
                setShowMorePop((prev) => !prev);
              }}
            >
              <svg className="ic">
                <use href="#i-more-v"></use>
              </svg>
              {hasActiveOverflow && (
                <span
                  className={`more-status-dot ${isRecording ? "rec" : ""}`}
                  aria-hidden="true"
                />
              )}
            </button>
          </div>

          {/* Leave Meeting Button */}
          <button
            type="button"
            className="d-btn end"
            id="btnEnd"
            data-tip="Leave meeting"
            onClick={onLeaveMeeting}
          >
            <svg className="ic">
              <use href="#i-phone-off"></use>
            </svg>
          </button>
        </div>
      </nav>

      {/* Mobile-only 3-Dot Overflow Sheet */}
      {showMorePop && (
        <div
          className="mobile-more-backdrop dock-mobile-only"
          onClick={closeMoreMenu}
        >
          <div
            className="mobile-more-sheet"
            ref={moreSheetRef}
            role="dialog"
            aria-label="More meeting controls"
            onClick={(e) => e.stopPropagation()}
          >
            {showMobileRecModes && onStartRecording && !isRecording ? (
              <div className="mm-rec-picker">
                <div className="mm-header">
                  <button
                    type="button"
                    className="mm-icon-btn"
                    aria-label="Back"
                    onClick={() => setShowMobileRecModes(false)}
                  >
                    <svg className="ic ic-sm">
                      <use href="#i-chev-l"></use>
                    </svg>
                  </button>
                  <span className="mm-title">Choose recording mode</span>
                  <button
                    type="button"
                    className="mm-icon-btn"
                    aria-label="Close"
                    onClick={closeMoreMenu}
                  >
                    <svg className="ic ic-sm">
                      <use href="#i-x"></use>
                    </svg>
                  </button>
                </div>

                <div className="mm-rec-list">
                  {recordingModes.map((item) => (
                    <button
                      key={item.mode}
                      type="button"
                      className="mm-rec-option"
                      onClick={() => {
                        closeMoreMenu();
                        onStartRecording(item.mode);
                      }}
                    >
                      <span className="mm-rec-icon">
                        <svg className="ic">
                          <use href={item.icon}></use>
                        </svg>
                      </span>
                      <span className="mm-rec-text">
                        <strong>{item.title}</strong>
                        <small>{item.desc}</small>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <>
                {/* Live Recording Controls Banner (Mobile) */}
                {isRecording && (
                  <div className={`mm-rec-banner ${isRecordingPaused ? "paused" : ""}`}>
                    <div className="mm-rec-info">
                      <span className="rec-dot"></span>
                      <span>
                        {isRecordingPaused ? "PAUSED" : "REC"} · {formatTime(recordSeconds)}
                      </span>
                    </div>
                    <div className="mm-rec-actions">
                      <button
                        type="button"
                        className="d-mini"
                        aria-label={isRecordingPaused ? "Resume recording" : "Pause recording"}
                        onClick={onTogglePauseRecording}
                      >
                        <svg className="ic ic-sm">
                          <use href={isRecordingPaused ? "#i-play" : "#i-pause"}></use>
                        </svg>
                      </button>
                      <button
                        type="button"
                        className="d-mini mm-rec-stop"
                        aria-label="Stop recording"
                        onClick={() => {
                          onStopRecording?.();
                          closeMoreMenu();
                        }}
                      >
                        <svg className="ic ic-sm">
                          <use href="#i-stop"></use>
                        </svg>
                      </button>
                    </div>
                  </div>
                )}

                {/* Quick Reactions Row */}
                <div className="mm-reactions" aria-label="Send reaction">
                  {["😀", "❤️", "👍", "🎉", "😂", "🔥"].map((em) => (
                    <button
                      key={em}
                      type="button"
                      className="mm-emoji-btn"
                      onClick={() => handleEmojiClick(em)}
                    >
                      {em}
                    </button>
                  ))}
                </div>

                {/* Overflow Actions Grid */}
                <div className="mm-grid">
                  <button
                    type="button"
                    className={`mm-item ${isScreenSharing ? "active" : ""}`}
                    onClick={() => {
                      closeMoreMenu();
                      onToggleScreenShare();
                    }}
                  >
                    <svg className="ic">
                      <use href="#i-monitor"></use>
                    </svg>
                    <span>{isScreenSharing ? "Stop share" : "Share screen"}</span>
                  </button>

                  <button
                    type="button"
                    className={`mm-item ${isWhiteboardActive ? "active" : ""}`}
                    onClick={() => {
                      closeMoreMenu();
                      onToggleWhiteboard();
                    }}
                  >
                    <svg className="ic">
                      <use href="#i-pen"></use>
                    </svg>
                    <span>{isWhiteboardActive ? "Close board" : "Whiteboard"}</span>
                  </button>

                  {onStartRecording && (
                    <button
                      type="button"
                      className={`mm-item ${isRecording ? "danger" : ""}`}
                      disabled={isRecordingUploading}
                      onClick={() => {
                        if (isRecording) {
                          onStopRecording?.();
                          closeMoreMenu();
                        } else {
                          setShowMobileRecModes(true);
                        }
                      }}
                    >
                      <svg className="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <circle cx="12" cy="12" r="9" />
                        <circle cx="12" cy="12" r="4" fill={isRecording ? "#FFFFFF" : "#EF4444"} stroke="none" />
                      </svg>
                      <span>
                        {isRecordingUploading
                          ? "Saving…"
                          : isRecording
                            ? "Stop rec"
                            : "Record"}
                      </span>
                    </button>
                  )}

                  {onToggleAiNotes && (
                    <button
                      type="button"
                      className={`mm-item ${isAiNotesEnabled ? "active" : ""}`}
                      onClick={() => {
                        closeMoreMenu();
                        onToggleAiNotes();
                      }}
                    >
                      <svg className="ic">
                        <use href="#i-sparkle-mic"></use>
                      </svg>
                      <span>{isAiNotesEnabled ? "AI Notes ON" : "AI Notes"}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    className={`mm-item ${isPanelOpen && activeTab === "polls" ? "active" : ""}`}
                    onClick={() => {
                      closeMoreMenu();
                      onToggleTab("polls");
                    }}
                  >
                    <svg className="ic">
                      <use href="#i-poll"></use>
                    </svg>
                    <span>Polls</span>
                  </button>

                  <button
                    type="button"
                    className={`mm-item ${isHandRaised ? "warn" : ""}`}
                    onClick={() => {
                      if (onToggleHand) onToggleHand();
                      else handleEmojiClick("✋");
                      closeMoreMenu();
                    }}
                  >
                    <span className="mm-hand-glyph" aria-hidden="true">✋</span>
                    <span>{isHandRaised ? "Lower hand" : "Raise hand"}</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
