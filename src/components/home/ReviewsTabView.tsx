"use client";

import React, { useEffect, useMemo, useState } from "react";
import type { AuthUser } from "@/lib/auth";
import type { MeetingReviewRecord } from "@/types/meeting";
import { formatMeetingId, formatTime } from "@/lib/utils";
import { ReviewStars } from "@/components/home/MeetingReviewsModal";

export interface ReviewedMeetingGroup {
  meeting_id: string;
  title: string;
  host_name: string;
  status: string;
  meeting_date: string;
  meeting_time: string;
  review_count: number;
  review_avg: number;
  latest_review_at: string;
  reviews: MeetingReviewRecord[];
}

interface ReviewsSummary {
  total_reviews: number;
  total_meetings: number;
  avg_rating: number | null;
}

interface ReviewsTabViewProps {
  user: AuthUser | null;
  isAuthLoading: boolean;
  onOpenLogin: () => void;
  onViewReviews: (meetingId: string, title: string) => void;
}

type RatingFilter = "all" | "5" | "4" | "low";

function formatShortDate(dateStr?: string | null): string {
  if (!dateStr) return "";
  const clean = String(dateStr).slice(0, 10);
  const d = new Date(`${clean}T00:00:00`);
  if (Number.isNaN(d.getTime())) return clean;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export default function ReviewsTabView({
  user,
  isAuthLoading,
  onOpenLogin,
  onViewReviews,
}: ReviewsTabViewProps) {
  const [dataState, setDataState] = useState<{
    loadedUserId: number | null;
    meetings: ReviewedMeetingGroup[];
    summary: ReviewsSummary;
  }>({
    loadedUserId: null,
    meetings: [],
    summary: { total_reviews: 0, total_meetings: 0, avg_rating: null },
  });
  const [ratingFilter, setRatingFilter] = useState<RatingFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");

  const userId = user?.id ?? null;

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;

    fetch("/api/reviews?scope=all", { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => {
        if (cancelled) return;
        if (data.success && Array.isArray(data.meetings)) {
          setDataState({
            loadedUserId: userId,
            meetings: data.meetings,
            summary: data.summary || {
              total_reviews: 0,
              total_meetings: data.meetings.length,
              avg_rating: null,
            },
          });
        } else {
          setDataState({
            loadedUserId: userId,
            meetings: [],
            summary: { total_reviews: 0, total_meetings: 0, avg_rating: null },
          });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setDataState({
            loadedUserId: userId,
            meetings: [],
            summary: { total_reviews: 0, total_meetings: 0, avg_rating: null },
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [userId]);

  const isLoading = isAuthLoading || (Boolean(userId) && dataState.loadedUserId !== userId);
  const meetings = useMemo(
    () => (userId && dataState.loadedUserId === userId ? dataState.meetings : []),
    [userId, dataState.loadedUserId, dataState.meetings]
  );
  const summary =
    userId && dataState.loadedUserId === userId
      ? dataState.summary
      : { total_reviews: 0, total_meetings: 0, avg_rating: null };

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return meetings.filter((m) => {
      if (ratingFilter === "5" && m.review_avg < 4.5) return false;
      if (ratingFilter === "4" && (m.review_avg < 3.5 || m.review_avg >= 4.5)) return false;
      if (ratingFilter === "low" && m.review_avg >= 3.5) return false;
      if (!q) return true;
      const blob = [
        m.title,
        m.host_name,
        m.meeting_id,
        ...m.reviews.map((r) => `${r.reviewer_name || ""} ${r.tags || ""} ${r.comment || ""}`),
      ]
        .join(" ")
        .toLowerCase();
      return blob.includes(q);
    });
  }, [meetings, ratingFilter, searchQuery]);

  return (
    <>
      <div className="gm-date-bar">
        <div className="gm-date-left">
          <span className="gm-date-title">Meeting Reviews</span>
        </div>
        {user && (
          <span style={{ fontSize: 13, color: "#64748B" }}>
            Account: <b style={{ color: "#0F172A" }}>{user.fullname}</b>
          </span>
        )}
      </div>

      {!user && !isAuthLoading ? (
        <div className="gm-meetings-area">
          <div className="gm-empty-state">
            <div className="gm-auth-empty-icon">
              <svg width="26" height="26">
                <use href="#i-shield-check" />
              </svg>
            </div>
            <h2 className="gm-empty-title">Sign in to view meeting reviews</h2>
            <p className="gm-empty-sub">
              Log in with your WetrooCRM account to view post-meeting ratings and participant feedback.
            </p>
            <button type="button" className="gm-btn-new" onClick={onOpenLogin}>
              <span>Sign in with Wetroo</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="gm-meetings-area">
          {/* Summary Stats + Filters */}
          {!isLoading && summary.total_reviews > 0 && (
            <div className="gm-rev-tab-toolbar">
              <div className="gm-rev-kpi-strip">
                <div className="gm-rev-kpi-pill is-gold">
                  <ReviewStars rating={summary.avg_rating || 0} size={14} />
                  <b>{summary.avg_rating !== null ? summary.avg_rating.toFixed(1) : "—"}</b>
                  <span>avg rating</span>
                </div>
                <div className="gm-rev-kpi-pill">
                  <b>{summary.total_reviews}</b>
                  <span>review{summary.total_reviews === 1 ? "" : "s"}</span>
                </div>
                <div className="gm-rev-kpi-pill">
                  <b>{summary.total_meetings}</b>
                  <span>meeting{summary.total_meetings === 1 ? "" : "s"}</span>
                </div>
              </div>

              <div className="gm-rev-filter-row">
                <div className="gm-rev-filter-chips">
                  {(
                    [
                      ["all", "All"],
                      ["5", "5 ★"],
                      ["4", "4 ★"],
                      ["low", "3 ★ & below"],
                    ] as Array<[RatingFilter, string]>
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      className={`gm-rev-filter-chip ${ratingFilter === key ? "active" : ""}`}
                      onClick={() => setRatingFilter(key)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  className="gm-rev-search-input"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search meeting, reviewer, comment…"
                />
              </div>
            </div>
          )}

          {isLoading ? (
            <div style={{ textAlign: "center", padding: "40px", color: "#64748B", fontSize: "14px" }}>
              Loading meeting reviews…
            </div>
          ) : filtered.length === 0 ? (
            <div className="gm-empty-state">
              <h2 className="gm-empty-title">
                {meetings.length === 0 ? "No meeting reviews yet" : "No reviews match your filter"}
              </h2>
              <p className="gm-empty-sub">
                {meetings.length === 0
                  ? "When participants submit ratings after a Wetroo Meet call ends, they will appear here."
                  : "Try clearing the search query or switching the star filter."}
              </p>
            </div>
          ) : (
            <div className="gm-meeting-list">
              {filtered.map((m) => {
                const latest = m.reviews[0];
                const dateLabel = formatShortDate(m.meeting_date || m.latest_review_at);
                const timeFormatted = formatTime(m.meeting_time || m.latest_review_at, m.meeting_date);
                const fMid = formatMeetingId(m.meeting_id);
                const latestTags = String(latest?.tags || "")
                  .split(",")
                  .map((t) => t.trim())
                  .filter(Boolean);
                const latestComment = String(latest?.comment || "").trim();

                return (
                  <div
                    key={m.meeting_id}
                    className="gm-meeting-card gm-rev-meeting-card"
                    onClick={() => onViewReviews(m.meeting_id, m.title)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onViewReviews(m.meeting_id, m.title);
                      }
                    }}
                  >
                    <div className="gm-mc-left" style={{ alignItems: "flex-start" }}>
                      <div className="gm-mc-time">
                        {dateLabel}
                        <small>{timeFormatted}</small>
                      </div>
                      <div className="gm-mc-divider" />
                      <div className="gm-mc-info" style={{ flex: 1, minWidth: 0 }}>
                        <h3 className="gm-mc-title">{m.title}</h3>
                        <div className="gm-mc-meta" style={{ flexWrap: "wrap" }}>
                          <span>
                            Host: <b>{m.host_name}</b>
                          </span>
                          <span>&bull;</span>
                          <span>ID: {fMid}</span>
                          <span>&bull;</span>
                          <span className={`gm-status-pill gm-status-${m.status || "ended"}`}>
                            {m.status || "ended"}
                          </span>
                        </div>

                        {latest && (
                          <div className="gm-rev-card-preview">
                            <span className="gm-rev-preview-who">
                              {latest.reviewer_name || "Guest"}
                              {m.review_count > 1 ? ` +${m.review_count - 1} more` : ""}
                            </span>
                            {latestComment && (
                              <span className="gm-rev-preview-comment">&ldquo;{latestComment}&rdquo;</span>
                            )}
                            {latestTags.length > 0 && (
                              <div className="gm-rev-tags" style={{ marginTop: 4 }}>
                                {latestTags.slice(0, 4).map((tag, idx) => (
                                  <span
                                    key={`${m.meeting_id}-pt-${idx}`}
                                    className={`gm-rev-tag ${latest.rating <= 3 ? "is-issue" : ""}`}
                                  >
                                    {tag}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="gm-mc-actions">
                      <button
                        type="button"
                        className="gm-mc-stars-btn gm-rev-card-stars"
                        onClick={(e) => {
                          e.stopPropagation();
                          onViewReviews(m.meeting_id, m.title);
                        }}
                        title={`${m.review_avg.toFixed(1).replace(/\.0$/, "")}/5 (${m.review_count} review${m.review_count === 1 ? "" : "s"}) — Click to view details`}
                      >
                        <ReviewStars rating={m.review_avg} size={15} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </>
  );
}
