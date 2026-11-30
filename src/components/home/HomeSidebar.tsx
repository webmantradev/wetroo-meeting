"use client";

import React from "react";

export type HomeTab = "meetings" | "previous";

interface HomeSidebarProps {
  activeTab: HomeTab;
  onSelectTab: (tab: HomeTab) => void;
}

export default function HomeSidebar({ activeTab, onSelectTab }: HomeSidebarProps) {
  return (
    <aside className="gm-sidebar">
      <button
        type="button"
        className={`gm-nav-item ${activeTab === "meetings" ? "active" : ""}`}
        onClick={() => onSelectTab("meetings")}
        title="Scheduled Meetings"
      >
        <div className="gm-nav-pill">
          <svg width="20" height="20">
            <use href="#i-calendar" />
          </svg>
        </div>
        <span className="gm-nav-label">Meetings</span>
      </button>

      <button
        type="button"
        className={`gm-nav-item ${activeTab === "previous" ? "active" : ""}`}
        onClick={() => onSelectTab("previous")}
        title="Previous Meetings"
      >
        <div className="gm-nav-pill">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="9" />
            <polyline points="12 7 12 12 15.5 14" />
          </svg>
        </div>
        <span className="gm-nav-label">Previous</span>
      </button>
    </aside>
  );
}
