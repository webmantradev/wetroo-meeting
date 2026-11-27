"use client";

import React, { useState, useEffect, useCallback } from "react";

export interface PollItem {
  id: number;
  q: string;
  opts: [string, number][];
  mine: number | null;
  open: boolean;
  by: string;
  creator_id?: string;
  totalVotes?: number;
}

interface PollsTabProps {
  meetingId: string;
  userId: string;
  userName: string;
  isHost?: boolean;
  onBroadcastPollUpdate?: () => void;
  registerPollListener?: (cb: () => void) => () => void;
}

export function PollsTab({
  meetingId,
  userId,
  userName,
  isHost = false,
  onBroadcastPollUpdate,
  registerPollListener,
}: PollsTabProps) {
  const [polls, setPolls] = useState<PollItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isCreating, setIsCreating] = useState(false);
  const [newQuestion, setNewQuestion] = useState("");
  const [newOptions, setNewOptions] = useState(["", ""]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Fetch polls from MySQL API (no-store prevents stale browser/Next cache)
  const fetchPolls = useCallback(async () => {
    if (!meetingId) return;
    try {
      const res = await fetch(
        `/api/polls?mid=${encodeURIComponent(meetingId)}&userId=${encodeURIComponent(userId)}`,
        { cache: "no-store" }
      );
      if (res.ok) {
        const data = await res.json();
        setPolls(Array.isArray(data.polls) ? data.polls : []);
      }
    } catch (e) {
      console.warn("Failed to fetch polls:", e);
    } finally {
      setIsLoading(false);
    }
  }, [meetingId, userId]);

  useEffect(() => {
    fetchPolls();
    // 4-second polling fallback so Windows & mobile stay synced even if DataChannel reconnects
    const interval = setInterval(fetchPolls, 4000);
    return () => clearInterval(interval);
  }, [fetchPolls]);

  // Real-time synchronization via LiveKit data channel
  useEffect(() => {
    if (!registerPollListener) return;
    const unsubscribe = registerPollListener(() => {
      fetchPolls();
    });
    return () => {
      unsubscribe();
    };
  }, [registerPollListener, fetchPolls]);

  const handleVote = async (pollId: number, optIndex: number) => {
    setErrorMsg(null);
    try {
      const res = await fetch("/api/polls", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "vote",
          poll_id: pollId,
          user_id: userId,
          opt_index: optIndex,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        await fetchPolls();
        onBroadcastPollUpdate?.();
      } else {
        setErrorMsg(data.error || "Could not record vote");
      }
    } catch (e) {
      console.warn("Failed to cast vote:", e);
      setErrorMsg("Network error while voting. Please try again.");
    }
  };

  const handleEndPoll = async (pollId: number) => {
    setErrorMsg(null);
    try {
      const res = await fetch("/api/polls", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "end",
          poll_id: pollId,
        }),
      });

      if (res.ok) {
        await fetchPolls();
        onBroadcastPollUpdate?.();
      } else {
        const data = await res.json().catch(() => ({}));
        setErrorMsg(data.error || "Failed to end poll");
      }
    } catch (e) {
      console.warn("Failed to end poll:", e);
      setErrorMsg("Network error while ending poll.");
    }
  };

  const handleCreatePoll = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const validOpts = newOptions.map((o) => o.trim()).filter(Boolean);
    if (!newQuestion.trim() || validOpts.length < 2) {
      setErrorMsg("Please enter a question and at least 2 options.");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch("/api/polls", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create",
          mid: meetingId,
          question: newQuestion.trim(),
          options: validOpts,
          creator_id: userId,
          creator_name: userName || "You",
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setNewQuestion("");
        setNewOptions(["", ""]);
        setIsCreating(false);
        await fetchPolls();
        onBroadcastPollUpdate?.();
      } else {
        setErrorMsg(data.error || "Failed to create poll");
      }
    } catch (e) {
      console.warn("Failed to create poll:", e);
      setErrorMsg("Network error while creating poll.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", minHeight: 0 }}>
      {errorMsg && (
        <div
          style={{
            margin: "8px 12px 0",
            padding: "8px 12px",
            borderRadius: "8px",
            background: "#FEF2F2",
            border: "1px solid #FECACA",
            color: "#B91C1C",
            fontSize: "12px",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "8px",
          }}
        >
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            style={{ fontWeight: 700, color: "#B91C1C", cursor: "pointer" }}
            aria-label="Dismiss error"
          >
            ✕
          </button>
        </div>
      )}

      <div
        className="polls scroll"
        id="polls"
        style={{ flex: 1, overflowY: "auto", padding: "12px", minHeight: 0 }}
      >
        {/* Create Poll Form placed inside scrollable area so mobile keyboard never clips it */}
        {isCreating && (
          <form
            onSubmit={handleCreatePoll}
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "8px",
              padding: "12px",
              borderRadius: "12px",
              border: "1px solid var(--line, #E3E8F0)",
              background: "#F8FAFD",
              marginBottom: "8px",
            }}
          >
            <b style={{ fontSize: "13px", color: "var(--ink)" }}>New Poll</b>
            <input
              className="input"
              style={{ height: "38px", fontSize: "13px" }}
              placeholder="Ask a question..."
              value={newQuestion}
              onChange={(e) => setNewQuestion(e.target.value)}
              required
              autoFocus
            />
            {newOptions.map((opt, i) => (
              <div key={i} style={{ display: "flex", gap: "6px", alignItems: "center" }}>
                <input
                  className="input"
                  style={{ height: "36px", fontSize: "13px", flex: 1 }}
                  placeholder={`Option ${i + 1}`}
                  value={opt}
                  onChange={(e) => {
                    const copy = [...newOptions];
                    copy[i] = e.target.value;
                    setNewOptions(copy);
                  }}
                  required
                />
                {newOptions.length > 2 && (
                  <button
                    type="button"
                    className="icon-btn"
                    title="Remove option"
                    onClick={() => setNewOptions(newOptions.filter((_, idx) => idx !== i))}
                  >
                    ✕
                  </button>
                )}
              </div>
            ))}
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setNewOptions([...newOptions, ""])}
            >
              + Add option
            </button>
            <div style={{ display: "flex", gap: "6px", marginTop: "4px" }}>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ flex: 1 }}
                onClick={() => {
                  setIsCreating(false);
                  setNewQuestion("");
                  setNewOptions(["", ""]);
                  setErrorMsg(null);
                }}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="btn btn-primary btn-sm"
                style={{ flex: 1 }}
                disabled={isSubmitting}
              >
                {isSubmitting ? "Publishing..." : "Publish"}
              </button>
            </div>
          </form>
        )}

        {isLoading ? (
          <div style={{ textAlign: "center", padding: "24px", color: "var(--muted)" }}>
            Loading polls...
          </div>
        ) : polls.length === 0 && !isCreating ? (
          <div
            style={{
              textAlign: "center",
              padding: "40px 16px",
              color: "var(--muted)",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: "8px",
            }}
          >
            <svg
              className="ic"
              style={{ width: "36px", height: "36px", opacity: 0.5 }}
            >
              <use href="#i-poll"></use>
            </svg>
            <b style={{ color: "var(--fg, #1e293b)", fontSize: "14px" }}>No polls yet</b>
            <span style={{ fontSize: "12px", maxWidth: "220px", lineHeight: 1.4 }}>
              Ask a question to collect instant feedback from participants.
            </span>
          </div>
        ) : (
          polls.map((p) => {
            const total = p.opts.reduce((sum, o) => sum + o[1], 0);
            const voted = p.mine !== null || !p.open;

            return (
              <div key={p.id} className="poll" data-poll={p.id}>
                <div className="poll-h">
                  <span className={`st ${p.open ? "" : "closed"}`}>
                    {p.open ? "Live" : "Ended"}
                  </span>
                  <small>by {p.by}</small>
                </div>

                <h4>{p.q}</h4>

                {p.opts.map((o, idx) => {
                  const pct = total > 0 ? Math.round((o[1] / total) * 100) : 0;
                  const isSelected = p.mine === idx;

                  return (
                    <button
                      key={idx}
                      type="button"
                      className={`opt-row ${isSelected ? "mine" : ""}`}
                      disabled={!p.open}
                      onClick={() => handleVote(p.id, idx)}
                    >
                      <span
                        className="fill"
                        style={{ width: `${voted ? pct : 0}%` }}
                      ></span>
                      <span>
                        {isSelected ? "✓ " : ""}
                        {o[0]}
                      </span>
                      <span className="pct">{voted ? `${pct}%` : ""}</span>
                    </button>
                  );
                })}

                <div className="poll-f">
                  <span>
                    {total} vote{total === 1 ? "" : "s"}
                  </span>
                  {p.open && (isHost || p.creator_id === userId) && (
                    <button
                      type="button"
                      onClick={() => handleEndPoll(p.id)}
                      style={{
                        background: "none",
                        border: "none",
                        color: "var(--danger, #ef4444)",
                        cursor: "pointer",
                        fontSize: "12px",
                        fontWeight: 600,
                      }}
                    >
                      End poll
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Bottom Create Poll Button */}
      {!isCreating && (
        <div
          className="polls-f"
          style={{ padding: "12px", borderTop: "1px solid var(--line-2, #EEF1F6)" }}
        >
          <button
            type="button"
            className="btn btn-primary btn-block"
            id="newPoll"
            onClick={() => {
              setIsCreating(true);
              setErrorMsg(null);
            }}
          >
            <svg className="ic ic-sm">
              <use href="#i-plus"></use>
            </svg>{" "}
            Create poll
          </button>
        </div>
      )}
    </div>
  );
}
