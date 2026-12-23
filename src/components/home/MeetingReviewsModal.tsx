"use client";

import React, { useEffect, useId, useState } from "react";
import type { MeetingReviewRecord } from "@/types/meeting";
import { formatMeetingId } from "@/lib/utils";

const RATING_LABELS: Record<number, string> = {
  1: "Very poor",
  2: "Poor",
  3: "Okay",
  4: "Good",
  5: "Excellent",
};

const ISSUE_TAGS = new Set([
  "audio issues",
  "video lag",
  "connection drop",
  "echo or noise",
  "whiteboard lag",
]);

export function ReviewStars({
  rating,
  size = 14,
}: {
  rating: number;
  size?: number;
}) {
  const uid = useId();
  const val = Math.max(0, Math.min(5, Number(rating) || 0));

  return (
    <span className="gm-stars-inline" aria-hidden="true">
      {[1, 2, 3, 4, 5].map((star) => {
        const isFull = val >= star - 0.25;
        const isHalf = !isFull && val >= star - 0.75;
        const gradId = `${uid}-half-${star}`;
        return (
          <svg
            key={star}
            width={size}
            height={size}
            viewBox="0 0 24 24"
            fill={isFull ? "#F59E0B" : isHalf ? `url(#${gradId})` : "none"}
            stroke={isFull || isHalf ? "#F59E0B" : "#CBD5E1"}
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            {isHalf && (
              <defs>
                <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="50%" stopColor="#F59E0B" />
                  <stop offset="50%" stopColor="transparent" />
                </linearGradient>
              </defs>
            )}
            <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
          </svg>
        );
      })}
    </span>
  );
}

function getInitials(name?: string | null): string {
  const parts = String(name || "G")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!parts.length) return "G";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function formatReviewDate(dt?: string | null): string {
  if (!dt) return "";
  const d = new Date(String(dt).replace(" ", "T"));
  if (Number.isNaN(d.getTime())) return String(dt);
  return d.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

interface MeetingReviewsModalProps {
  meetingId: string | null;
  meetingTitle: string;
  onClose: () => void;
}

export default function MeetingReviewsModal({
  meetingId,
  meetingTitle,
  onClose,
}: MeetingReviewsModalProps) {
  const [state, setState] = useState<{
    loadedMid: string | null;
    reviews: MeetingReviewRecord[];
    avgRating: number | null;
    error: string | null;
  }>({
    loadedMid: null,
    reviews: [],
    avgRating: null,
    error: null,
  });

  useEffect(() => {
    if (!meetingId) return;
    let cancelled = false;

    fetch(`/api/reviews?mid=${encodeURIComponent(meetingId)}`, { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => {
        if (cancelled) return;
        if (data.success && Array.isArray(data.reviews)) {
          const list: MeetingReviewRecord[] = data.reviews;
          let avg: number | null = null;
          if (typeof data.avg_rating === "number") {
            avg = data.avg_rating;
          } else if (list.length > 0) {
            const sum = list.reduce((acc, r) => acc + Number(r.rating || 0), 0);
            avg = Math.round((sum / list.length) * 10) / 10;
          }
          setState({ loadedMid: meetingId, reviews: list, avgRating: avg, error: null });
        } else {
          setState({
            loadedMid: meetingId,
            reviews: [],
            avgRating: null,
            error: data.error || "Unable to load reviews.",
          });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setState({
            loadedMid: meetingId,
            reviews: [],
            avgRating: null,
            error: "Network error while loading reviews.",
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [meetingId]);

  const loading = Boolean(meetingId) && state.loadedMid !== meetingId;
  const reviews = state.loadedMid === meetingId ? state.reviews : [];
  const avgRating = state.loadedMid === meetingId ? state.avgRating : null;
  const error = state.loadedMid === meetingId ? state.error : null;

  useEffect(() => {
    if (!meetingId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [meetingId, onClose]);

  if (!meetingId) return null;

  return (
    <div className="gm-modal-overlay" onClick={onClose}>
      <div
        className="gm-modal-card gm-rev-modal-card"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Meeting reviews"
      >
        <button
          type="button"
          className="gm-modal-close"
          onClick={onClose}
          aria-label="Close modal"
        >
          <svg width="18" height="18">
            <use href="#i-x" />
          </svg>
        </button>

        <h3 className="gm-modal-title" style={{ marginBottom: 4 }}>
          Meeting Reviews
        </h3>
        <p className="gm-modal-sub" style={{ marginBottom: 14 }}>
          {meetingTitle} &middot; <span>{formatMeetingId(meetingId)}</span>
        </p>

        <div className="scroll gm-rev-scroll">
          {loading ? (
            <div className="gm-rev-empty">Loading reviews…</div>
          ) : error ? (
            <div className="gm-rev-empty">{error}</div>
          ) : reviews.length === 0 ? (
            <div className="gm-rev-empty">No reviews submitted for this meeting yet.</div>
          ) : (
            <>
              {avgRating !== null && (
                <div className="gm-rev-summary">
                  <div className="gm-rev-summary-left">
                    <span className="gm-rev-avg">{avgRating.toFixed(1)}</span>
                    <div>
                      <ReviewStars rating={avgRating} size={16} />
                      <div className="gm-rev-avg-sub">Average rating</div>
                    </div>
                  </div>
                  <span className="gm-rev-count-pill">
                    {reviews.length} review{reviews.length === 1 ? "" : "s"}
                  </span>
                </div>
              )}

              <div className="gm-rev-list">
                {reviews.map((rev) => {
                  const rt = Math.max(1, Math.min(5, Number(rev.rating) || 0));
                  const tags = String(rev.tags || "")
                    .split(",")
                    .map((t) => t.trim())
                    .filter(Boolean);
                  const commentText = String(rev.comment || "").trim();

                  return (
                    <div key={rev.id} className="gm-rev-item">
                      <div className="gm-rev-item-head">
                        <div className="gm-rev-who">
                          <span className="gm-rev-avatar">{getInitials(rev.reviewer_name)}</span>
                          <div style={{ minWidth: 0 }}>
                            <div className="gm-rev-name">{rev.reviewer_name || "Guest"}</div>
                            {rev.created_at && (
                              <span className="gm-rev-date">{formatReviewDate(rev.created_at)}</span>
                            )}
                          </div>
                        </div>
                        <div className="gm-rev-item-rating">
                          <ReviewStars rating={rt} size={13} />
                          <span className="gm-rev-label">{RATING_LABELS[rt] || ""}</span>
                        </div>
                      </div>

                      {tags.length > 0 && (
                        <div className="gm-rev-tags">
                          {tags.map((tag, idx) => {
                            const isIssue = rt <= 3 || ISSUE_TAGS.has(tag.toLowerCase());
                            return (
                              <span
                                key={`${rev.id}-t-${idx}`}
                                className={`gm-rev-tag ${isIssue ? "is-issue" : ""}`}
                              >
                                {tag}
                              </span>
                            );
                          })}
                        </div>
                      )}

                      {commentText && <p className="gm-rev-comment">{commentText}</p>}
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
