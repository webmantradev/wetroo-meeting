"use client";

import React from "react";

interface MeetingReadyCardProps {
  isOpen: boolean;
  onClose: () => void;
  joinUrl: string;
  onCopyInfo: () => void;
}

export function MeetingReadyCard({
  isOpen,
  onClose,
  joinUrl,
  onCopyInfo,
}: MeetingReadyCardProps) {
  if (!isOpen) return null;

  return (
    <div className="meeting-ready-card" id="meetingReadyCard">
      <div className="mrc-head">
        <h3>Your meeting&apos;s ready</h3>
        <button
          type="button"
          className="mrc-close"
          id="btnMrcClose"
          title="Close"
          aria-label="Close dialog"
          onClick={onClose}
        >
          <svg className="ic">
            <use href="#i-x"></use>
          </svg>
        </button>
      </div>
      <p className="mrc-sub">Share this meeting link with others you want in the meeting</p>
      <button type="button" className="mrc-copy-btn" id="btnMrcCopy" onClick={onCopyInfo}>
        <svg className="ic ic-sm">
          <use href="#i-copy"></use>
        </svg>
        <span>Copy joining info</span>
      </button>
      <div className="mrc-link-row">
        <span className="mrc-link-text" id="mrcLinkText">
          {joinUrl}
        </span>
        <button
          type="button"
          className="mrc-mini-copy"
          id="btnMrcMiniCopy"
          title="Copy link"
          onClick={onCopyInfo}
        >
          <svg className="ic ic-xs">
            <use href="#i-copy"></use>
          </svg>
        </button>
      </div>
      <div className="mrc-foot">
        <small>People who use this meeting link must get your permission before they can join.</small>
      </div>
    </div>
  );
}
