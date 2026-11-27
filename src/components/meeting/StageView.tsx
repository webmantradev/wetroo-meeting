"use client";

import React, { useEffect, useRef, useState } from "react";
import { ParticipantUI } from "@/hooks/useLiveKitRoom";
import { ParticipantTile } from "./ParticipantTile";

interface StageViewProps {
  layout: "gallery" | "speaker";
  participants: ParticipantUI[];
  activeSpeakerId: string | null;
  pinnedId: string | null;
  onTogglePin: (id: string) => void;
  isScreenSharing: boolean;
  screenTrack: any;
  remotePresenterName: string;
  onStopScreenShare: () => void;
}

export function StageView({
  layout,
  participants,
  activeSpeakerId,
  pinnedId,
  onTogglePin,
  isScreenSharing,
  screenTrack,
  remotePresenterName,
  onStopScreenShare,
}: StageViewProps) {
  const shareVideoRef = useRef<HTMLVideoElement | null>(null);
  const isScreenViewActive = isScreenSharing || Boolean(screenTrack);
  const [page, setPage] = useState(0);

  const attachTrack = React.useCallback((el: HTMLVideoElement | null, track: any) => {
    if (!el) return;
    if (track) {
      try {
        track.attach(el);
      } catch {
        if (track.mediaStreamTrack) {
          el.srcObject = new MediaStream([track.mediaStreamTrack]);
        }
      }
      if (el.paused) {
        el.play().catch(() => {});
      }
    } else {
      el.srcObject = null;
    }
  }, []);

  const videoCallbackRef = (el: HTMLVideoElement | null) => {
    shareVideoRef.current = el;
    attachTrack(el, screenTrack);
  };

  useEffect(() => {
    const el = shareVideoRef.current;
    attachTrack(el, screenTrack);
    return () => {
      if (screenTrack && el) {
        try {
          screenTrack.detach(el);
        } catch {}
      }
    };
  }, [screenTrack, attachTrack]);

  // Determine speaker main participant
  let speakerMain = participants[0];
  if (pinnedId) {
    const found = participants.find((p) => p.id === pinnedId || p.userId === pinnedId);
    if (found) speakerMain = found;
  } else if (activeSpeakerId) {
    const found = participants.find((p) => p.id === activeSpeakerId || p.userId === activeSpeakerId);
    if (found) speakerMain = found;
  }
  const speakerOthers = participants.filter((p) => p !== speakerMain);

  // Gallery paging (15 items per page in 3 rows × 5 columns)
  const perPage = participants.length > 8 ? 15 : participants.length;
  const totalPages = Math.max(1, Math.ceil(participants.length / perPage));
  const currentPage = Math.min(page, totalPages - 1);

  const displayedParticipants =
    participants.length > 8
      ? participants.slice(currentPage * perPage, (currentPage + 1) * perPage)
      : participants;

  const cols =
    participants.length <= 1
      ? 1
      : participants.length === 2
      ? 2
      : participants.length <= 4
      ? 2
      : participants.length <= 6
      ? 3
      : participants.length <= 8
      ? 4
      : 5;

  if (isScreenViewActive) {
    return (
      <section className="view view-share active" id="viewShare">
        <div className="share-banner">
          <svg className="ic ic-sm">
            <use href="#i-monitor"></use>
          </svg>
          <span id="shareBannerText">
            {isScreenSharing ? "You are sharing your screen" : `${remotePresenterName} is sharing screen`}
          </span>
          {isScreenSharing && (
            <button className="btn btn-danger btn-sm" id="stopShare" onClick={onStopScreenShare}>
              Stop Sharing
            </button>
          )}
        </div>
        <div className="share-body">
          <div className="share-screen real" id="shareScreen">
            <video ref={videoCallbackRef} autoPlay playsInline muted={isScreenSharing} id="shareVideo"></video>
          </div>
          <div className="filmstrip" id="filmstrip">
            {participants.map((p) => (
              <ParticipantTile
                key={p.id}
                participant={p}
                isSpeaking={activeSpeakerId === p.id || activeSpeakerId === p.userId}
                isPinned={pinnedId === p.id || pinnedId === p.userId}
                onTogglePin={onTogglePin}
              />
            ))}
          </div>
        </div>
      </section>
    );
  }

  return (
    <section
      className={`view ${layout === "speaker" ? "view-speaker" : "view-gallery"} active`}
      id="viewGallery"
    >
      {layout === "speaker" && speakerMain ? (
        <>
          <div className="speaker-main" id="speakerMain">
            <ParticipantTile
              participant={speakerMain}
              isSpeaking={activeSpeakerId === speakerMain.id || activeSpeakerId === speakerMain.userId}
              isPinned={pinnedId === speakerMain.id || pinnedId === speakerMain.userId}
              onTogglePin={onTogglePin}
            />
          </div>
          <div className="grid" id="grid" style={{ "--cols": 1 } as React.CSSProperties}>
            {speakerOthers.map((p) => (
              <ParticipantTile
                key={p.id}
                participant={p}
                isSpeaking={activeSpeakerId === p.id || activeSpeakerId === p.userId}
                isPinned={pinnedId === p.id || pinnedId === p.userId}
                onTogglePin={onTogglePin}
              />
            ))}
          </div>
        </>
      ) : (
        <div
          className={`grid ${displayedParticipants.length === 1 ? "solo" : ""}`}
          id="grid"
          style={{ "--cols": cols } as React.CSSProperties}
        >
          {displayedParticipants.map((p) => (
            <ParticipantTile
              key={p.id}
              participant={p}
              isSpeaking={activeSpeakerId === p.id || activeSpeakerId === p.userId}
              isPinned={pinnedId === p.id || pinnedId === p.userId}
              onTogglePin={onTogglePin}
            />
          ))}
        </div>
      )}

      {/* Pager controls */}
      <div
        className="pager"
        id="pager"
        style={{ visibility: totalPages > 1 ? "visible" : "hidden" }}
      >
        <button
          type="button"
          className="pg"
          id="pgPrev"
          aria-label="Previous page"
          disabled={currentPage === 0}
          onClick={() => setPage((p) => Math.max(0, p - 1))}
        >
          <svg className="ic ic-sm">
            <use href="#i-chev-l"></use>
          </svg>
        </button>
        <span id="pgText">
          {currentPage + 1} / {totalPages}
        </span>
        <button
          type="button"
          className="pg"
          id="pgNext"
          aria-label="Next page"
          disabled={currentPage >= totalPages - 1}
          onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
        >
          <svg className="ic ic-sm">
            <use href="#i-chev-r"></use>
          </svg>
        </button>
      </div>
    </section>
  );
}
