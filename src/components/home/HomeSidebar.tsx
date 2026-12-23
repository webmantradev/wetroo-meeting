"use client";

import React from "react";

export type HomeTab = "meetings" | "previous" | "reviews" | "log";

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

      <button
        type="button"
        className={`gm-nav-item ${activeTab === "reviews" ? "active" : ""}`}
        onClick={() => onSelectTab("reviews")}
        title="Meeting Reviews"
      >
        <div className="gm-nav-pill">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
          </svg>
        </div>
        <span className="gm-nav-label">Reviews</span>
      </button>

      <button
        type="button"
        className={`gm-nav-item ${activeTab === "log" ? "active" : ""}`}
        onClick={() => onSelectTab("log")}
        title="Meeting Log & Transcripts"
      >
        <div className="gm-nav-pill">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
            <polyline points="14 2 14 8 20 8" />
            <line x1="8" y1="13" x2="16" y2="13" />
            <line x1="8" y1="17" x2="13" y2="17" />
          </svg>
        </div>
        <span className="gm-nav-label">Log</span>
      </button>
    </aside>
  );
}
