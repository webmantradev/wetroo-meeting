"use client";

import React from "react";

export default function HomeSidebar() {
  return (
    <aside className="gm-sidebar">
      {/* Meetings Tab (Calls option omitted as requested) */}
      <div className="gm-nav-item active" title="Meetings">
        <div className="gm-nav-pill">
          <svg width="20" height="20">
            <use href="#i-calendar" />
          </svg>
        </div>
        <span className="gm-nav-label">Meetings</span>
      </div>
    </aside>
  );
}
