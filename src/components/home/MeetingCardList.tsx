"use client";

import React from "react";
import Link from "next/link";
import { MeetingRecord } from "@/types/meeting";
import { formatMeetingId, formatTime, formatTimeAdd, copyToClipboard, normalizeMeetingId } from "@/lib/utils";
import { ReviewStars } from "@/components/home/MeetingReviewsModal";

interface MeetingCardListProps {
  meetings: MeetingRecord[];
  isLoading: boolean;
  selectedDate: string;
  isAuthenticated: boolean;
  isPreviousView?: boolean;
  userName?: string;
  onOpenNewDropdown: () => void;
  onOpenLogin: () => void;
  onViewAiNotes?: (meeting: MeetingRecord) => void;
  onViewReviews?: (meeting: MeetingRecord) => void;
  onShowToast: (msg: string) => void;
}

function formatShortDate(dateStr?: string | null): string {
  if (!dateStr) return "";
  const clean = String(dateStr).slice(0, 10);
  const d = new Date(`${clean}T00:00:00`);
  if (Number.isNaN(d.getTime())) return clean;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export default function MeetingCardList({
  meetings,
  isLoading,
  selectedDate,
  isAuthenticated,
  isPreviousView = false,
  userName,
  onOpenNewDropdown,
  onOpenLogin,
  onViewAiNotes,
  onViewReviews,
  onShowToast,
}: MeetingCardListProps) {
  const todayStr = new Date().toISOString().slice(0, 10);
  const isToday = selectedDate === todayStr;

  if (!isAuthenticated) {
    return (
      <div className="gm-empty-state">
        <div className="gm-auth-empty-icon">
          <svg width="26" height="26">
            <use href="#i-shield-check" />
          </svg>
        </div>
        <h2 className="gm-empty-title">Sign in to view your Wetroo meetings</h2>
        <p className="gm-empty-sub">
          Log in with your WetrooCRM account to see your scheduled &amp; previous meetings or create a new meeting.
        </p>
        <button type="button" className="gm-btn-new" onClick={onOpenLogin}>
          <span>Sign in with Wetroo</span>
        </button>
      </div>
    );
  }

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
          <circle cx="210" cy="40" r="12" fill="#EDE9FE" stroke="#7539FF" strokeWidth="2" />
          <path d="M178 70c-2-8 4-12 0-20M186 68c-2-6 3-10 0-16" stroke="#7539FF" strokeWidth="1.8" strokeLinecap="round" />
          <path d="M172 88c0 14 11 25 25 25s25-11 25-25H172z" fill="#7539FF" stroke="#090127" strokeWidth="2" />
          <path d="M222 93c4 0 9 2 9 7s-5 7-9 7" stroke="#090127" strokeWidth="2" strokeLinecap="round" />
          <polygon points="185,42 191,52 195,113 189,113" fill="#DDD6FE" stroke="#090127" strokeWidth="1.8" />
          <polygon points="189,113 195,113 192,120" fill="#090127" />
          <rect x="190" y="80" width="70" height="50" rx="6" transform="rotate(-6 190 80)" fill="#FFFFFF" stroke="#090127" strokeWidth="2" />
          <path d="M216 98l12-8v22l-12-8z" fill="#F5F3FF" stroke="#7539FF" strokeWidth="1.8" strokeLinejoin="round" />
          <rect x="202" y="96" width="14" height="12" rx="2" fill="#F5F3FF" stroke="#7539FF" strokeWidth="1.8" />
          <path d="M156 86c0-14 8-24 20-24v48c-12 0-20-10-20-24z" fill="#C4B5FD" stroke="#090127" strokeWidth="1.8" />
          <path d="M140 135h150" stroke="#CBD5E1" strokeWidth="2" strokeLinecap="round" />
        </svg>

        <h2 className="gm-empty-title">
          {isPreviousView
            ? "No previous meetings yet"
            : isToday
              ? "No meetings scheduled for today"
              : "No meetings scheduled for this date"}
        </h2>
        <p className="gm-empty-sub">
          {isPreviousView
            ? "Meetings you create or host under this Wetroo account will appear here."
            : "Schedule a meeting or enjoy the free time"}
        </p>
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
        const dateLabel = formatShortDate(m.meeting_date || m.scheduled_date || m.created_at);
        const fMid = formatMeetingId(m.meeting_id);
        const shareLink =
          typeof window !== "undefined"
            ? `${window.location.origin}/${m.meeting_id}`
            : `/${m.meeting_id}`;
        const joinHref = `/meeting/${m.meeting_id}?role=host&title=${encodeURIComponent(m.title)}&name=${encodeURIComponent(userName || m.host_name || "Host")}`;

        return (
          <div key={m.meeting_id} className="gm-meeting-card" data-mid={m.meeting_id}>
            <div className="gm-mc-left">
              <div className="gm-mc-time">
                {isPreviousView && dateLabel ? dateLabel : timeFormatted}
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
                  <span className={`gm-status-pill gm-status-${m.status || "active"}`}>
                    {m.status || "active"}
                  </span>
                  {Number(m.review_count || 0) > 0 && Number(m.review_avg || 0) > 0 && onViewReviews && (
                    <button
                      type="button"
                      className="gm-mc-stars-btn"
                      onClick={() => onViewReviews(m)}
                      title={`${Number(m.review_avg).toFixed(1).replace(/\.0$/, "")}/5 (${m.review_count} review${Number(m.review_count) === 1 ? "" : "s"}) — Click to view reviews`}
                      aria-label={`View ${m.review_count} meeting review${Number(m.review_count) === 1 ? "" : "s"}`}
                    >
                      <ReviewStars rating={Number(m.review_avg)} size={13} />
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="gm-mc-actions">
              {Boolean(m.has_ai_notes) && onViewAiNotes && (
                <button
                  type="button"
                  className="gm-safety-btn"
                  style={{ padding: "7px 12px", fontSize: 12.5 }}
                  onClick={() => onViewAiNotes(m)}
                  title="View saved AI notes and transcript"
                >
                  ✨ Notes
                </button>
              )}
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
              <Link
                href={joinHref}
                className="gm-btn-join-card"
                onClick={() => {
                  if (typeof window !== "undefined") {
                    sessionStorage.removeItem(`wetroo_left_${normalizeMeetingId(m.meeting_id)}`);
                    sessionStorage.removeItem(`wetroo_left_${m.meeting_id}`);
                  }
                }}
              >
                {m.status === "ended" ? "Rejoin" : "Join"}
              </Link>
            </div>
          </div>
        );
      })}
    </div>
  );
}
