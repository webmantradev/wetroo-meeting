"use client";

import React, { useState } from "react";

export default function SafetyBanner() {
  const [showLearnMore, setShowLearnMore] = useState(false);

  return (
    <>
      <div className="gm-safety-banner">
        <div className="gm-safety-left">
          <div className="gm-safety-shield">
            <svg width="20" height="20">
              <use href="#i-shield-check" />
            </svg>
          </div>
          <div className="gm-safety-text">
            <b>Your meeting is safe</b>
            <span>No one can join a meeting unless invited or admitted by the host</span>
          </div>
        </div>
        <button type="button" className="gm-safety-btn" onClick={() => setShowLearnMore(true)}>
          Learn more
        </button>
      </div>

      {showLearnMore && (
        <div className="gm-modal-overlay">
          <div className="gm-modal-card">
            <button
              type="button"
              className="gm-modal-close"
              onClick={() => setShowLearnMore(false)}
              aria-label="Close modal"
            >
              <svg width="20" height="20">
                <use href="#i-x" />
              </svg>
            </button>
            <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 12 }}>
              <div className="gm-safety-shield">
                <svg width="20" height="20">
                  <use href="#i-shield-check" />
                </svg>
              </div>
              <h3 className="gm-modal-title" style={{ margin: 0 }}>
                Meeting security & privacy
              </h3>
            </div>
            <p className="gm-modal-sub" style={{ marginBottom: 14 }}>
              Wetroo Meeting uses robust end-to-end encryption for video, audio, and live
              collaborative whiteboards.
            </p>
            <ul style={{ fontSize: "13.5px", color: "#4B5563", lineHeight: 1.65, paddingLeft: 20, margin: "0 0 20px" }}>
              <li>
                <b>Access Control:</b> Meetings can be locked by the host at any time.
              </li>
              <li>
                <b>Data Channels:</b> Whiteboard vector sync and chat are securely routed via WebRTC DataChannels.
              </li>
              <li>
                <b>Privacy:</b> No uninvited guest can access your meeting without admission.
              </li>
            </ul>
            <div style={{ textAlign: "right" }}>
              <button
                type="button"
                className="gm-btn-join-card"
                style={{ padding: "8px 24px" }}
                onClick={() => setShowLearnMore(false)}
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
