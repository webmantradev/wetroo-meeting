"use client";

import React, { useState } from "react";
import Link from "next/link";
import type { AiNotesData, TranscriptSegment } from "@/hooks/useAiNoteTaker";

interface MeetingEndedViewProps {
  mid: string;
  formattedMid: string;
  title: string;
  userName: string;
  aiNotes?: AiNotesData | null;
  transcript?: TranscriptSegment[];
  isGeneratingNotes?: boolean;
  onRejoin: () => void;
}

const RATING_LABELS: Record<number, string> = {
  1: "Very poor",
  2: "Poor",
  3: "Okay",
  4: "Good",
  5: "Excellent",
};

const POSITIVE_TAGS = [
  "Crystal clear audio",
  "Smooth video",
  "Great whiteboard",
  "Easy to use",
  "Stable connection",
];

const ISSUE_TAGS = [
  "Audio issues",
  "Video lag",
  "Connection drop",
  "Echo or noise",
  "Whiteboard lag",
];

export default function MeetingEndedView({
  mid,
  formattedMid,
  title,
  userName,
  aiNotes,
  transcript = [],
  isGeneratingNotes = false,
  onRejoin,
}: MeetingEndedViewProps) {
  const [rating, setRating] = useState<number>(0);
  const [hoverRating, setHoverRating] = useState<number>(0);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [comment, setComment] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeRating = hoverRating || rating;
  const availableTags = rating > 0 && rating <= 3 ? ISSUE_TAGS : POSITIVE_TAGS;

  const toggleTag = (tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const handleSelectRating = (value: number) => {
    setRating(value);
    setSelectedTags([]);
    setError(null);
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (rating < 1) return;
    setIsSubmitting(true);
    setError(null);

    try {
      const res = await fetch("/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          meeting_id: mid,
          reviewer_name: userName,
          rating,
          tags: selectedTags,
          comment: comment.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.error || "Could not submit your feedback.");
        return;
      }
      setSubmitted(true);
    } catch {
      setError("Network error while saving feedback.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="gm-ended-page">
      <header className="gm-header">
        <Link className="gm-brand" href="/">
          <div className="gm-brand-logo">
            <img
              src="/img/wetroo-logo.png"
              alt="Wetroo Meet"
              width={36}
              height={36}
              style={{ objectFit: "contain", borderRadius: "8px" }}
            />
          </div>
          <span className="gm-brand-title">Wetroo Meet</span>
        </Link>
      </header>

      <main className="gm-ended-main">
        <h1 className="gm-ended-title">You left the meeting</h1>
        <p className="gm-ended-sub">
          {title} &middot; <span>{formattedMid}</span>
        </p>

        <div className="gm-ended-actions">
          <button type="button" className="gm-ended-rejoin" onClick={onRejoin}>
            Rejoin
          </button>
          <Link href="/" className="gm-btn-join-card gm-ended-home">
            Return to home screen
          </Link>
        </div>

        {/* Google Meet–style Review Capture Card */}
        <div className="gm-review-card">
          {submitted ? (
            <div className="gm-review-thanks">
              <div className="gm-review-check">✓</div>
              <h3>Thank you for your feedback!</h3>
              <p>Your {rating}-star rating helps us make Wetroo Meet even better.</p>
            </div>
          ) : (
            <form onSubmit={handleSubmitReview}>
              <h2 className="gm-review-title">How was the audio and video?</h2>

              <div className="gm-stars-row" role="radiogroup" aria-label="Meeting rating">
                {[1, 2, 3, 4, 5].map((star) => {
                  const filled = star <= activeRating;
                  return (
                    <button
                      key={star}
                      type="button"
                      className={`gm-star-btn ${filled ? "filled" : ""}`}
                      onMouseEnter={() => setHoverRating(star)}
                      onMouseLeave={() => setHoverRating(0)}
                      onClick={() => handleSelectRating(star)}
                      aria-label={`${star} star${star > 1 ? "s" : ""} - ${RATING_LABELS[star]}`}
                    >
                      <svg width="32" height="32" viewBox="0 0 24 24" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                        <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
                      </svg>
                    </button>
                  );
                })}
              </div>

              <div className="gm-stars-caption">
                <span>Very bad</span>
                <b className="gm-stars-selected">
                  {activeRating ? RATING_LABELS[activeRating] : "Tap a star to rate"}
                </b>
                <span>Very good</span>
              </div>

              {rating > 0 && (
                <div className="gm-review-details">
                  <div className="gm-review-tags">
                    {availableTags.map((tag) => {
                      const active = selectedTags.includes(tag);
                      return (
                        <button
                          key={tag}
                          type="button"
                          className={`gm-review-tag ${active ? "active" : ""}`}
                          onClick={() => toggleTag(tag)}
                        >
                          {tag}
                        </button>
                      );
                    })}
                  </div>

                  <textarea
                    className="gm-review-textarea"
                    rows={3}
                    placeholder="Share additional feedback (optional)…"
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    disabled={isSubmitting}
                  />

                  {error && <div className="gm-auth-error">{error}</div>}

                  <div className="gm-review-submit-row">
                    <button
                      type="submit"
                      className="gm-btn-new"
                      disabled={isSubmitting}
                    >
                      {isSubmitting ? "Submitting…" : "Submit feedback"}
                    </button>
                  </div>
                </div>
              )}
            </form>
          )}
        </div>

        {/* Saved AI Notes & Transcript Card (shown when AI Note Taker captured content) */}
        {(isGeneratingNotes || aiNotes?.summary || transcript.length > 0) && (
          <div className="gm-review-card" style={{ textAlign: "left" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
              <h2 className="gm-review-title" style={{ margin: 0 }}>
                ✨ AI Meeting Notes &amp; Transcript
              </h2>
              <span className="gm-plan-badge paid">Saved to DB</span>
            </div>

            {isGeneratingNotes ? (
              <p style={{ margin: 0, fontSize: 13, color: "#64748B" }}>
                Generating AI summary from your meeting transcript…
              </p>
            ) : (
              <>
                {aiNotes?.summary && (
                  <div style={{ marginBottom: 12 }}>
                    <b style={{ fontSize: 11.5, textTransform: "uppercase", color: "#7539FF" }}>Summary</b>
                    <p style={{ margin: "4px 0 0", fontSize: 13, color: "#334155", lineHeight: 1.55 }}>
                      {aiNotes.summary}
                    </p>
                  </div>
                )}

                {aiNotes?.action_items && aiNotes.action_items.length > 0 && (
                  <div style={{ marginBottom: 12 }}>
                    <b style={{ fontSize: 11.5, textTransform: "uppercase", color: "#059669" }}>Action Items</b>
                    <ul style={{ margin: "4px 0 0", paddingLeft: 18, fontSize: 13, color: "#334155", lineHeight: 1.5 }}>
                      {aiNotes.action_items.map((a, i) => (
                        <li key={i}>{a}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {transcript.length > 0 && (
                  <details style={{ marginTop: 8 }}>
                    <summary style={{ cursor: "pointer", fontSize: 12.5, fontWeight: 600, color: "#7539FF" }}>
                      View full transcript ({transcript.length} segments)
                    </summary>
                    <div
                      style={{
                        marginTop: 8,
                        maxHeight: 180,
                        overflowY: "auto",
                        background: "#F8FAFC",
                        border: "1px solid #E2E8F0",
                        borderRadius: 10,
                        padding: "10px 12px",
                        fontSize: 12.5,
                        lineHeight: 1.55,
                        color: "#334155",
                      }}
                    >
                      {transcript.map((seg) => (
                        <div key={seg.id} style={{ marginBottom: 6 }}>
                          <b style={{ color: "#7539FF" }}>{seg.speaker_name}:</b> {seg.text}
                        </div>
                      ))}
                    </div>
                  </details>
                )}
              </>
            )}
          </div>
        )}

        <div className="gm-ended-safety">
          <div className="gm-safety-shield" style={{ width: 32, height: 32 }}>
            <svg width="16" height="16">
              <use href="#i-shield-check" />
            </svg>
          </div>
          <div>
            <b>Your meeting is safe</b>
            <span>No one can join a meeting unless invited or admitted by the host</span>
          </div>
        </div>
      </main>
    </div>
  );
}
