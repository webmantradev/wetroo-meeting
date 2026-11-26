"use client";

import React, { useState, useEffect, useCallback, useRef, Suspense } from "react";
import { useParams, useSearchParams, useRouter } from "next/navigation";
import { useLiveKitRoom, ParticipantUI } from "@/hooks/useLiveKitRoom";
import { ChatMessageRecord } from "@/types/meeting";
import { SvgSymbols } from "@/components/common/SvgSymbols";
import { MeetingTopBar } from "@/components/meeting/MeetingTopBar";
import { StageView } from "@/components/meeting/StageView";
import { WhiteboardCanvas } from "@/components/meeting/WhiteboardCanvas";
import { ControlDock } from "@/components/meeting/ControlDock";
import { BottomLeftBar } from "@/components/meeting/BottomLeftBar";
import { MeetingReadyCard } from "@/components/meeting/MeetingReadyCard";
import { SidePanel } from "@/components/meeting/SidePanel";
import { ParticipantsTab } from "@/components/meeting/ParticipantsTab";
import { ChatTab } from "@/components/meeting/ChatTab";
import { NotesTab } from "@/components/meeting/NotesTab";
import { FloatingReactions } from "@/components/meeting/FloatingReactions";
import { formatMeetingId, copyToClipboard } from "@/lib/utils";

function MeetingRoomContent() {
  const router = useRouter();
  const params = useParams();
  const searchParams = useSearchParams();

  const rawMid = (params.mid as string) || searchParams.get("mid") || "4829153307";
  const mid = rawMid.replace(/\D/g, "");
  const formattedMid = formatMeetingId(mid);

  const initialName = searchParams.get("name") || "You";
  const role = searchParams.get("role") || "guest";
  const isHost = role === "host" || role === "admin";
  const initialTitle = searchParams.get("title") || "Sales meeting";
  const isInstant = searchParams.get("instant") === "1";
  const initialMic = searchParams.get("mic") !== "0";
  const initialCam = searchParams.get("cam") !== "0";

  // UI States
  const [layout, setLayout] = useState<"gallery" | "speaker">("gallery");
  const [pinnedId, setPinnedId] = useState<string | null>(null);
  const [isPanelOpen, setIsPanelOpen] = useState(true);
  const [activeTab, setActiveTab] = useState<"people" | "chat" | "notes">("people");
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const [isReadyCardOpen, setIsReadyCardOpen] = useState(isInstant || isHost);
  const [notes, setNotes] = useState("");
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [originUrl, setOriginUrl] = useState("");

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
    toggleMic,
    toggleCam,
    toggleScreenShare,
    toggleWhiteboard,
    sendChatMessage,
    sendReaction,
    broadcastData,
    registerWhiteboardListener,
  } = useLiveKitRoom({
    mid,
    userName: initialName,
    isHost,
    initialMic,
    initialCam,
    meetingTitle: initialTitle,
    onKickSelf: handleKickSelf,
    onShowToast: showToast,
    onIncomingChatMessage: handleIncomingChatMessage,
  });

  useEffect(() => {
    if (typeof window !== "undefined") {
      setOriginUrl(window.location.origin);
    }
  }, []);

  // Presence heartbeat every 15 seconds
  useEffect(() => {
    const sendHeartbeat = () => {
      fetch("/api/participants", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "heartbeat",
          mid,
          user_id: roomRef.current?.localParticipant.identity || "user_me",
          name: initialName,
          role: isHost ? "host" : "guest",
          is_muted: isMicOn ? 0 : 1,
          is_camera_off: isCameraOn ? 0 : 1,
          hand_raised: 0,
        }),
      }).catch(() => {});
    };

    sendHeartbeat();
    const interval = setInterval(sendHeartbeat, 15000);
    return () => clearInterval(interval);
  }, [mid, initialName, isHost, isMicOn, isCameraOn, roomRef]);

  // Reset unread count whenever user is actively viewing chat
  useEffect(() => {
    if (isPanelOpen && activeTab === "chat") {
      setUnreadChatCount(0);
    }
  }, [isPanelOpen, activeTab]);

  // Handle panel tab changes
  const handleToggleTab = (tab: "people" | "chat" | "notes") => {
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

  const handleSidePanelTabChange = (tab: "people" | "chat" | "notes") => {
    setActiveTab(tab);
    if (tab === "chat") {
      setUnreadChatCount(0);
    }
  };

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

  const handleKickParticipant = (p: ParticipantUI) => {
    if (!isHost || p.isLocal) return;
    if (confirm(`Remove ${p.name} from the meeting?`)) {
      broadcastData("kick_command", { targetId: p.userId });
      showToast(`Removed ${p.name}`);
    }
  };

  const handleLeaveMeeting = () => {
    if (confirm("Are you sure you want to leave this meeting?")) {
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
      router.push("/");
    }
  };

  const joinUrl = `${originUrl}/join?mid=${mid}`;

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
              participants={participants}
              activeSpeakerId={activeSpeakerId}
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
                userId={roomRef.current?.localParticipant.identity || "user_me"}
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
            participantCount={participants.length}
            unreadChatCount={unreadChatCount}
            isPanelOpen={isPanelOpen}
            activeTab={activeTab}
            onToggleTab={handleToggleTab}
            onSendReaction={sendReaction}
            onLeaveMeeting={handleLeaveMeeting}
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
          participantCount={participants.length}
          unreadChatCount={unreadChatCount}
        >
          {activeTab === "people" && (
            <section className="pane active" data-pane="people">
              <ParticipantsTab
                participants={participants}
                isHost={isHost}
                currentUserId={roomRef.current?.localParticipant.identity || "user_me"}
                onToggleCam={handleToggleParticipantCam}
                onToggleMic={handleToggleParticipantMic}
                onKick={handleKickParticipant}
              />
            </section>
          )}

          {activeTab === "chat" && (
            <section className="pane active" data-pane="chat">
              <ChatTab
                messages={chatMessages}
                participants={participants}
                currentUserId={roomRef.current?.localParticipant.identity || "user_me"}
                onSendMessage={(text, toUserId) => sendChatMessage(text, toUserId)}
              />
            </section>
          )}

          {activeTab === "notes" && (
            <section className="pane active" data-pane="notes">
              <NotesTab notes={notes} onChangeNotes={setNotes} />
            </section>
          )}
        </SidePanel>
      </div>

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

export default function MeetingPage() {
  return (
    <Suspense
      fallback={
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            height: "100vh",
            background: "#1E1F20",
            color: "#fff",
            fontSize: "16px",
          }}
        >
          Loading Wetroo Meet…
        </div>
      }
    >
      <MeetingRoomContent />
    </Suspense>
  );
}
