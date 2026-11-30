"use client";

import React from "react";
import Link from "next/link";
import { MeetingRecord } from "@/types/meeting";
import { formatMeetingId, formatTime, formatTimeAdd, copyToClipboard } from "@/lib/utils";

interface MeetingCardListProps {
  meetings: MeetingRecord[];
  isLoading: boolean;
  selectedDate: string;
  onOpenNewDropdown: () => void;
  onShowToast: (msg: string) => void;
}

export default function MeetingCardList({
  meetings,
  isLoading,
  selectedDate,
  onOpenNewDropdown,
  onShowToast,
}: MeetingCardListProps) {
  const todayStr = new Date().toISOString().slice(0, 10);
  const isToday = selectedDate === todayStr;

  if (isLoading) {
    return (
      <div style={{ textAlign: "center", padding: "40px", color: "#64748B", fontSize: "14px" }}>
        Loading meetings…
      </div>
    );
  }

  if (meetings.length === 0) {
    return (
      <div className="gm-empty-state">
        <svg className="gm-empty-illus" viewBox="0 0 320 180" fill="none" xmlns="http://www.w3.org/2000/svg">
          {/* Accent circle */}
          <circle cx="210" cy="40" r="12" fill="#EDE9FE" stroke="#7539FF" strokeWidth="2" />
          {/* Steam curls */}
          <path d="M178 70c-2-8 4-12 0-20M186 68c-2-6 3-10 0-16" stroke="#7539FF" strokeWidth="1.8" strokeLinecap="round" />
          {/* Coffee mug */}
          <path d="M172 88c0 14 11 25 25 25s25-11 25-25H172z" fill="#7539FF" stroke="#090127" strokeWidth="2" />
          <path d="M222 93c4 0 9 2 9 7s-5 7-9 7" stroke="#090127" strokeWidth="2" strokeLinecap="round" />
          {/* Pencil */}
          <polygon points="185,42 191,52 195,113 189,113" fill="#DDD6FE" stroke="#090127" strokeWidth="1.8" />
          <polygon points="189,113 195,113 192,120" fill="#090127" />
          {/* Tablet with camera */}
          <rect x="190" y="80" width="70" height="50" rx="6" transform="rotate(-6 190 80)" fill="#FFFFFF" stroke="#090127" strokeWidth="2" />
          <path d="M216 98l12-8v22l-12-8z" fill="#F5F3FF" stroke="#7539FF" strokeWidth="1.8" strokeLinejoin="round" />
          <rect x="202" y="96" width="14" height="12" rx="2" fill="#F5F3FF" stroke="#7539FF" strokeWidth="1.8" />
          {/* Accent wedge */}
          <path d="M156 86c0-14 8-24 20-24v48c-12 0-20-10-20-24z" fill="#C4B5FD" stroke="#090127" strokeWidth="1.8" />
          {/* Base line */}
          <path d="M140 135h150" stroke="#CBD5E1" strokeWidth="2" strokeLinecap="round" />
        </svg>

        <h2 className="gm-empty-title">
          {isToday ? "No meetings scheduled for today" : "No meetings scheduled for this date"}
        </h2>
        <p className="gm-empty-sub">Schedule a meeting or enjoy the free time</p>
        <button type="button" className="gm-btn-new" onClick={onOpenNewDropdown}>
          <svg>
            <use href="#i-video-plus" />
          </svg>
          <span>New</span>
        </button>
      </div>
    );
  }

  return (
    <div className="gm-meeting-list">
      {meetings.map((m) => {
        const timeFormatted = formatTime(m.meeting_time || m.created_at, m.meeting_date || m.scheduled_date);
        const timeFormattedEnd = formatTimeAdd(m.meeting_time || m.created_at, 45, m.meeting_date || m.scheduled_date);
        const fMid = formatMeetingId(m.meeting_id);
        const shareLink = typeof window !== "undefined"
          ? `${window.location.origin}/join?mid=${m.meeting_id}`
          : `/join?mid=${m.meeting_id}`;

        return (
          <div key={m.meeting_id} className="gm-meeting-card" data-mid={m.meeting_id}>
            <div className="gm-mc-left">
              <div className="gm-mc-time">
                {timeFormatted}
                <small>
                  {timeFormatted} – {timeFormattedEnd}
                </small>
              </div>
              <div className="gm-mc-divider" />
              <div className="gm-mc-info">
                <h3 className="gm-mc-title">{m.title}</h3>
                <div className="gm-mc-meta">
                  <span>
                    Host: <b>{m.host_name}</b>
                  </span>
                  <span>&bull;</span>
                  <span>ID: {fMid}</span>
                  <span>&bull;</span>
                  <span className={`gm-status-pill ${m.status || "active"}`}>
                    {m.status || "active"}
                  </span>
                </div>
              </div>
            </div>

            <div className="gm-mc-actions">
              <button
                type="button"
                className="gm-btn-copy-card"
                title="Copy meeting link"
                onClick={async () => {
                  await copyToClipboard(shareLink);
                  onShowToast("Meeting link copied to clipboard");
                }}
              >
                <svg width="18" height="18">
                  <use href="#i-copy" />
                </svg>
              </button>
              <Link href={`/join?mid=${m.meeting_id}`} className="gm-btn-join-card">
                Join
              </Link>
            </div>
          </div>
        );
      })}
    </div>
  );
}
