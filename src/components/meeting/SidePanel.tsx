"use client";

import React from "react";

interface SidePanelProps {
  isOpen: boolean;
  onClose: () => void;
  activeTab: "people" | "chat" | "notes" | "polls";
  onChangeTab: (tab: "people" | "chat" | "notes" | "polls") => void;
  meetingTitle: string;
  participantCount: number;
  unreadChatCount?: number;
  children: React.ReactNode;
}

export function SidePanel({
  isOpen,
  onClose,
  activeTab,
  onChangeTab,
  meetingTitle,
  participantCount,
  unreadChatCount = 0,
  children,
}: SidePanelProps) {
  return (
    <aside className={`side ${!isOpen ? "closed" : ""}`} id="side" aria-label="Meeting panel">
      <div className="side-h">
        <h2 id="sideTitle">{meetingTitle}</h2>
        <button
          type="button"
          className="icon-btn"
          id="sideClose"
          aria-label="Close panel"
          onClick={onClose}
        >
          <svg className="ic">
            <use href="#i-x"></use>
          </svg>
        </button>
      </div>

      <div className="tabs" role="tablist">
        <button
          type="button"
          className={activeTab === "people" ? "active" : ""}
          onClick={() => onChangeTab("people")}
        >
          Participants <span className="count" id="tabCount">{participantCount}</span>
        </button>
        <button
          type="button"
          className={activeTab === "chat" ? "active" : ""}
          onClick={() => onChangeTab("chat")}
        >
          Chat{" "}
          {unreadChatCount > 0 && (
            <span className="count" id="chatTabCount">
              {unreadChatCount}
            </span>
          )}
        </button>
        <button
          type="button"
          className={activeTab === "notes" ? "active" : ""}
          onClick={() => onChangeTab("notes")}
        >
          Notes
        </button>
        <button
          type="button"
          className={activeTab === "polls" ? "active" : ""}
          onClick={() => onChangeTab("polls")}
        >
          Polls
        </button>
      </div>

      {children}
    </aside>
  );
}
