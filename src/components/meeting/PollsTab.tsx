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

  // Fetch polls from MySQL API
  const fetchPolls = useCallback(async () => {
    if (!meetingId) return;
    try {
      const res = await fetch(`/api/polls?mid=${meetingId}&userId=${encodeURIComponent(userId)}`);
      if (res.ok) {
        const data = await res.json();
        setPolls(data.polls || []);
      }
    } catch (e) {
      console.warn("Failed to fetch polls:", e);
    } finally {
      setIsLoading(false);
    }
  }, [meetingId, userId]);

  useEffect(() => {
    fetchPolls();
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

      if (res.ok) {
        await fetchPolls();
        onBroadcastPollUpdate?.();
      }
    } catch (e) {
      console.warn("Failed to cast vote:", e);
    }
  };

  const handleEndPoll = async (pollId: number) => {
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
      }
    } catch (e) {
      console.warn("Failed to end poll:", e);
    }
  };

  const handleCreatePoll = async (e: React.FormEvent) => {
    e.preventDefault();
    const validOpts = newOptions.map((o) => o.trim()).filter(Boolean);
    if (!newQuestion.trim() || validOpts.length < 2) return;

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

      if (res.ok) {
        setNewQuestion("");
        setNewOptions(["", ""]);
        setIsCreating(false);
        await fetchPolls();
        onBroadcastPollUpdate?.();
      }
    } catch (e) {
      console.warn("Failed to create poll:", e);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
      <div
        className="polls scroll"
        id="polls"
        style={{ flex: 1, overflowY: "auto", padding: "12px" }}
      >
        {isLoading ? (
          <div style={{ textAlign: "center", padding: "24px", color: "var(--muted)" }}>
            Loading polls...
          </div>
        ) : polls.length === 0 ? (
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

      {/* Create Poll Section */}
      <div
        className="polls-f"
        style={{ padding: "12px", borderTop: "1px solid var(--border)" }}
      >
        {!isCreating ? (
          <button
            type="button"
            className="btn btn-primary btn-block"
            id="newPoll"
            onClick={() => setIsCreating(true)}
          >
            <svg className="ic ic-sm">
              <use href="#i-plus"></use>
            </svg>{" "}
            Create poll
          </button>
        ) : (
          <form
            onSubmit={handleCreatePoll}
            style={{ display: "flex", flexDirection: "column", gap: "8px" }}
          >
            <input
              className="input"
              placeholder="Ask a question..."
              value={newQuestion}
              onChange={(e) => setNewQuestion(e.target.value)}
              required
              autoFocus
            />
            {newOptions.map((opt, i) => (
              <input
                key={i}
                className="input"
                placeholder={`Option ${i + 1}`}
                value={opt}
                onChange={(e) => {
                  const copy = [...newOptions];
                  copy[i] = e.target.value;
                  setNewOptions(copy);
                }}
                required
              />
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
      </div>
    </div>
  );
}
