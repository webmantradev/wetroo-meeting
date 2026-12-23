"use client";

import React from "react";
import { RefreshCw, Sparkles, User } from "lucide-react";
import {
  formatIsoTimeAmPm,
  formatMmSs,
  getInitials,
  getSpeakerColor,
  type LogMeetingDetail,
} from "@/types/meetingLog";
import { ReviewStars } from "@/components/home/MeetingReviewsModal";

interface LogInsightsPanelProps {
  detail: LogMeetingDetail | null;
  isGenerating: boolean;
  onToggleActionItem: (index: number, done: boolean) => void;
  onGenerateInsights: () => void;
}

function TalkTimeDoughnut({
  items,
}: {
  items: Array<{ speaker: string; seconds: number; color: string }>;
}) {
  const total = items.reduce((s, x) => s + x.seconds, 0);
  if (total <= 0) return null;

  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <svg width="112" height="112" viewBox="0 0 112 112" style={{ display: "block", margin: "0 auto" }}>
      <circle cx="56" cy="56" r={radius} fill="none" stroke="#eef0f5" strokeWidth="14" />
      {items.map((item) => {
        const fraction = item.seconds / total;
        const dash = fraction * circumference;
        const currentOffset = offset;
        offset += dash;
        return (
          <circle
            key={item.speaker}
            cx="56"
            cy="56"
            r={radius}
            fill="none"
            stroke={item.color}
            strokeWidth="14"
            strokeDasharray={`${Math.max(0, dash - 1.5)} ${circumference}`}
            strokeDashoffset={-currentOffset}
            transform="rotate(-90 56 56)"
          >
            <title>{`${item.speaker}: ${formatMmSs(item.seconds)} spoken`}</title>
          </circle>
        );
      })}
      <text
        x="56"
        y="53"
        textAnchor="middle"
        fontSize="12"
        fontWeight="700"
        fill="#0f172a"
      >
        {formatMmSs(total)}
      </text>
      <text x="56" y="67" textAnchor="middle" fontSize="9.5" fill="#64748b">
        spoken
      </text>
    </svg>
  );
}

export default function LogInsightsPanel({
  detail,
  isGenerating,
  onToggleActionItem,
  onGenerateInsights,
}: LogInsightsPanelProps) {
  if (!detail) {
    return (
      <aside className="mlog-panel">
        <div className="mlog-panel-head">
          <h3>
            AI insights
            <span className="mlog-badge mlog-c-violet">
              <Sparkles size={11} /> AI
            </span>
          </h3>
        </div>
        <div className="mlog-empty">Select a meeting to view AI insights.</div>
      </aside>
    );
  }

  const { meeting, participants, transcript, talk_time, ai_notes, reviews = [] } = detail;
  const reviewCount = reviews.length;
  const avgReviewRating =
    reviewCount > 0
      ? Math.round(
          (reviews.reduce((sum, r) => sum + Number(r.rating || 0), 0) / reviewCount) * 10
        ) / 10
      : 0;
  const hasTranscript = transcript.length > 0;
  const hasAiSummary = Boolean(ai_notes?.summary?.trim());

  const decisionsList =
    ai_notes?.decisions && ai_notes.decisions.length > 0
      ? ai_notes.decisions
      : ai_notes?.key_points || [];
  const decisionsTitle =
    ai_notes?.decisions && ai_notes.decisions.length > 0 ? "Key decisions" : "Key points";

  const actionItems = ai_notes?.action_items || [];
  const openActions = actionItems.filter((a) => !a.done).length;

  const totalTalk = talk_time.reduce((s, t) => s + t.seconds, 0);
  const talkWithColors = talk_time.map((t) => ({
    ...t,
    color: getSpeakerColor(t.speaker),
  }));

  return (
    <aside className="mlog-panel">
      <div className="mlog-panel-head">
        <h3>
          AI insights
          <span className="mlog-badge mlog-c-violet">
            <Sparkles size={11} /> Generated from transcript
          </span>
        </h3>
      </div>

      <div className="mlog-scroll">
        {!hasTranscript && !hasAiSummary ? (
          <div className="mlog-sec">
            <div className="mlog-empty" style={{ padding: "22px 10px" }}>
              <Sparkles size={24} style={{ margin: "0 auto 8px", color: "#c4b5fd" }} />
              AI summary, action items, and talk-time need a transcript.
            </div>
          </div>
        ) : (
          <>
            {/* Summary */}
            <div className="mlog-sec">
              <h4>
                Summary
                {hasTranscript && (
                  <button
                    type="button"
                    className="mlog-btn"
                    style={{ padding: "3px 8px", fontSize: 11 }}
                    onClick={onGenerateInsights}
                    disabled={isGenerating}
                    title="Generate or refresh AI insights from transcript"
                  >
                    <RefreshCw size={11} className={isGenerating ? "animate-spin" : ""} />
                    {isGenerating ? "Generating…" : hasAiSummary ? "Refresh" : "Generate"}
                  </button>
                )}
              </h4>
              {hasAiSummary ? (
                <p className="mlog-summary">{ai_notes?.summary}</p>
              ) : (
                <p className="mlog-summary" style={{ color: "#64748b" }}>
                  Transcript captured, but AI insights haven&apos;t been generated yet. Click{" "}
                  <b>Generate</b> above to extract summary, decisions, action items, topics, and
                  sentiment.
                </p>
              )}
            </div>

            {/* Decisions / Key Points */}
            {decisionsList.length > 0 && (
              <div className="mlog-sec">
                <h4>
                  {decisionsTitle} <small>{decisionsList.length}</small>
                </h4>
                <ul className="mlog-bul">
                  {decisionsList.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* Action Items */}
            {actionItems.length > 0 && (
              <div className="mlog-sec">
                <h4>
                  Action items
                  <small>
                    {openActions} open of {actionItems.length}
                  </small>
                </h4>
                {actionItems.map((act, idx) => (
                  <label key={idx} className={`mlog-act ${act.done ? "done" : ""}`}>
                    <input
                      type="checkbox"
                      checked={act.done}
                      onChange={(e) => onToggleActionItem(idx, e.target.checked)}
                    />
                    <span>
                      <span className="mlog-act-txt">{act.text}</span>
                      {(act.owner || act.due) && (
                        <small>
                          <User size={10} style={{ display: "inline", marginRight: 3 }} />
                          {act.owner || "Unassigned"}
                          {act.due ? ` · due ${act.due}` : ""}
                        </small>
                      )}
                    </span>
                  </label>
                ))}
              </div>
            )}

            {/* Talk Time */}
            {talkWithColors.length > 0 && totalTalk > 0 && (
              <div className="mlog-sec">
                <h4>
                  Talk time <small>Estimated from transcript</small>
                </h4>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "112px 1fr",
                    gap: 12,
                    alignItems: "center",
                  }}
                >
                  <TalkTimeDoughnut items={talkWithColors} />
                  <div>
                    {talkWithColors.slice(0, 6).map((t) => {
                      const pct = Math.round((t.seconds / totalTalk) * 100);
                      return (
                        <div key={t.speaker} style={{ fontSize: 12, marginBottom: 6 }}>
                          <div style={{ display: "flex", justifyContent: "space-between", gap: 6 }}>
                            <span
                              style={{
                                whiteSpace: "nowrap",
                                overflow: "hidden",
                                textOverflow: "ellipsis",
                              }}
                            >
                              {t.speaker}
                            </span>
                            <b>{pct}%</b>
                          </div>
                          <div className="mlog-bar">
                            <span style={{ width: `${pct}%`, background: t.color }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* Sentiment */}
            {ai_notes?.sentiment && (
              <div className="mlog-sec">
                <h4>
                  Sentiment <small>Share of transcript</small>
                </h4>
                <div className="mlog-bar" style={{ height: 9, display: "flex" }}>
                  <span style={{ width: `${ai_notes.sentiment.pos}%`, background: "#34a853" }} />
                  <span style={{ width: `${ai_notes.sentiment.neu}%`, background: "#cbd5e1" }} />
                  <span style={{ width: `${ai_notes.sentiment.neg}%`, background: "#ea4335" }} />
                </div>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontSize: 11.5,
                    color: "#64748b",
                    marginTop: 6,
                  }}
                >
                  <span>Positive {ai_notes.sentiment.pos}%</span>
                  <span>Neutral {ai_notes.sentiment.neu}%</span>
                  <span>Concern {ai_notes.sentiment.neg}%</span>
                </div>
              </div>
            )}

            {/* Topics */}
            {ai_notes?.topics && ai_notes.topics.length > 0 && (
              <div className="mlog-sec">
                <h4>Topics</h4>
                <div className="mlog-topics">
                  {ai_notes.topics.map((topic, idx) => (
                    <span key={idx}>{topic}</span>
                  ))}
                </div>
              </div>
            )}
          </>
        )}

        {/* Meeting Reviews (shown only when reviews exist) */}
        {reviewCount > 0 && (
          <div className="mlog-sec">
            <h4>
              Meeting reviews
              <small style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                <ReviewStars rating={avgReviewRating} size={11} />
                <span>
                  {avgReviewRating.toFixed(1)} ({reviewCount})
                </span>
              </small>
            </h4>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {reviews.map((rev) => {
                const rt = Math.max(1, Math.min(5, Number(rev.rating) || 0));
                const tagList = String(rev.tags || "")
                  .split(",")
                  .map((t) => t.trim())
                  .filter(Boolean);
                const commentText = String(rev.comment || "").trim();
                return (
                  <div key={rev.id} className="gm-rev-item" style={{ padding: "10px 11px" }}>
                    <div className="gm-rev-item-head" style={{ marginBottom: 4 }}>
                      <div className="gm-rev-who">
                        <span
                          className="mlog-avatar"
                          style={{
                            width: 24,
                            height: 24,
                            fontSize: 10,
                            background: getSpeakerColor(rev.reviewer_name || "Guest"),
                          }}
                        >
                          {getInitials(rev.reviewer_name || "Guest")}
                        </span>
                        <b style={{ fontSize: 12.5, color: "#0F172A" }}>
                          {rev.reviewer_name || "Guest"}
                        </b>
                      </div>
                      <ReviewStars rating={rt} size={11.5} />
                    </div>
                    {tagList.length > 0 && (
                      <div className="gm-rev-tags" style={{ marginTop: 4 }}>
                        {tagList.map((tag, idx) => (
                          <span
                            key={`${rev.id}-lt-${idx}`}
                            className={`gm-rev-tag ${rt <= 3 ? "is-issue" : ""}`}
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    )}
                    {commentText && (
                      <p className="gm-rev-comment" style={{ fontSize: 12, marginTop: 6 }}>
                        {commentText}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Participants */}
        <div className="mlog-sec">
          <h4>
            Participants <small>{participants.length || 1} attended</small>
          </h4>
          {participants.length > 0 ? (
            participants.map((p) => {
              const joined = formatIsoTimeAmPm(p.joined_at);
              const left = formatIsoTimeAmPm(p.last_seen);
              const subParts = [
                p.email || (p.role === "host" ? "Meeting host" : "Participant"),
                joined ? `joined ${joined}` : "",
                left && left !== joined ? `left ${left}` : "",
              ].filter(Boolean);
              return (
                <div key={`${p.user_id}-${p.name}`} className="mlog-ppl">
                  <div
                    className="mlog-avatar"
                    style={{ background: getSpeakerColor(p.name) }}
                  >
                    {getInitials(p.name)}
                  </div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                      <b>{p.name}</b>
                      {p.role === "host" && <span className="mlog-badge mlog-c-blue">Host</span>}
                      {p.role === "guest" && <span className="mlog-badge mlog-c-amber">Guest</span>}
                    </div>
                    <small>{subParts.join(" · ")}</small>
                  </div>
                </div>
              );
            })
          ) : (
            <div className="mlog-ppl">
              <div
                className="mlog-avatar"
                style={{ background: getSpeakerColor(meeting.host_name) }}
              >
                {getInitials(meeting.host_name)}
              </div>
              <div style={{ minWidth: 0, flex: 1 }}>
                <b>{meeting.host_name}</b> <span className="mlog-badge mlog-c-blue">Host</span>
                <small>Meeting organizer</small>
              </div>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
