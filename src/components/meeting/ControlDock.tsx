"use client";

import React, { useState } from "react";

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
  activeTab: "people" | "chat" | "notes";
  onToggleTab: (tab: "people" | "chat" | "notes") => void;
  onSendReaction: (emoji: string) => void;
  onLeaveMeeting: () => void;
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
}: ControlDockProps) {
  const [showReactPop, setShowReactPop] = useState(false);

  const handleEmojiClick = (emoji: string) => {
    onSendReaction(emoji);
    setShowReactPop(false);
  };

  return (
    <nav className="dock" id="dock" aria-label="Meeting controls">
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

        {/* Screen Share Toggle */}
        <div className="d-wrap">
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

        {/* Whiteboard Toggle */}
        <div className="d-wrap">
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

        {/* Reactions Toggle */}
        <div className="d-wrap">
          <button
            type="button"
            className={`d-btn ${showReactPop ? "active" : ""}`}
            id="btnReact"
            data-tip="Reactions"
            onClick={() => setShowReactPop(!showReactPop)}
          >
            <svg className="ic">
              <use href="#i-smile"></use>
            </svg>
          </button>

          {showReactPop && (
            <div className="pop pop-react" id="popReact">
              <div className="quick-row" id="quickRow">
                {["👍", "❤️", "👏", "🎉", "😂", "🔥"].map((em) => (
                  <button key={em} type="button" onClick={() => handleEmojiClick(em)}>
                    {em}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="btn btn-primary btn-block raise"
                id="raiseHand"
                onClick={() => handleEmojiClick("✋")}
              >
                ✋ Raise Hand
              </button>
            </div>
          )}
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
  );
}
