"use client";

import React, { useEffect, useRef } from "react";
import { ParticipantUI } from "@/hooks/useLiveKitRoom";

interface ParticipantTileProps {
  participant: ParticipantUI;
  isSpeaking: boolean;
  isPinned: boolean;
  onTogglePin: (id: string) => void;
}

export function ParticipantTile({
  participant,
  isSpeaking,
  isPinned,
  onTogglePin,
}: ParticipantTileProps) {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const track = participant.camTrack;
    const el = videoRef.current;
    if (participant.cam && track && el) {
      try {
        track.attach(el);
      } catch {}
    }
    return () => {
      if (track && el) {
        try {
          track.detach(el);
        } catch {}
      }
    };
  }, [participant.cam, participant.camTrack]);

  const getInitials = (name: string, isLocal: boolean) => {
    if (isLocal) return "Y";
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  };

  const initials = getInitials(participant.name, participant.isLocal);

  return (
    <div
      className={`tile ${participant.isLocal ? "me " : ""}${
        isSpeaking ? "speaking " : ""
      }`}
      data-id={participant.id}
    >
      {participant.cam ? (
        participant.camTrack ? (
          <video
            ref={videoRef}
            autoPlay
            muted={participant.isLocal}
            playsInline
          />
        ) : participant.avatar ? (
          <img
            src={participant.avatar}
            alt=""
            draggable={false}
            loading="lazy"
          />
        ) : (
          <div className="off">
            <span>{initials}</span>
          </div>
        )
      ) : (
        <div className="off">
          <span>{initials}</span>
        </div>
      )}

      {participant.hand && <span className="hand">✋</span>}

      {isPinned ? (
        <span className="pin-flag">
          <svg className="ic ic-xs">
            <use href="#i-pin"></use>
          </svg>
        </span>
      ) : (
        <span className="eq">
          <i></i>
          <i></i>
          <i></i>
        </span>
      )}

      <span className="nm">
        <svg className={`ic ${participant.mic ? "live" : ""}`}>
          <use href={`#i-${participant.mic ? "mic" : "mic-off"}`}></use>
        </svg>
        {participant.isLocal ? "Me" : participant.name}
      </span>

      <div className="t-act">
        <button
          type="button"
          data-pin={participant.id}
          title={isPinned ? "Unpin" : "Pin"}
          onClick={() => onTogglePin(participant.id)}
        >
          <svg className="ic ic-xs">
            <use href="#i-pin"></use>
          </svg>
        </button>
      </div>
    </div>
  );
}
