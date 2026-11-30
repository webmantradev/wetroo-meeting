"use client";

import React, { useState } from "react";
import { copyToClipboard } from "@/lib/utils";
import type { AiNotesData, TranscriptSegment } from "@/hooks/useAiNoteTaker";

interface NotesTabProps {
  notes: string;
  onChangeNotes: (val: string) => void;
  isAiEnabled: boolean;
  isListening: boolean;
  isSupported: boolean;
  isGenerating: boolean;
  interimText: string;
  transcript: TranscriptSegment[];
  aiNotes: AiNotesData | null;
  statusError: string | null;
  onToggleAi: () => void;
  onGenerateAiNotes: () => void;
  onShowToast?: (msg: string) => void;
}

export function NotesTab({
  notes,
  onChangeNotes,
  isAiEnabled,
  isListening,
  isSupported,
  isGenerating,
  interimText,
  transcript,
  aiNotes,
  statusError,
  onToggleAi,
  onGenerateAiNotes,
  onShowToast,
}: NotesTabProps) {
  const [subTab, setSubTab] = useState<"ai" | "transcript" | "manual">("ai");

  const handleCopyTranscript = async () => {
    const text = transcript
      .map((t) => `[${String(t.spoken_at || "").slice(11, 19)}] ${t.speaker_name}: ${t.text}`)
      .join("\n");
    if (!text) return;
    await copyToClipboard(text);
    onShowToast?.("Transcript copied to clipboard");
  };

  const handleCopySummary = async () => {
    if (!aiNotes) return;
    const parts = [
      `Summary:\n${aiNotes.summary}`,
      aiNotes.key_points?.length ? `\nKey Points:\n- ${aiNotes.key_points.join("\n- ")}` : "",
      aiNotes.action_items?.length ? `\nAction Items:\n- ${aiNotes.action_items.join("\n- ")}` : "",
    ]
      .filter(Boolean)
      .join("\n");
    await copyToClipboard(parts);
    onShowToast?.("AI notes copied to clipboard");
  };

  return (
    <div className="notes" style={{ display: "flex", flexDirection: "column", height: "100%", overflow: "hidden" }}>
      {/* AI Note Taker Control Card */}
      <div
        style={{
          margin: "12px 14px 10px",
          padding: "12px",
          borderRadius: "12px",
          background: isAiEnabled ? "#F5F3FF" : "#F8FAFC",
          border: `1px solid ${isAiEnabled ? "#DDD6FE" : "#E2E8F0"}`,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span
              style={{
                width: 9,
                height: 9,
                borderRadius: "50%",
                background: isAiEnabled ? (isListening ? "#7539FF" : "#F59E0B") : "#94A3B8",
                boxShadow: isAiEnabled && isListening ? "0 0 0 4px rgba(117, 57, 255, 0.22)" : "none",
              }}
            />
            <div>
              <div style={{ fontSize: 13, fontWeight: 600, color: "#0F172A" }}>AI Note Taker</div>
              <div style={{ fontSize: 11, color: "#64748B" }}>
                {isAiEnabled
                  ? isListening
                    ? "Listening & saving transcript…"
                    : "Enabled — ready to transcribe"
                  : "Off — enable to capture transcript"}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onToggleAi}
            style={{
              padding: "5px 12px",
              borderRadius: "8px",
              fontSize: 12,
              fontWeight: 600,
              cursor: "pointer",
              border: isAiEnabled ? "1px solid #DDD6FE" : "1px solid #7539FF",
              background: isAiEnabled ? "#FFFFFF" : "#7539FF",
              color: isAiEnabled ? "#7539FF" : "#FFFFFF",
            }}
          >
            {isAiEnabled ? "Pause" : "Enable"}
          </button>
        </div>

        {statusError && (
          <div style={{ marginTop: 8, fontSize: 11.5, color: "#B91C1C", background: "#FEF2F2", padding: "6px 8px", borderRadius: 6 }}>
            {statusError}
          </div>
        )}

        {!isSupported && !statusError && (
          <div style={{ marginTop: 8, fontSize: 11.5, color: "#92400E", background: "#FEF3C7", padding: "6px 8px", borderRadius: 6 }}>
            Live speech recognition works best in Chrome or Edge. You can still generate AI notes from manual notes.
          </div>
        )}

        <div style={{ marginTop: 10, display: "flex", gap: 6 }}>
          <button
            type="button"
            onClick={onGenerateAiNotes}
            disabled={isGenerating}
            style={{
              flex: 1,
              padding: "6px 10px",
              borderRadius: "8px",
              fontSize: 12,
              fontWeight: 600,
              background: "linear-gradient(135deg, #7539FF 0%, #5B21B6 100%)",
              color: "#FFFFFF",
              border: "none",
              cursor: isGenerating ? "wait" : "pointer",
              opacity: isGenerating ? 0.7 : 1,
            }}
          >
            {isGenerating ? "Generating AI Notes…" : "✨ Generate AI Notes"}
          </button>
        </div>
      </div>

      {/* Sub-tabs: AI Notes / Transcript / My Notes */}
      <div
        style={{
          display: "flex",
          gap: 4,
          padding: "0 14px 8px",
          borderBottom: "1px solid #E8E7EC",
        }}
      >
        {(
          [
            { id: "ai", label: "AI Notes" },
            { id: "transcript", label: `Transcript (${transcript.length})` },
            { id: "manual", label: "My Notes" },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id)}
            style={{
              flex: 1,
              padding: "6px 6px",
              borderRadius: "7px",
              fontSize: 11.5,
              fontWeight: 600,
              cursor: "pointer",
              border: "none",
              background: subTab === t.id ? "#F5F3FF" : "transparent",
              color: subTab === t.id ? "#7539FF" : "#64748B",
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Sub-tab 1: AI Summary, Key Points, Action Items */}
      {subTab === "ai" && (
        <div className="scroll" style={{ flex: 1, padding: "12px 14px", fontSize: 13, color: "#0F172A" }}>
          {aiNotes && aiNotes.summary ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                  <b style={{ fontSize: 12, textTransform: "uppercase", letterSpacing: "0.04em", color: "#7539FF" }}>
                    Summary
                  </b>
                  <button
                    type="button"
                    onClick={handleCopySummary}
                    style={{ fontSize: 11.5, color: "#7539FF", fontWeight: 600, cursor: "pointer" }}
                  >
                    Copy
                  </button>
                </div>
                <p style={{ margin: 0, lineHeight: 1.55, color: "#334155" }}>{aiNotes.summary}</p>
              </div>

              {aiNotes.key_points?.length > 0 && (
                <div>
                  <b style={{ display: "block", fontSize: 12, textTransform: "uppercase", letterSpacing: "0.04em", color: "#7539FF", marginBottom: 6 }}>
                    Key Points
                  </b>
                  <ul style={{ margin: 0, paddingLeft: 18, color: "#334155", lineHeight: 1.55 }}>
                    {aiNotes.key_points.map((pt, idx) => (
                      <li key={idx} style={{ marginBottom: 4 }}>{pt}</li>
                    ))}
                  </ul>
                </div>
              )}

              {aiNotes.action_items?.length > 0 && (
                <div>
                  <b style={{ display: "block", fontSize: 12, textTransform: "uppercase", letterSpacing: "0.04em", color: "#059669", marginBottom: 6 }}>
                    Action Items
                  </b>
                  <ul style={{ margin: 0, paddingLeft: 18, color: "#334155", lineHeight: 1.55 }}>
                    {aiNotes.action_items.map((item, idx) => (
                      <li key={idx} style={{ marginBottom: 4 }}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ) : (
            <div style={{ textAlign: "center", padding: "28px 12px", color: "#64748B" }}>
              <p style={{ margin: "0 0 8px", fontWeight: 600, color: "#0F172A" }}>No AI notes generated yet</p>
              <p style={{ margin: 0, fontSize: 12.5, lineHeight: 1.5 }}>
                Enable <b>AI Note Taker</b> to capture live speech, then click <b>Generate AI Notes</b> (or notes will auto-save when you leave).
              </p>
            </div>
          )}
        </div>
      )}

      {/* Sub-tab 2: Live Transcript */}
      {subTab === "transcript" && (
        <div className="scroll" style={{ flex: 1, padding: "12px 14px", fontSize: 12.5 }}>
          {transcript.length > 0 && (
            <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 8 }}>
              <button
                type="button"
                onClick={handleCopyTranscript}
                style={{ fontSize: 11.5, color: "#7539FF", fontWeight: 600, cursor: "pointer" }}
              >
                Copy transcript
              </button>
            </div>
          )}

          {transcript.length === 0 && !interimText ? (
            <div style={{ textAlign: "center", padding: "28px 12px", color: "#64748B" }}>
              <p style={{ margin: "0 0 6px", fontWeight: 600, color: "#0F172A" }}>Transcript is empty</p>
              <p style={{ margin: 0, fontSize: 12 }}>
                Turn on <b>AI Note Taker</b> above to transcribe spoken conversation into the database in real time.
              </p>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {transcript.map((seg) => (
                <div
                  key={seg.id}
                  style={{
                    background: "#F8FAFC",
                    border: "1px solid #E2E8F0",
                    borderRadius: 9,
                    padding: "8px 10px",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 3 }}>
                    <b style={{ fontSize: 12, color: "#7539FF" }}>{seg.speaker_name}</b>
                    <span style={{ fontSize: 10.5, color: "#94A3B8" }}>
                      {String(seg.spoken_at || "").slice(11, 19)}
                    </span>
                  </div>
                  <div style={{ color: "#1E293B", lineHeight: 1.45 }}>{seg.text}</div>
                </div>
              ))}

              {interimText && (
                <div
                  style={{
                    background: "#F5F3FF",
                    border: "1px dashed #C4B5FD",
                    borderRadius: 9,
                    padding: "8px 10px",
                    color: "#5B21B6",
                    fontStyle: "italic",
                  }}
                >
                  {interimText}…
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Sub-tab 3: Manual Meeting Notes */}
      {subTab === "manual" && (
        <div
          className="notes-ed scroll"
          id="notesEd"
          contentEditable
          suppressContentEditableWarning
          spellCheck
          data-placeholder="Take manual notes during the conference…"
          onBlur={(e) => onChangeNotes(e.currentTarget.innerHTML)}
          dangerouslySetInnerHTML={{ __html: notes }}
          style={{ flex: 1, padding: "12px 14px" }}
        />
      )}
    </div>
  );
}
