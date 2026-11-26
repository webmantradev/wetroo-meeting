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
      track.attach(el);
    }
    return () => {
      if (track && el) {
        try {
          track.detach(el);
        } catch {}
      }
    };
  }, [participant.cam, participant.camTrack]);

  return (
    <div
      className={`tile ${participant.isLocal ? "me " : ""}${
        isSpeaking ? "speaking " : ""
      }`}
      data-id={participant.id}
    >
      {participant.cam ? (
        <video
          ref={videoRef}
          autoPlay
          muted={participant.isLocal}
          playsInline
        />
      ) : (
        <img src={participant.avatar} alt="" draggable={false} />
      )}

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
        {participant.name}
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
