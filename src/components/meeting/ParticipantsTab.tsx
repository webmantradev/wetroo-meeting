"use client";

import React, { useState, useMemo } from "react";
import { ParticipantUI } from "@/hooks/useLiveKitRoom";

export interface WaitingGuest {
  request_id: string;
  guest_name: string;
  guest_email?: string | null;
  created_at?: string;
}

interface ParticipantsTabProps {
  participants: ParticipantUI[];
  isHost: boolean;
  isLocked?: boolean;
  currentUserId: string;
  waitingRequests?: WaitingGuest[];
  onAdmitGuest?: (requestId: string) => void;
  onDenyGuest?: (requestId: string) => void;
  onAdmitAll?: () => void;
  onToggleCam: (p: ParticipantUI) => void;
  onToggleMic: (p: ParticipantUI) => void;
  onKick: (p: ParticipantUI) => void;
  onLowerHand?: (p: ParticipantUI) => void;
  onLowerAllHands?: () => void;
  onMuteAll?: () => void;
  onInvite?: () => void;
  onToggleLock?: () => void;
}

export function ParticipantsTab({
  participants,
  isHost,
  isLocked = false,
  currentUserId,
  waitingRequests = [],
  onAdmitGuest,
  onDenyGuest,
  onAdmitAll,
  onToggleCam,
  onToggleMic,
  onKick,
  onLowerHand,
  onLowerAllHands,
  onMuteAll,
  onInvite,
  onToggleLock,
}: ParticipantsTabProps) {
  const [query, setQuery] = useState("");
  const [isSortedAZ, setIsSortedAZ] = useState(false);
  const [filter, setFilter] = useState<"all" | "hand" | "unmuted" | "camoff">("all");
  const [showFilterMenu, setShowFilterMenu] = useState(false);
  const [showActionsMenu, setShowActionsMenu] = useState(false);
  const [openMenuParticipantId, setOpenMenuParticipantId] = useState<string | null>(null);

  // Raised hands count
  const raisedHandsCount = useMemo(() => {
    return participants.filter((p) => p.hand).length;
  }, [participants]);

  // Filtered and sorted list
  const filteredParticipants = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = participants.filter((p) => {
      if (q) {
        const matchesName = p.name.toLowerCase().includes(q);
        const matchesMe = p.isLocal && "me".includes(q);
        if (!matchesName && !matchesMe) return false;
      }
      if (filter === "hand") return p.hand;
      if (filter === "unmuted") return p.mic;
      if (filter === "camoff") return !p.cam;
      return true;
    });

    const me = list.find((p) => p.isLocal);
    const others = list.filter((p) => !p.isLocal);

    others.sort((a, b) => {
      const aHand = a.hand ? 1 : 0;
      const bHand = b.hand ? 1 : 0;
      if (aHand !== bHand) return bHand - aHand;
      if (isSortedAZ) {
        return a.name.localeCompare(b.name);
      }
      return 0;
    });

    return me ? [me, ...others] : others;
  }, [participants, query, filter, isSortedAZ]);

  const handleExportAttendees = () => {
    const csvContent =
      "data:text/csv;charset=utf-8," +
      ["Name,Role,Status,Mic,Camera"]
        .concat(
          participants.map(
            (p) =>
              `"${p.name}","${p.isHost ? "Host" : p.cohost ? "Co-host" : "Guest"}","${p.status || ""}","${
                p.mic ? "Unmuted" : "Muted"
              }","${p.cam ? "On" : "Off"}"`
          )
        )
        .join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `attendees-${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setShowActionsMenu(false);
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
      {/* Waiting Room Requests (Host Only — Google Meet Style) */}
      {isHost && waitingRequests.length > 0 && (
        <div
          style={{
            margin: "0 0 12px",
            padding: "12px",
            borderRadius: 14,
            background: "#f8fafd",
            border: "1px solid #d3e3fd",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              marginBottom: 10,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  letterSpacing: "0.04em",
                  textTransform: "uppercase",
                  color: "#444746",
                }}
              >
                Waiting to be admitted
              </span>
              <span
                style={{
                  background: "#0b57d0",
                  color: "#fff",
                  fontSize: 10.5,
                  fontWeight: 700,
                  minWidth: 18,
                  height: 18,
                  padding: "0 5px",
                  borderRadius: 9999,
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {waitingRequests.length}
              </span>
            </div>
            {waitingRequests.length > 1 && onAdmitAll && (
              <button
                type="button"
                onClick={onAdmitAll}
                style={{
                  background: "transparent",
                  color: "#0b57d0",
                  border: "none",
                  borderRadius: 9999,
                  padding: "4px 10px",
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                Admit all
              </button>
            )}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {waitingRequests.map((req) => {
              const initials = (req.guest_name || "G")
                .trim()
                .split(/\s+/)
                .map((w) => w[0])
                .slice(0, 2)
                .join("")
                .toUpperCase();
              return (
                <div
                  key={req.request_id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 10,
                    background: "#ffffff",
                    padding: "8px 10px",
                    borderRadius: 12,
                    border: "1px solid #e3e3e3",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 9, minWidth: 0, flex: 1 }}>
                    <div
                      style={{
                        width: 32,
                        height: 32,
                        borderRadius: "50%",
                        background: "#1a73e8",
                        color: "#fff",
                        fontSize: 12,
                        fontWeight: 600,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                      }}
                    >
                      {initials}
                    </div>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div
                        style={{
                          fontSize: 13,
                          fontWeight: 500,
                          color: "#1f1f1f",
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                        }}
                      >
                        {req.guest_name}
                      </div>
                      {req.guest_email && (
                        <div
                          style={{
                            fontSize: 11,
                            color: "#5f6368",
                            whiteSpace: "nowrap",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                          }}
                        >
                          {req.guest_email}
                        </div>
                      )}
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 4, flexShrink: 0 }}>
                    <button
                      type="button"
                      onClick={() => onDenyGuest?.(req.request_id)}
                      style={{
                        background: "transparent",
                        color: "#5f6368",
                        border: "none",
                        borderRadius: 9999,
                        padding: "5px 10px",
                        fontSize: 12,
                        fontWeight: 500,
                        cursor: "pointer",
                      }}
                    >
                      Deny
                    </button>
                    <button
                      type="button"
                      onClick={() => onAdmitGuest?.(req.request_id)}
                      style={{
                        background: "#c2e7ff",
                        color: "#001d35",
                        border: "none",
                        borderRadius: 9999,
                        padding: "5px 12px",
                        fontSize: 12,
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      Admit
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Top Search & Filter Bar */}
      <div className="pp-tools">
        <div className="input-wrap grow">
          <input
            className="input"
            id="ppSearch"
            placeholder="Search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <svg className="ic ic-sm srch">
            <use href="#i-search"></use>
          </svg>
        </div>

        <button
          type="button"
          className={`icon-btn bordered ${isSortedAZ ? "on" : ""}`}
          id="ppSort"
          data-tip={isSortedAZ ? "Sorted A-Z" : "Sort A-Z"}
          onClick={() => setIsSortedAZ(!isSortedAZ)}
        >
          <svg className="ic ic-sm">
            <use href="#i-sort"></use>
          </svg>
        </button>

        <div className="d-wrap">
          <button
            type="button"
            className={`icon-btn bordered ${filter !== "all" ? "on" : ""}`}
            id="ppFilterBtn"
            data-tip="Filter"
            onClick={() => setShowFilterMenu(!showFilterMenu)}
          >
            <svg className="ic ic-sm">
              <use href="#i-filter"></use>
            </svg>
          </button>

          {showFilterMenu && (
            <div className="menu" id="ppFilter" style={{ right: 0 }}>
              <button
                type="button"
                className={filter === "all" ? "on" : ""}
                onClick={() => {
                  setFilter("all");
                  setShowFilterMenu(false);
                }}
              >
                Everyone
              </button>
              <button
                type="button"
                className={filter === "hand" ? "on" : ""}
                onClick={() => {
                  setFilter("hand");
                  setShowFilterMenu(false);
                }}
              >
                Hand raised
              </button>
              <button
                type="button"
                className={filter === "unmuted" ? "on" : ""}
                onClick={() => {
                  setFilter("unmuted");
                  setShowFilterMenu(false);
                }}
              >
                Unmuted
              </button>
              <button
                type="button"
                className={filter === "camoff" ? "on" : ""}
                onClick={() => {
                  setFilter("camoff");
                  setShowFilterMenu(false);
                }}
              >
                Camera off
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Raised Hands Bar */}
      {raisedHandsCount > 0 && (
        <div className="pp-sec" id="ppHands">
          <span>
            {raisedHandsCount} raised hand{raisedHandsCount > 1 ? "s" : ""}
          </span>
          <button
            type="button"
            id="lowerAll"
            onClick={() => {
              if (onLowerAllHands) onLowerAllHands();
            }}
          >
            Lower all
          </button>
        </div>
      )}

      {/* Participants List */}
      <ul className="pp-list scroll" id="ppList" style={{ flex: 1, overflowY: "auto" }}>
        {filteredParticipants.length === 0 ? (
          <li className="pp-empty">
            No one matches &ldquo;{query || filter}&rdquo;.
          </li>
        ) : (
          filteredParticipants.map((p) => {
            const isMenuOpen = openMenuParticipantId === p.id;
            return (
              <li key={p.id} className="pp" data-id={p.id}>
                <span className="avatar">
                  <img src={p.avatar} alt="" loading="lazy" />
                </span>

                <div className="pp-info">
                  <b>
                    {p.isLocal ? "Me" : p.name}{" "}
                    {p.isHost ? (
                      <span className="tag">HOST</span>
                    ) : p.cohost ? (
                      <span className="tag co">CO-HOST</span>
                    ) : null}
                  </b>
                  <small>{p.status || (p.isLocal ? "Just now" : "Joined recently")}</small>
                </div>

                {p.hand && (
                  <span className="pp-hand" title="Hand raised">
                    ✋
                  </span>
                )}

                <button
                  type="button"
                  className={`pp-btn pp-cam ${p.cam ? "cam-on" : "cam-off"}`}
                  title={
                    p.isLocal
                      ? p.cam
                        ? "Turn off camera"
                        : "Turn on camera"
                      : p.cam
                      ? isHost
                        ? `Ask ${p.name} to turn off camera`
                        : `${p.name}'s camera is on`
                      : `Ask ${p.name} to turn on camera`
                  }
                  onClick={() => onToggleCam(p)}
                >
                  <svg className="ic ic-sm">
                    <use href={`#i-${p.cam ? "video" : "video-off"}`}></use>
                  </svg>
                </button>

                <div className="d-wrap">
                  <button
                    type="button"
                    className="pp-btn pp-more"
                    aria-label="More"
                    onClick={() =>
                      setOpenMenuParticipantId(isMenuOpen ? null : p.id)
                    }
                  >
                    <svg className="ic ic-sm">
                      <use href="#i-more-v"></use>
                    </svg>
                  </button>

                  {isMenuOpen && (
                    <div className="menu up" style={{ right: 0 }}>
                      <button
                        type="button"
                        onClick={() => {
                          onToggleMic(p);
                          setOpenMenuParticipantId(null);
                        }}
                      >
                        <svg className="ic ic-sm">
                          <use href={p.mic ? "#i-mic-off" : "#i-mic"}></use>
                        </svg>
                        {p.isLocal
                          ? p.mic
                            ? "Mute microphone"
                            : "Unmute microphone"
                          : p.mic
                          ? isHost
                            ? "Mute"
                            : "Mute for yourself"
                          : "Ask to unmute"}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          onToggleCam(p);
                          setOpenMenuParticipantId(null);
                        }}
                      >
                        <svg className="ic ic-sm">
                          <use href={p.cam ? "#i-video-off" : "#i-video"}></use>
                        </svg>
                        {p.isLocal
                          ? p.cam
                            ? "Turn off camera"
                            : "Turn on camera"
                          : p.cam
                          ? isHost
                            ? "Ask to stop video"
                            : "Camera is on"
                          : "Ask to start video"}
                      </button>

                      {p.hand && onLowerHand && (
                        <button
                          type="button"
                          onClick={() => {
                            onLowerHand(p);
                            setOpenMenuParticipantId(null);
                          }}
                        >
                          Lower hand
                        </button>
                      )}

                      {!p.isLocal && isHost && (
                        <button
                          type="button"
                          className="danger"
                          onClick={() => {
                            onKick(p);
                            setOpenMenuParticipantId(null);
                          }}
                        >
                          <svg className="ic ic-sm">
                            <use href="#i-user-x"></use>
                          </svg>
                          Remove from meeting
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  className={`pp-btn pp-mic ${p.mic ? "mic-on" : "mic-off"}`}
                  title={
                    p.isLocal
                      ? p.mic
                        ? "Mute microphone"
                        : "Unmute microphone"
                      : p.mic
                      ? isHost
                        ? `Mute ${p.name}`
                        : `Mute ${p.name} for yourself`
                      : `Ask ${p.name} to unmute`
                  }
                  onClick={() => onToggleMic(p)}
                >
                  <svg className="ic ic-sm">
                    <use href={`#i-${p.mic ? "mic" : "mic-off"}`}></use>
                  </svg>
                </button>
              </li>
            );
          })
        )}
      </ul>

      {/* Footer Actions */}
      <div className="pp-foot">
        <button
          type="button"
          id="inviteBtn"
          onClick={() => {
            if (onInvite) onInvite();
          }}
        >
          <svg className="ic">
            <use href="#i-user-plus"></use>
          </svg>
          Invite User
        </button>

        <button
          type="button"
          id="muteAll"
          onClick={() => {
            if (onMuteAll) onMuteAll();
          }}
        >
          <svg className="ic">
            <use href="#i-mic-off"></use>
          </svg>
          Mute All
        </button>

        <div className="d-wrap">
          <button
            type="button"
            id="actionsBtn"
            onClick={() => setShowActionsMenu(!showActionsMenu)}
          >
            <svg className="ic">
              <use href="#i-more-v"></use>
            </svg>
            Actions
          </button>

          {showActionsMenu && (
            <div className="menu up" id="actionsMenu">
              <button
                type="button"
                id="actLowerAllHands"
                onClick={() => {
                  if (onLowerAllHands) onLowerAllHands();
                  setShowActionsMenu(false);
                }}
              >
                Lower all hands
              </button>
              <button
                type="button"
                id="actLockMeeting"
                onClick={() => {
                  if (onToggleLock) onToggleLock();
                  setShowActionsMenu(false);
                }}
              >
                {isLocked ? "Unlock meeting" : "Lock meeting"}
              </button>
              <button
                type="button"
                id="actExportAttendees"
                onClick={handleExportAttendees}
              >
                Download attendee list
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
