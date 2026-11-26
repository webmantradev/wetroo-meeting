"use client";

import React from "react";
import { ParticipantUI } from "@/hooks/useLiveKitRoom";

interface ParticipantsTabProps {
  participants: ParticipantUI[];
  isHost: boolean;
  currentUserId: string;
  onToggleCam: (p: ParticipantUI) => void;
  onToggleMic: (p: ParticipantUI) => void;
  onKick: (p: ParticipantUI) => void;
}

export function ParticipantsTab({
  participants,
  isHost,
  currentUserId,
  onToggleCam,
  onToggleMic,
  onKick,
}: ParticipantsTabProps) {
  return (
    <ul className="pp-list scroll" id="ppList">
      {participants.length === 0 ? (
        <li className="pp-empty">No participants yet.</li>
      ) : (
        participants.map((p) => {
          const micClass = p.mic ? "mic-on" : "mic-off";
          const micIcon = p.mic ? "mic" : "mic-off";
          const micTitle = p.isLocal
            ? p.mic
              ? "Mute my microphone"
              : "Unmute my microphone"
            : p.mic
            ? isHost
              ? `Mute ${p.name}`
              : `${p.name} is speaking (click to mute for you)`
            : `Ask ${p.name} to unmute`;

          const camClass = p.cam ? "cam-on" : "cam-off";
          const camIcon = p.cam ? "video" : "video-off";
          const camTitle = p.isLocal
            ? p.cam
              ? "Turn off my camera"
              : "Turn on my camera"
            : p.cam
            ? isHost
              ? `Ask ${p.name} to turn off camera`
              : `${p.name}'s camera is on`
            : `Ask ${p.name} to turn on camera`;

          return (
            <li key={p.id} className="pp" data-id={p.id}>
              <span className="avatar">
                <img src={p.avatar} alt="" />
              </span>
              <div className="pp-info">
                <b>
                  {p.name}{" "}
                  {p.isHost ? (
                    <span
                      className="tag"
                      style={{
                        background: "#EEF2FF",
                        color: "#2F6BFF",
                        fontSize: "10px",
                        fontWeight: 700,
                        padding: "2px 6px",
                        borderRadius: "4px",
                        marginLeft: "6px",
                      }}
                    >
                      Host
                    </span>
                  ) : (
                    <span
                      className="tag"
                      style={{
                        background: "#F1F5F9",
                        color: "#64748B",
                        fontSize: "10px",
                        fontWeight: 600,
                        padding: "2px 6px",
                        borderRadius: "4px",
                        marginLeft: "6px",
                      }}
                    >
                      Guest
                    </span>
                  )}
                </b>
                <small>
                  {p.isLocal
                    ? p.isHost
                      ? "Host · You"
                      : "Guest · You"
                    : p.isHost
                    ? "Meeting Host"
                    : "Participant"}
                </small>
              </div>
              <div className="pp-act" style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                <button
                  type="button"
                  className={`pp-btn pp-cam ${camClass}`}
                  title={camTitle}
                  data-id={p.id}
                  onClick={() => onToggleCam(p)}
                >
                  <svg className="ic ic-sm">
                    <use href={`#i-${camIcon}`}></use>
                  </svg>
                </button>

                <button
                  type="button"
                  className={`pp-btn pp-mic ${micClass}`}
                  title={micTitle}
                  data-id={p.id}
                  onClick={() => onToggleMic(p)}
                >
                  <svg className="ic ic-sm">
                    <use href={`#i-${micIcon}`}></use>
                  </svg>
                </button>

                {isHost && !p.isLocal && (
                  <button
                    type="button"
                    className="pp-btn pp-kick"
                    title="Remove from meeting"
                    style={{ color: "#EF3B4F" }}
                    onClick={() => onKick(p)}
                  >
                    <svg className="ic ic-sm">
                      <use href="#i-user-x"></use>
                    </svg>
                  </button>
                )}
              </div>
            </li>
          );
        })
      )}
    </ul>
  );
}
