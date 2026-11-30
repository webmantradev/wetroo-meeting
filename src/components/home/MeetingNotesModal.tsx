"use client";

import React, { useEffect, useState } from "react";
import { copyToClipboard } from "@/lib/utils";
import type { AiNotesData, TranscriptSegment } from "@/hooks/useAiNoteTaker";

interface MeetingNotesModalProps {
  meetingId: string | null;
  meetingTitle: string;
  onClose: () => void;
  onShowToast: (msg: string) => void;
}

export default function MeetingNotesModal({
  meetingId,
  meetingTitle,
  onClose,
  onShowToast,
}: MeetingNotesModalProps) {
  const [loading, setLoading] = useState(false);
  const [aiNotes, setAiNotes] = useState<AiNotesData | null>(null);
  const [transcript, setTranscript] = useState<TranscriptSegment[]>([]);
  const [tab, setTab] = useState<"notes" | "transcript">("notes");

  useEffect(() => {
    if (!meetingId) return;
    setLoading(true);
    setAiNotes(null);
    setTranscript([]);
    setTab("notes");

    fetch(`/api/ai-notes?mid=${encodeURIComponent(meetingId)}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((data) => {
        if (data.success) {
          setAiNotes(data.ai_notes || null);
          setTranscript(Array.isArray(data.transcript) ? data.transcript : []);
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [meetingId]);

  if (!meetingId) return null;

  const handleCopyAll = async () => {
    const parts: string[] = [];
    if (aiNotes?.summary) parts.push(`Summary:\n${aiNotes.summary}`);
    if (aiNotes?.key_points?.length) {
      parts.push(`Key Points:\n- ${aiNotes.key_points.join("\n- ")}`);
    }
    if (aiNotes?.action_items?.length) {
      parts.push(`Action Items:\n- ${aiNotes.action_items.join("\n- ")}`);
    }
    if (transcript.length > 0) {
      parts.push(
        `Transcript:\n${transcript
          .map((t) => `[${String(t.spoken_at || "").slice(11, 19)}] ${t.speaker_name}: ${t.text}`)
          .join("\n")}`
      );
    }
    if (parts.length === 0) return;
    await copyToClipboard(parts.join("\n\n"));
    onShowToast("AI notes & transcript copied");
  };

  return (
    <div className="gm-modal-overlay" onClick={onClose}>
      <div
        className="gm-modal-card"
        style={{ maxWidth: "600px", maxHeight: "82vh", display: "flex", flexDirection: "column" }}
        onClick={(e) => e.stopPropagation()}
      >
        <button type="button" className="gm-modal-close" onClick={onClose} aria-label="Close modal">
          <svg width="18" height="18">
            <use href="#i-x" />
          </svg>
        </button>

        <h3 className="gm-modal-title" style={{ marginBottom: 4 }}>
          ✨ AI Notes &amp; Transcript
        </h3>
        <p className="gm-modal-sub" style={{ marginBottom: 14 }}>
          {meetingTitle} &middot; <span>{meetingId}</span>
        </p>

        <div style={{ display: "flex", gap: 8, marginBottom: 14, borderBottom: "1px solid #E8E7EC", paddingBottom: 10 }}>
          <button
            type="button"
            className={tab === "notes" ? "gm-btn-join-card" : "gm-safety-btn"}
            style={{ padding: "6px 14px", fontSize: 12.5 }}
            onClick={() => setTab("notes")}
          >
            AI Summary
          </button>
          <button
            type="button"
            className={tab === "transcript" ? "gm-btn-join-card" : "gm-safety-btn"}
            style={{ padding: "6px 14px", fontSize: 12.5 }}
            onClick={() => setTab("transcript")}
          >
            Transcript ({transcript.length})
          </button>
        </div>

        <div className="scroll" style={{ flex: 1, overflowY: "auto", paddingRight: 4, minHeight: 160 }}>
          {loading ? (
            <div style={{ textAlign: "center", padding: 32, color: "#64748B", fontSize: 13 }}>
              Loading saved notes &amp; transcript…
            </div>
          ) : tab === "notes" ? (
            aiNotes?.summary ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 14, fontSize: 13.5 }}>
                <div>
                  <b style={{ fontSize: 11.5, textTransform: "uppercase", color: "#7539FF" }}>Summary</b>
                  <p style={{ margin: "4px 0 0", color: "#334155", lineHeight: 1.6 }}>{aiNotes.summary}</p>
                </div>

                {aiNotes.key_points?.length > 0 && (
                  <div>
                    <b style={{ fontSize: 11.5, textTransform: "uppercase", color: "#7539FF" }}>Key Points</b>
                    <ul style={{ margin: "6px 0 0", paddingLeft: 18, color: "#334155", lineHeight: 1.55 }}>
                      {aiNotes.key_points.map((pt, i) => (
                        <li key={i} style={{ marginBottom: 4 }}>{pt}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {aiNotes.action_items?.length > 0 && (
                  <div>
                    <b style={{ fontSize: 11.5, textTransform: "uppercase", color: "#059669" }}>Action Items</b>
                    <ul style={{ margin: "6px 0 0", paddingLeft: 18, color: "#334155", lineHeight: 1.55 }}>
                      {aiNotes.action_items.map((item, i) => (
                        <li key={i} style={{ marginBottom: 4 }}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            ) : (
              <div style={{ textAlign: "center", padding: 32, color: "#64748B", fontSize: 13 }}>
                No AI summary has been generated for this meeting yet.
              </div>
            )
          ) : transcript.length > 0 ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {transcript.map((seg) => (
                <div
                  key={seg.id}
                  style={{
                    background: "#F8FAFC",
                    border: "1px solid #E2E8F0",
                    borderRadius: 10,
                    padding: "8px 12px",
                    fontSize: 13,
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 3 }}>
                    <b style={{ color: "#7539FF", fontSize: 12 }}>{seg.speaker_name}</b>
                    <span style={{ color: "#94A3B8", fontSize: 11 }}>
                      {String(seg.spoken_at || "").slice(11, 19)}
                    </span>
                  </div>
                  <div style={{ color: "#1E293B", lineHeight: 1.5 }}>{seg.text}</div>
                </div>
              ))}
            </div>
          ) : (
            <div style={{ textAlign: "center", padding: 32, color: "#64748B", fontSize: 13 }}>
              No transcript recorded for this meeting.
            </div>
          )}
        </div>

        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 16, paddingTop: 12, borderTop: "1px solid #E8E7EC" }}>
          <button type="button" className="gm-safety-btn" onClick={handleCopyAll}>
            Copy All
          </button>
          <button type="button" className="gm-btn-join-card" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
