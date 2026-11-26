"use client";

import React, { useState, useRef, useEffect } from "react";
import { ChatMessageRecord } from "@/types/meeting";
import { ParticipantUI } from "@/hooks/useLiveKitRoom";

interface ChatTabProps {
  messages: ChatMessageRecord[];
  participants: ParticipantUI[];
  currentUserId: string;
  onSendMessage: (text: string, toUserId?: string | null) => void;
}

export function ChatTab({
  messages,
  participants,
  currentUserId,
  onSendMessage,
}: ChatTabProps) {
  const [text, setText] = useState("");
  const [toUser, setToUser] = useState("all");
  const [failedAvatars, setFailedAvatars] = useState<Record<string, boolean>>({});
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    onSendMessage(text.trim(), toUser === "all" ? null : toUser);
    setText("");
  };

  const otherParticipants = participants.filter((p) => !p.isLocal);

  return (
    <>
      <div className="chat-list scroll" id="chatList" ref={listRef}>
        {messages.length === 0 ? (
          <div className="pp-empty">No messages in this meeting yet.</div>
        ) : (
          messages.map((m, idx) => {
            const isMe = m.from_user_id === currentUserId || m.from_user_id === "user_me";
            const sender = participants.find(
              (p) => p.userId === m.from_user_id || p.id === m.from_user_id || p.name === m.from_name
            );
            const msgKey = m.message_id || `msg_${idx}`;
            const avatarSrc = m.from_avatar || sender?.avatar || "/img/avatars/a2.svg";
            const initial = (m.from_name || "P").charAt(0).toUpperCase();
            const hasError = failedAvatars[msgKey];

            return (
              <div key={msgKey} className={`msg ${isMe ? "out" : ""}`}>
                {!isMe && (
                  <span className="avatar" title={m.from_name || "Participant"}>
                    {hasError ? (
                      initial
                    ) : (
                      <img
                        src={avatarSrc}
                        alt={m.from_name || "Avatar"}
                        onError={() =>
                          setFailedAvatars((prev) => ({ ...prev, [msgKey]: true }))
                        }
                      />
                    )}
                  </span>
                )}
                <div className="msg-body">
                  <div className="msg-name">
                    {isMe ? "You" : m.from_name || "Participant"}
                    {m.to_user_id && <span> (Privately)</span>}
                  </div>
                  {m.message && <div className="bubble">{m.message}</div>}
                  {m.file_url && (
                    <div className="file-chip">
                      <a href={m.file_url} target="_blank" rel="noreferrer">
                        <svg className="ic ic-sm">
                          <use href="#i-file"></use>
                        </svg>{" "}
                        {m.file_name || "Attachment"}
                      </a>
                    </div>
                  )}
                  <div className="msg-meta">{m.created_at || "Now"}</div>
                </div>
              </div>
            );
          })
        )}
      </div>

      <form className="composer" id="composer" onSubmit={handleSubmit}>
        <div className="composer-box">
          <textarea
            id="msgInput"
            rows={1}
            placeholder="Type a message…"
            maxLength={2000}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                handleSubmit(e);
              }
            }}
          />
          <button type="submit" className="c-send" id="sendBtn" aria-label="Send">
            <svg className="ic ic-sm">
              <use href="#i-send"></use>
            </svg>
          </button>
        </div>
        <div className="composer-to">
          To:{" "}
          <select id="chatTo" value={toUser} onChange={(e) => setToUser(e.target.value)}>
            <option value="all">Everyone</option>
            {otherParticipants.map((p) => (
              <option key={p.userId} value={p.userId}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
      </form>
    </>
  );
}
