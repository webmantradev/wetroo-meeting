"use client";
import { formatMeetingId, copyToClipboard, getInitials, normalizeMeetingId, generateMeetingId } from "@/lib/utils";

import React, { useState, useEffect, useCallback, useRef, useMemo, Suspense } from "react";
import { useParams, useSearchParams, useRouter } from "next/navigation";
import { useLiveKitRoom, ParticipantUI } from "@/hooks/useLiveKitRoom";
import { useAiNoteTaker } from "@/hooks/useAiNoteTaker";
import { useMeetingRecorder } from "@/hooks/useMeetingRecorder";
import { ChatMessageRecord } from "@/types/meeting";
import { SvgSymbols } from "@/components/common/SvgSymbols";
import { MeetingTopBar } from "@/components/meeting/MeetingTopBar";
import { StageView } from "@/components/meeting/StageView";
import { WhiteboardCanvas } from "@/components/meeting/WhiteboardCanvas";
import { ControlDock } from "@/components/meeting/ControlDock";
import { BottomLeftBar } from "@/components/meeting/BottomLeftBar";
import { MeetingReadyCard } from "@/components/meeting/MeetingReadyCard";
import { SidePanel } from "@/components/meeting/SidePanel";
import { ParticipantsTab, WaitingGuest } from "@/components/meeting/ParticipantsTab";
import { ChatTab } from "@/components/meeting/ChatTab";
import { NotesTab } from "@/components/meeting/NotesTab";
import { PollsTab } from "@/components/meeting/PollsTab";
import { FloatingReactions } from "@/components/meeting/FloatingReactions";
import MeetingEndedView from "@/components/meeting/MeetingEndedView";
import { getOrderedParticipants } from "@/lib/demoParticipants";

function MeetingRoomContent() {
  const router = useRouter();
  const params = useParams();
  const searchParams = useSearchParams();

  const rawMid = (params.mid as string) || searchParams.get("mid") || "";
  const [mid] = useState(() => normalizeMeetingId(rawMid) || generateMeetingId());
  const formattedMid = formatMeetingId(mid);

  const initialName = searchParams.get("name") || "You";
  const initialEmail = searchParams.get("email") || "";
  const role = searchParams.get("role") || "guest";
  const [isHost, setIsHost] = useState(role === "host" || role === "admin");
  const urlRequestId = searchParams.get("requestId") || "";
  const [requestId] = useState(() => {
    if (urlRequestId) return urlRequestId;
    if (typeof window !== "undefined") {
      return sessionStorage.getItem(`wetroo_req_${normalizeMeetingId(rawMid)}`) || "";
    }
    return "";
  });
  const [waitingRequests, setWaitingRequests] = useState<WaitingGuest[]>([]);
  const seenWaitingIdsRef = useRef<Set<string>>(new Set());
  const initialTitle = searchParams.get("title") || "Sales meeting";
  const isInstant = searchParams.get("instant") === "1";
  const initialMic = searchParams.get("mic") !== "0";
  const initialCam = searchParams.get("cam") === "1"; // Default camera off as in screenshot

  // UI States
  const [layout, setLayout] = useState<"gallery" | "speaker">("gallery");
  const [pinnedId, setPinnedId] = useState<string | null>(null);
  // Default sidebar to closed so mobile phones and desktop open directly to the meeting video
  const [isPanelOpen, setIsPanelOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<"people" | "chat" | "notes" | "polls">("people");
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const [isReadyCardOpen, setIsReadyCardOpen] = useState(false);
  const [notes, setNotes] = useState("");
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [originUrl, setOriginUrl] = useState("");
  const [stableUserId, setStableUserId] = useState("user_me");
  const [hasLeftMeeting, setHasLeftMeeting] = useState(() => {
    if (searchParams.get("ended") === "1") return true;
    if (typeof window !== "undefined") {
      // Navigating to /meeting/[mid] without ?ended=1 is an explicit join/rejoin —
      // clear any stale "left" flag from an earlier session in this tab.
      sessionStorage.removeItem(`wetroo_left_${normalizeMeetingId(rawMid)}`);
      sessionStorage.removeItem(`wetroo_left_${rawMid}`);
    }
    return false;
  });
  const [waitingRecapAfterUpload, setWaitingRecapAfterUpload] = useState(false);
  const recapFiredRef = useRef(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    let uid = localStorage.getItem("wetroo_uid");
    if (!uid) {
      uid = `user_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
      localStorage.setItem("wetroo_uid", uid);
    }
    setStableUserId(uid);
  }, []);

  const isPanelOpenRef = useRef(isPanelOpen);
  isPanelOpenRef.current = isPanelOpen;
  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;

  const handleIncomingChatMessage = useCallback((msg: ChatMessageRecord) => {
    const isViewingChat = isPanelOpenRef.current && activeTabRef.current === "chat";
    if (!isViewingChat) {
      setUnreadChatCount((prev) => prev + 1);
    }
  }, []);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3000);
  }, []);

  const handleKickSelf = useCallback(() => {
    router.push("/");
  }, [router]);

  // AI Note Taker (live speech-to-text transcript + AI summary saved to DB)
  const aiNoteTaker = useAiNoteTaker({
    meetingId: mid,
    meetingTitle: initialTitle,
    speakerName: initialName,
    speakerUserId: stableUserId,
    onToast: showToast,
  });

  const handleSaveManualNotes = useCallback(
    (html: string) => {
      setNotes(html);
      fetch("/api/notes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mid, type: "meeting", notes: html, username: initialName }),
      }).catch(() => {});
    },
    [mid, initialName]
  );

  // LiveKit hook
  const {
    roomRef,
    roomState,
    participants,
    activeSpeakerId,
    isMicOn,
    isCameraOn,
    isScreenSharing,
    localScreenTrack,
    remoteScreenTrack,
    remotePresenterName,
    isWhiteboardActive,
    chatMessages,
    floatingEmojis,
    isLocked,
    toggleLock,
    muteAll,
    isHandRaised,
    toggleHand,
    lowerParticipantHand,
    lowerAllHands,
    toggleMic,
    toggleCam,
    toggleScreenShare,
    toggleWhiteboard,
    sendChatMessage,
    sendReaction,
    broadcastData,
    registerWhiteboardListener,
    registerPollListener,
  } = useLiveKitRoom({
    mid,
    userName: initialName,
    isHost,
    requestId: requestId || undefined,
    initialMic,
    initialCam,
    meetingTitle: initialTitle,
    enabled: !hasLeftMeeting,
    onKickSelf: handleKickSelf,
    onShowToast: showToast,
    onIncomingChatMessage: handleIncomingChatMessage,
    onRequiresApproval: () => {
      router.replace(`/join?mid=${encodeURIComponent(mid)}`);
    },
    onHostResolved: (verifiedIsHost) => {
      setIsHost(verifiedIsHost);
    },
  });

  // Soft WebAudio chime when a new guest enters the waiting room
  const playWaitingChime = useCallback(() => {
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(660, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.14);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.35);
    } catch {}
  }, []);

  // Poll pending waiting-room requests while host is in the meeting
  useEffect(() => {
    if (!isHost || hasLeftMeeting) {
      setWaitingRequests([]);
      return;
    }
    let cancelled = false;
    const fetchWaiting = () => {
      fetch(`/api/waiting-room?mid=${encodeURIComponent(mid)}&mode=host`, { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (cancelled || !data?.success || !Array.isArray(data.pendingRequests)) return;
          const list: WaitingGuest[] = data.pendingRequests;
          let hasBrandNew = false;
          list.forEach((r) => {
            if (!seenWaitingIdsRef.current.has(r.request_id)) {
              seenWaitingIdsRef.current.add(r.request_id);
              hasBrandNew = true;
            }
          });
          if (hasBrandNew) {
            playWaitingChime();
          }
          setWaitingRequests(list);
        })
        .catch(() => {});
    };

    fetchWaiting();
    const interval = setInterval(fetchWaiting, 3000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [isHost, hasLeftMeeting, mid, playWaitingChime]);

  const handleAdmitGuest = useCallback(
    async (reqId: string) => {
      const guest = waitingRequests.find((r) => r.request_id === reqId);
      setWaitingRequests((prev) => prev.filter((r) => r.request_id !== reqId));
      try {
        await fetch("/api/waiting-room", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "admit", mid, requestId: reqId }),
        });
        showToast(guest ? `Admitted ${guest.guest_name}` : "Participant admitted");
      } catch {
        showToast("Failed to admit participant");
      }
    },
    [mid, waitingRequests, showToast]
  );

  const handleDenyGuest = useCallback(
    async (reqId: string) => {
      const guest = waitingRequests.find((r) => r.request_id === reqId);
      setWaitingRequests((prev) => prev.filter((r) => r.request_id !== reqId));
      try {
        await fetch("/api/waiting-room", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "deny", mid, requestId: reqId }),
        });
        showToast(guest ? `Declined ${guest.guest_name}` : "Request declined");
      } catch {
        showToast("Failed to decline request");
      }
    },
    [mid, waitingRequests, showToast]
  );

  const handleAdmitAll = useCallback(async () => {
    setWaitingRequests([]);
    try {
      await fetch("/api/waiting-room", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "admit_all", mid }),
      });
      showToast("Admitted all waiting participants");
    } catch {
      showToast("Failed to admit all participants");
    }
  }, [mid, showToast]);

  // Real Meeting Recorder + Google Drive integration (manual start, never auto-starts)
  const recorder = useMeetingRecorder({
    meetingId: mid,
    meetingTitle: initialTitle,
    roomRef,
    onToast: showToast,
  });

  useEffect(() => {
    if (typeof window !== "undefined") {
      setOriginUrl(window.location.origin);
    }
  }, []);

  // Presence heartbeat every 15 seconds (skip once user has left)
  useEffect(() => {
    if (hasLeftMeeting) return;
    const resolvedEmail =
      initialEmail ||
      (typeof window !== "undefined" ? localStorage.getItem("wetroo_email") || "" : "");

    const sendHeartbeat = () => {
      fetch("/api/participants", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "heartbeat",
          mid,
          user_id: roomRef.current?.localParticipant.identity || "user_me",
          name: initialName,
          email: resolvedEmail || undefined,
          role: isHost ? "host" : "guest",
          is_muted: isMicOn ? 0 : 1,
          is_camera_off: isCameraOn ? 0 : 1,
          hand_raised: isHandRaised ? 1 : 0,
        }),
      }).catch(() => {});
    };

    sendHeartbeat();
    const interval = setInterval(sendHeartbeat, 15000);
    return () => clearInterval(interval);
  }, [hasLeftMeeting, mid, initialName, initialEmail, isHost, isMicOn, isCameraOn, isHandRaised, roomRef]);

  // Reset unread count whenever user is actively viewing chat
  useEffect(() => {
    if (isPanelOpen && activeTab === "chat") {
      setUnreadChatCount(0);
    }
  }, [isPanelOpen, activeTab]);

  // Handle panel tab changes
  const handleToggleTab = (tab: "people" | "chat" | "notes" | "polls") => {
    if (isPanelOpen && activeTab === tab) {
      setIsPanelOpen(false);
    } else {
      setIsPanelOpen(true);
      setActiveTab(tab);
      if (tab === "chat") {
        setUnreadChatCount(0);
      }
    }
  };

  const handleSidePanelTabChange = (tab: "people" | "chat" | "notes" | "polls") => {
    setActiveTab(tab);
    if (tab === "chat") {
      setUnreadChatCount(0);
    }
  };

  // Real participants only (from LiveKit room)
  const realParticipants = useMemo(() => {
    const localLive = participants.find((p) => p.isLocal);
    const remoteLive = participants.filter((p) => !p.isLocal);

    // Update me participant
    const meParticipant: ParticipantUI = localLive
      ? {
          ...localLive,
          name: initialName || "You",
          cam: isCameraOn,
          mic: isMicOn,
          hand: isHandRaised,
          isHost: isHost,
          status: "Just now",
        }
      : {
          id: "me",
          userId: "user_me",
          name: initialName || "You",
          rawName: initialName || "You",
          isLocal: true,
          isHost: isHost,
          mic: isMicOn,
          cam: isCameraOn,
          avatar: "/img/avatars/a1.svg",
          hand: isHandRaised,
          status: "Just now",
        };

    const combined = [meParticipant, ...remoteLive];
    return getOrderedParticipants(combined, pinnedId);
  }, [
    participants,
    initialName,
    isCameraOn,
    isMicOn,
    isHandRaised,
    isHost,
    pinnedId,
  ]);

  // Active speaker from LiveKit
  const currentSpeakerId = activeSpeakerId;

  // Participant actions from side panel
  const handleToggleParticipantMic = (p: ParticipantUI) => {
    if (p.isLocal) {
      toggleMic();
      return;
    }

    if (!p.mic) {
      broadcastData("unmute_request", { targetId: p.userId, from: initialName });
      showToast(`Asked ${p.name} to unmute`);
    } else {
      if (isHost) {
        broadcastData("mute_command", { targetId: p.userId });
        showToast(`Muted ${p.name}`);
      } else {
        const audioEl = document.getElementById(`audio_${p.userId}`) as HTMLAudioElement;
        if (audioEl) {
          audioEl.muted = !audioEl.muted;
          showToast(audioEl.muted ? `Muted ${p.name} for yourself` : `Unmuted ${p.name} for yourself`);
        } else {
          showToast("Only the host can mute other participants for everyone");
        }
      }
    }
  };

  const handleToggleParticipantCam = (p: ParticipantUI) => {
    if (p.isLocal) {
      toggleCam();
      return;
    }

    if (!p.cam) {
      broadcastData("cam_request", { targetId: p.userId, from: initialName });
      showToast(`Asked ${p.name} to turn on camera`);
    } else {
      if (isHost) {
        broadcastData("stop_cam_command", { targetId: p.userId, from: initialName });
        showToast(`Asked ${p.name} to turn off camera`);
      } else {
        showToast(`${p.name}'s camera is active`);
      }
    }
  };

  const handleLowerParticipantHand = (p: ParticipantUI) => {
    lowerParticipantHand(p.userId);
  };

  const handleLowerAllHands = () => {
    lowerAllHands();
  };

  const handleMuteAll = () => {
    muteAll();
  };

  const handleToggleLock = () => {
    toggleLock();
  };

  const handleKickParticipant = (p: ParticipantUI) => {
    if (!isHost || p.isLocal) return;
    if (confirm(`Remove ${p.name} from the meeting?`)) {
      broadcastData("kick_command", { targetId: p.userId });
      showToast(`Removed ${p.name}`);
    }
  };

  const fireRecapEmailsOnce = useCallback(() => {
    if (recapFiredRef.current) return;
    recapFiredRef.current = true;
    fetch("/api/meetings/recap", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mid }),
    })
      .then((res) => res.json())
      .then((data) => {
        if (data?.sentCount > 0) {
          showToast(
            `Recap email sent to ${data.sentCount} participant${data.sentCount === 1 ? "" : "s"}`
          );
        }
      })
      .catch(() => {});
  }, [mid, showToast]);

  // If the host ended the meeting while recording was active, send recap emails
  // as soon as the Google Drive upload completes (so the recording link is included).
  useEffect(() => {
    if (!waitingRecapAfterUpload) return;
    if (recorder.isRecording || recorder.isUploading) return;
    const t = setTimeout(() => {
      setWaitingRecapAfterUpload(false);
      fireRecapEmailsOnce();
    }, 1800);
    return () => clearTimeout(t);
  }, [waitingRecapAfterUpload, recorder.isRecording, recorder.isUploading, fireRecapEmailsOnce]);

  const handleLeaveMeeting = async () => {
    if (confirm("Are you sure you want to leave this meeting?")) {
      const hadAiNotes = aiNoteTaker.isEnabled || aiNoteTaker.transcript.length > 0;
      const wasRecording = recorder.isRecording || recorder.isUploading;
      aiNoteTaker.stopNoteTaker();
      if (recorder.isRecording) {
        recorder.stopRecording();
      }

      if (roomRef.current) {
        roomRef.current.disconnect();
      }
      fetch("/api/participants", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "leave",
          mid,
          user_id: roomRef.current?.localParticipant.identity || "user_me",
        }),
      }).catch(() => {});

      if (typeof window !== "undefined") {
        sessionStorage.setItem(`wetroo_left_${mid}`, "1");
        const url = new URL(window.location.href);
        url.searchParams.set("ended", "1");
        window.history.replaceState(null, "", url.pathname + url.search);
      }
      setHasLeftMeeting(true);

      if (isHost) {
        await fetch("/api/meetings", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "end", mid }),
        }).catch(() => {});
      }

      if (hadAiNotes) {
        await aiNoteTaker.generateSummary(notes, true).catch(() => {});
      }

      if (isHost) {
        if (wasRecording) {
          setWaitingRecapAfterUpload(true);
        } else {
          fireRecapEmailsOnce();
        }
      }
    }
  };

  const handleRejoinMeeting = () => {
    if (typeof window !== "undefined") {
      sessionStorage.removeItem(`wetroo_left_${mid}`);
      const url = new URL(window.location.href);
      url.searchParams.delete("ended");
      window.location.href = url.pathname + url.search;
    } else {
      setHasLeftMeeting(false);
    }
  };

  if (hasLeftMeeting) {
    return (
      <>
        <SvgSymbols />
        <MeetingEndedView
          mid={mid}
          formattedMid={formattedMid}
          title={initialTitle}
          userName={initialName}
          aiNotes={aiNoteTaker.aiNotes}
          transcript={aiNoteTaker.transcript}
          isGeneratingNotes={aiNoteTaker.isGenerating}
          onRejoin={handleRejoinMeeting}
        />
      </>
    );
  }

  const joinUrl = `${originUrl}/${mid}`;

  const handleCopyLink = async () => {
    await copyToClipboard(joinUrl);
    showToast("Meeting link copied to clipboard");
  };

  return (
    <div className="meeting-page">
      <SvgSymbols />

      {/* Top Bar */}
      <MeetingTopBar
        title={initialTitle}
        formattedMid={formattedMid}
        isLocked={isLocked}
        isRecording={recorder.isRecording}
        isUploadingRecording={recorder.isUploading}
        layout={layout}
        onLayoutChange={setLayout}
        isWhiteboardActive={isWhiteboardActive}
        onToggleWhiteboard={() => toggleWhiteboard()}
        isPanelOpen={isPanelOpen}
        onTogglePanel={() => setIsPanelOpen(!isPanelOpen)}
        userName={initialName}
        isHost={isHost}
        onCopyMid={() => {
          handleCopyLink();
          setIsReadyCardOpen(true);
        }}
      />

      <div className="room">
        {/* Main Stage */}
        <main className="stage" id="stage">
          {/* 1. Gallery / Speaker / Share Views */}
          {!isWhiteboardActive ? (
            <StageView
              layout={layout}
              participants={realParticipants}
              activeSpeakerId={currentSpeakerId}
              pinnedId={pinnedId}
              onTogglePin={(id) => setPinnedId(pinnedId === id ? null : id)}
              isScreenSharing={isScreenSharing}
              screenTrack={isScreenSharing ? localScreenTrack : remoteScreenTrack}
              remotePresenterName={remotePresenterName}
              onStopScreenShare={toggleScreenShare}
            />
          ) : (
            /* 2. Dual-Layer Interactive Whiteboard View */
            <section className="view view-board active" id="viewBoard">
              <WhiteboardCanvas
                meetingId={mid}
                userId={roomRef.current?.localParticipant?.identity || stableUserId}
                userName={initialName}
                isHost={isHost}
                onClose={() => toggleWhiteboard(false)}
                broadcastAction={(action) => broadcastData("whiteboard", action)}
                registerActionListener={registerWhiteboardListener}
              />
            </section>
          )}

          {/* Floating Reactions Layer */}
          <FloatingReactions reactions={floatingEmojis} />

          {/* Control Dock */}
          <ControlDock
            isMicOn={isMicOn}
            onToggleMic={toggleMic}
            isCameraOn={isCameraOn}
            onToggleCam={toggleCam}
            isScreenSharing={isScreenSharing}
            onToggleScreenShare={toggleScreenShare}
            isWhiteboardActive={isWhiteboardActive}
            onToggleWhiteboard={() => toggleWhiteboard()}
            participantCount={realParticipants.length}
            unreadChatCount={unreadChatCount}
            isPanelOpen={isPanelOpen}
            activeTab={activeTab}
            onToggleTab={handleToggleTab}
            onSendReaction={sendReaction}
            onLeaveMeeting={handleLeaveMeeting}
            isRecording={recorder.isRecording}
            isRecordingPaused={recorder.isPaused}
            isRecordingUploading={recorder.isUploading}
            recordSeconds={recorder.recordSeconds}
            onStartRecording={recorder.startRecording}
            onTogglePauseRecording={recorder.togglePauseRecording}
            onStopRecording={recorder.stopRecording}
            isHandRaised={isHandRaised}
            onToggleHand={() => {
              toggleHand();
              if (!isHandRaised) sendReaction("✋");
            }}
            layout={layout}
            onToggleLayout={() => setLayout((l) => (l === "gallery" ? "speaker" : "gallery"))}
            onOpenInfo={() => {
              handleCopyLink();
              setIsReadyCardOpen(true);
            }}
            isLocked={isLocked}
            onToggleLock={handleToggleLock}
            isAiNotesEnabled={aiNoteTaker.isEnabled}
            onToggleAiNotes={() => {
              const turningOn = !aiNoteTaker.isEnabled;
              aiNoteTaker.toggleEnabled();
              if (turningOn) {
                setActiveTab("notes");
                setIsPanelOpen(true);
              }
            }}
          />

          {/* Bottom Left Bar */}
          <BottomLeftBar
            formattedMid={formattedMid}
            onOpenCard={() => {
              handleCopyLink();
              setIsReadyCardOpen(true);
            }}
          />

          {/* "Your meeting's ready" Google Meet Popup Card */}
          <MeetingReadyCard
            isOpen={isReadyCardOpen}
            onClose={() => setIsReadyCardOpen(false)}
            joinUrl={joinUrl}
            onCopyInfo={handleCopyLink}
          />
        </main>

        {/* Side Panel */}
        <SidePanel
          isOpen={isPanelOpen}
          onClose={() => setIsPanelOpen(false)}
          activeTab={activeTab}
          onChangeTab={handleSidePanelTabChange}
          meetingTitle={initialTitle}
          participantCount={realParticipants.length}
          unreadChatCount={unreadChatCount}
        >
          {activeTab === "people" && (
            <section className="pane active" data-pane="people">
              <ParticipantsTab
                participants={realParticipants}
                isHost={isHost}
                isLocked={isLocked}
                currentUserId={roomRef.current?.localParticipant.identity || "user_me"}
                waitingRequests={waitingRequests}
                onAdmitGuest={handleAdmitGuest}
                onDenyGuest={handleDenyGuest}
                onAdmitAll={handleAdmitAll}
                onToggleCam={handleToggleParticipantCam}
                onToggleMic={handleToggleParticipantMic}
                onKick={handleKickParticipant}
                onLowerHand={handleLowerParticipantHand}
                onLowerAllHands={handleLowerAllHands}
                onMuteAll={handleMuteAll}
                onToggleLock={handleToggleLock}
                onInvite={() => {
                  handleCopyLink();
                  setIsReadyCardOpen(true);
                }}
              />
            </section>
          )}

          {activeTab === "chat" && (
            <section className="pane active" data-pane="chat">
              <ChatTab
                messages={chatMessages}
                participants={realParticipants}
                currentUserId={roomRef.current?.localParticipant.identity || "user_me"}
                onSendMessage={(text, toUserId) => sendChatMessage(text, toUserId)}
              />
            </section>
          )}

          {activeTab === "notes" && (
            <section className="pane active" data-pane="notes">
              <NotesTab
                notes={notes}
                onChangeNotes={handleSaveManualNotes}
                isAiEnabled={aiNoteTaker.isEnabled}
                isListening={aiNoteTaker.isListening}
                isSupported={aiNoteTaker.isSupported}
                isGenerating={aiNoteTaker.isGenerating}
                interimText={aiNoteTaker.interimText}
                transcript={aiNoteTaker.transcript}
                aiNotes={aiNoteTaker.aiNotes}
                statusError={aiNoteTaker.statusError}
                onToggleAi={aiNoteTaker.toggleEnabled}
                onGenerateAiNotes={() => aiNoteTaker.generateSummary(notes)}
                onShowToast={showToast}
              />
            </section>
          )}

          {activeTab === "polls" && (
            <section className="pane active" data-pane="polls">
              <PollsTab
                meetingId={mid}
                userId={roomRef.current?.localParticipant?.identity || stableUserId}
                userName={initialName}
                isHost={isHost}
                onBroadcastPollUpdate={() => broadcastData("poll_update", {})}
                registerPollListener={registerPollListener}
              />
            </section>
          )}
        </SidePanel>
      </div>

      {/* Recording stopped: Google Drive not connected or upload failed */}
      {recorder.hasPendingRecording && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.55)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 10000,
          }}
        >
          <div
            style={{
              background: "#fff",
              borderRadius: 14,
              padding: "24px 26px",
              width: "min(440px, 92vw)",
              boxShadow: "0 12px 32px rgba(9,1,39,0.18)",
              color: "#0F172A",
              fontFamily: "inherit",
            }}
          >
            <h3 style={{ margin: "0 0 8px", fontSize: 17 }}>
              {recorder.uploadError ? "Could not save to Google Drive" : "Save recording to Google Drive?"}
            </h3>
            <p
              style={{
                margin: "0 0 18px",
                fontSize: 13,
                color: "#64748B",
                lineHeight: 1.5,
                overflowWrap: "anywhere",
                wordBreak: "break-word",
              }}
            >
              {recorder.uploadError
                ? recorder.uploadError
                : recorder.gdrive.authenticated
                  ? "Google Drive is not connected. Connect it to save this recording in a date-wise folder (Wetroo Meet Recordings/YYYY-MM-DD), or download it to this device."
                  : "Sign in with your Wetroo account on the home page to save recordings to Google Drive. You can download this recording now."}
            </p>
            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", flexWrap: "wrap" }}>
              <button
                type="button"
                className="gm-safety-btn"
                onClick={recorder.downloadPendingRecording}
              >
                Download locally
              </button>
              {recorder.uploadError && recorder.gdrive.connected && (
                <button
                  type="button"
                  className="gm-safety-btn"
                  style={{ background: "#0F172A", color: "#fff", borderColor: "#0F172A" }}
                  onClick={recorder.retryPendingUpload}
                >
                  Retry Drive Save
                </button>
              )}
              {recorder.gdrive.authenticated && (
                <button
                  type="button"
                  className="gm-safety-btn"
                  style={{ background: "#6C2BD9", color: "#fff", borderColor: "#6C2BD9" }}
                  onClick={recorder.connectGoogleDrive}
                >
                  {recorder.uploadError ? "Reconnect Google Drive" : "Connect Google Drive"}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Google Meet–Style Floating Waiting Room Notification for Host */}
      {isHost && waitingRequests.length > 0 && (
        <div
          style={{
            position: "fixed",
            bottom: "92px",
            right: "22px",
            width: "min(380px, calc(100vw - 32px))",
            background: "#ffffff",
            color: "#1f1f1f",
            borderRadius: "16px",
            padding: "18px 20px 16px",
            boxShadow: "0 12px 36px rgba(0, 0, 0, 0.28), 0 2px 6px rgba(0, 0, 0, 0.12)",
            border: "1px solid #e3e3e3",
            zIndex: 9998,
            fontFamily: "inherit",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              marginBottom: "14px",
            }}
          >
            <div style={{ fontSize: "15.5px", fontWeight: 500, color: "#1f1f1f", letterSpacing: "-0.01em" }}>
              {waitingRequests.length === 1
                ? "Someone wants to join this call"
                : `${waitingRequests.length} people want to join this call`}
            </div>
            <button
              type="button"
              onClick={() => {
                setIsPanelOpen(true);
                setActiveTab("people");
              }}
              title="View in People panel"
              style={{
                background: "transparent",
                border: "none",
                color: "#5f6368",
                fontSize: "13px",
                fontWeight: 500,
                cursor: "pointer",
                padding: "4px 8px",
                borderRadius: "9999px",
              }}
            >
              View
            </button>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            {waitingRequests.slice(0, 3).map((req) => (
              <div
                key={req.request_id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "12px",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "11px", minWidth: 0, flex: 1 }}>
                  <div
                    style={{
                      width: "38px",
                      height: "38px",
                      borderRadius: "50%",
                      background: "#1a73e8",
                      color: "#ffffff",
                      fontSize: "14px",
                      fontWeight: 600,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                    }}
                  >
                    {getInitials(req.guest_name || "G")}
                  </div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div
                      style={{
                        fontSize: "14px",
                        fontWeight: 500,
                        color: "#1f1f1f",
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                      }}
                    >
                      {req.guest_name}
                    </div>
                    <div
                      style={{
                        fontSize: "12px",
                        color: "#5f6368",
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                      }}
                    >
                      {req.guest_email || "External guest"}
                    </div>
                  </div>
                </div>

                {waitingRequests.length > 1 && (
                  <div style={{ display: "flex", gap: "4px", flexShrink: 0 }}>
                    <button
                      type="button"
                      onClick={() => handleDenyGuest(req.request_id)}
                      style={{
                        background: "transparent",
                        color: "#5f6368",
                        border: "none",
                        borderRadius: "9999px",
                        padding: "6px 10px",
                        fontSize: "12.5px",
                        fontWeight: 500,
                        cursor: "pointer",
                      }}
                    >
                      Deny
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAdmitGuest(req.request_id)}
                      style={{
                        background: "#c2e7ff",
                        color: "#001d35",
                        border: "none",
                        borderRadius: "9999px",
                        padding: "6px 12px",
                        fontSize: "12.5px",
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      Admit
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>

          <div
            style={{
              display: "flex",
              justifyContent: "flex-end",
              alignItems: "center",
              gap: "8px",
              marginTop: "16px",
              paddingTop: waitingRequests.length > 1 ? "12px" : "0px",
              borderTop: waitingRequests.length > 1 ? "1px solid #f1f3f4" : "none",
            }}
          >
            {waitingRequests.length === 1 ? (
              <>
                <button
                  type="button"
                  onClick={() => handleDenyGuest(waitingRequests[0].request_id)}
                  style={{
                    background: "transparent",
                    color: "#0b57d0",
                    border: "none",
                    borderRadius: "9999px",
                    padding: "8px 16px",
                    fontSize: "13.5px",
                    fontWeight: 500,
                    cursor: "pointer",
                  }}
                >
                  Deny entry
                </button>
                <button
                  type="button"
                  onClick={() => handleAdmitGuest(waitingRequests[0].request_id)}
                  style={{
                    background: "#c2e7ff",
                    color: "#001d35",
                    border: "none",
                    borderRadius: "9999px",
                    padding: "8px 20px",
                    fontSize: "13.5px",
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  Admit
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={handleAdmitAll}
                style={{
                  background: "#0b57d0",
                  color: "#ffffff",
                  border: "none",
                  borderRadius: "9999px",
                  padding: "8px 20px",
                  fontSize: "13.5px",
                  fontWeight: 500,
                  cursor: "pointer",
                }}
              >
                Admit all ({waitingRequests.length})
              </button>
            )}
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toastMessage && (
        <div
          style={{
            position: "fixed",
            bottom: "84px",
            left: "50%",
            transform: "translateX(-50%)",
            background: "rgba(15, 23, 42, 0.9)",
            color: "#fff",
            padding: "8px 18px",
            borderRadius: "20px",
            fontSize: "13px",
            fontWeight: 500,
            zIndex: 9999,
            pointerEvents: "none",
            boxShadow: "0 4px 12px rgba(0,0,0,0.15)",
            animation: "fadeIn 0.2s ease-out",
          }}
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
}

export default function MeetingRoomPage() {
  return (
    <Suspense
      fallback={
        <div
          style={{
            minHeight: "100vh",
            display: "grid",
            placeItems: "center",
            background: "#0c1527",
            color: "#fff",
          }}
        >
          Loading meeting...
        </div>
      }
    >
      <MeetingRoomContent />
    </Suspense>
  );
}
