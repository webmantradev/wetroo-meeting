"use client";

import React from "react";
import { Clock, FileText, FolderOpen, Search } from "lucide-react";
import {
  formatAmPm,
  formatDayLabel,
  formatDurationShort,
  getInitials,
  getSpeakerColor,
  type LogMeetingSummary,
} from "@/types/meetingLog";
import { ReviewStars } from "@/components/home/MeetingReviewsModal";

export type LogListFilter = "all" | "transcript" | "external" | "reviewed";

interface LogMeetingListProps {
  meetings: LogMeetingSummary[];
  selectedMid: string | null;
  searchQuery: string;
  filter: LogListFilter;
  isLoading: boolean;
  onSearchChange: (q: string) => void;
  onFilterChange: (f: LogListFilter) => void;
  onSelectMeeting: (mid: string) => void;
}

export default function LogMeetingList({
  meetings,
  selectedMid,
  searchQuery,
  filter,
  isLoading,
  onSearchChange,
  onFilterChange,
  onSelectMeeting,
}: LogMeetingListProps) {
  const q = searchQuery.toLowerCase().trim();
  const filtered = meetings
    .filter((m) => {
      if (filter === "transcript") return m.has_transcript;
      if (filter === "external") return m.has_external;
      if (filter === "reviewed") return Number(m.review_count || 0) > 0;
      return true;
    })
    .filter((m) => !q || m.search_blob.includes(q));

  // Group by day label preserving order
  const groups: Array<{ label: string; items: LogMeetingSummary[] }> = [];
  for (const m of filtered) {
    const lbl = formatDayLabel(m.meeting_date);
    const last = groups[groups.length - 1];
    if (last && last.label === lbl) {
      last.items.push(m);
    } else {
      groups.push({ label: lbl, items: [m] });
    }
  }

  return (
    <aside className="mlog-panel">
      <div className="mlog-panel-head">
        <h3>
          Meeting log
          <span className="mlog-badge mlog-c-blue">{filtered.length}</span>
        </h3>
        <div className="mlog-search" style={{ marginTop: 9 }}>
          <Search size={13} className="mlog-search-ic" />
          <input
            type="text"
            className="mlog-input"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search meetings, people, transcripts…"
          />
        </div>
        <div className="mlog-chips">
          {(
            [
              ["all", "All"],
              ["transcript", "With transcript"],
              ["reviewed", "★ Reviewed"],
              ["external", "External"],
            ] as Array<[LogListFilter, string]>
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`mlog-chip ${filter === key ? "active" : ""}`}
              onClick={() => onFilterChange(key)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="mlog-scroll">
        {isLoading ? (
          <div className="mlog-empty">Loading meeting logs…</div>
        ) : groups.length === 0 ? (
          <div className="mlog-empty">
            <FolderOpen size={26} style={{ margin: "0 auto 8px", color: "#cbd5e1" }} />
            No meetings match your filters.
          </div>
        ) : (
          groups.map((grp) => (
            <React.Fragment key={grp.label}>
              <div className="mlog-day">{grp.label}</div>
              {grp.items.map((m) => {
                const isActive = m.meeting_id === selectedMid;
                const avatars =
                  m.participants.length > 0
                    ? m.participants.slice(0, 5).map((p) => p.name)
                    : [m.host_name];
                return (
                  <div
                    key={m.meeting_id}
                    className={`mlog-mtg ${isActive ? "active" : ""}`}
                    onClick={() => onSelectMeeting(m.meeting_id)}
                  >
                    <span className="mlog-mtg-title">{m.title}</span>
                    <div className="mlog-mtg-meta">
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                        <Clock size={11} />
                        {formatAmPm(m.meeting_time)}
                        {m.duration_seconds > 0 ? ` · ${formatDurationShort(m.duration_seconds)}` : ""}
                      </span>
                      {m.has_transcript ? (
                        <span className="mlog-badge mlog-c-green">
                          <FileText size={10} /> Transcript
                        </span>
                      ) : (
                        <span className="mlog-badge mlog-c-muted">No transcript</span>
                      )}
                      {m.has_external && (
                        <span className="mlog-badge mlog-c-amber">External</span>
                      )}
                      {Number(m.review_count || 0) > 0 && Number(m.review_avg || 0) > 0 && (
                        <span
                          className="gm-log-stars"
                          title={`${Number(m.review_avg).toFixed(1).replace(/\.0$/, "")}/5 (${m.review_count} review${Number(m.review_count) === 1 ? "" : "s"})`}
                        >
                          <ReviewStars rating={Number(m.review_avg)} size={11} />
                        </span>
                      )}
                    </div>
                    <div className="mlog-stack">
                      {avatars.map((name, idx) => (
                        <div
                          key={`${m.meeting_id}-av-${idx}`}
                          className="mlog-avatar"
                          style={{ background: getSpeakerColor(name) }}
                          title={name}
                        >
                          {getInitials(name)}
                        </div>
                      ))}
                      {m.participants.length > 5 && (
                        <span style={{ fontSize: 11, color: "#64748b", marginLeft: 6 }}>
                          +{m.participants.length - 5}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </React.Fragment>
          ))
        )}
      </div>
    </aside>
  );
}
