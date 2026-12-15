"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import {
  Room,
  RoomEvent,
  Track,
  RemoteParticipant,
} from "livekit-client";
import { WhiteboardAction } from "@/types/whiteboard";
import { ChatMessageRecord } from "@/types/meeting";

export interface ParticipantUI {
  id: string;
  userId: string;
  name: string;
  rawName: string;
  isLocal: boolean;
  isHost: boolean;
  mic: boolean;
  cam: boolean;
  avatar: string;
  hand: boolean;
  status?: string;
  cohost?: boolean;
  camTrack?: any;
}

interface UseLiveKitRoomProps {
  mid: string;
  userName: string;
  isHost: boolean;
  requestId?: string;
  initialMic: boolean;
  initialCam: boolean;
  meetingTitle: string;
  enabled?: boolean;
  onKickSelf: () => void;
  onShowToast: (msg: string) => void;
  onIncomingChatMessage?: (msg: ChatMessageRecord) => void;
  onRequiresApproval?: () => void;
  onHostResolved?: (verifiedIsHost: boolean) => void;
}

export function useLiveKitRoom({
  mid,
  userName,
  isHost,
  requestId,
  initialMic,
  initialCam,
  meetingTitle,
  enabled = true,
  onKickSelf,
  onShowToast,
  onIncomingChatMessage,
  onRequiresApproval,
  onHostResolved,
}: UseLiveKitRoomProps) {
  const roomRef = useRef<Room | null>(null);
  const [roomState, setRoomState] = useState<"connecting" | "connected" | "disconnected">("connecting");
  const [participants, setParticipants] = useState<ParticipantUI[]>([]);
  const [activeSpeakerId, setActiveSpeakerId] = useState<string | null>(null);

  // Hardware states & refs to prevent unwanted effect re-triggers
  const [isMicOn, setIsMicOn] = useState(initialMic);
  const [isCameraOn, setIsCameraOn] = useState(initialCam);
  const isMicOnRef = useRef(initialMic);
  const isCameraOnRef = useRef(initialCam);
  isMicOnRef.current = isMicOn;
  isCameraOnRef.current = isCameraOn;

  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [localScreenTrack, setLocalScreenTrack] = useState<any>(null);
  const [remoteScreenTrack, setRemoteScreenTrack] = useState<any>(null);
  const [remotePresenterName, setRemotePresenterName] = useState("");

  // Whiteboard state
  const [isWhiteboardActive, setIsWhiteboardActive] = useState(false);
  const [whiteboardCollab, setWhiteboardCollab] = useState(false);

  // Chat & Reactions
  const [chatMessages, setChatMessages] = useState<ChatMessageRecord[]>([]);
  const [floatingEmojis, setFloatingEmojis] = useState<{ id: string; emoji: string; left: number; sender?: string }[]>([]);
  const [isLocked, setIsLocked] = useState(false);
  const isLockedRef = useRef(false);
  isLockedRef.current = isLocked;

  // Hand tracking state
  const [raisedHands, setRaisedHands] = useState<Record<string, boolean>>({});
  const raisedHandsRef = useRef<Record<string, boolean>>({});
  const [isHandRaised, setIsHandRaised] = useState(false);
  const isHandRaisedRef = useRef(false);
  isHandRaisedRef.current = isHandRaised;

  // Listener callbacks for Whiteboard DataChannel
  const whiteboardListenersRef = useRef<((action: WhiteboardAction) => void)[]>([]);
  const pollListenersRef = useRef<(() => void)[]>([]);

  const registerPollListener = useCallback((cb: () => void) => {
    pollListenersRef.current.push(cb);
    return () => {
      pollListenersRef.current = pollListenersRef.current.filter((l) => l !== cb);
    };
  }, []);

  // Function refs
  const onKickSelfRef = useRef(onKickSelf);
  onKickSelfRef.current = onKickSelf;
  const onShowToastRef = useRef(onShowToast);
  onShowToastRef.current = onShowToast;
  const onIncomingChatMessageRef = useRef(onIncomingChatMessage);
  onIncomingChatMessageRef.current = onIncomingChatMessage;
  const onRequiresApprovalRef = useRef(onRequiresApproval);
  onRequiresApprovalRef.current = onRequiresApproval;
  const onHostResolvedRef = useRef(onHostResolved);
  onHostResolvedRef.current = onHostResolved;

  const registerWhiteboardListener = useCallback((cb: (action: WhiteboardAction) => void) => {
    whiteboardListenersRef.current.push(cb);
    return () => {
      whiteboardListenersRef.current = whiteboardListenersRef.current.filter((l) => l !== cb);
    };
  }, []);

  // Broadcast data over reliable LiveKit DataChannel
  const broadcastData = useCallback((topic: string, payloadObj: any) => {
    if (!roomRef.current || roomRef.current.state !== "connected") return;
    try {
      const payload = new TextEncoder().encode(JSON.stringify(payloadObj));
      roomRef.current.localParticipant.publishData(payload, {
        reliable: true,
        topic,
      });
    } catch (e) {
      console.warn(`Error broadcasting on topic ${topic}:`, e);
    }
  }, []);

  // Synchronize participants list
  const syncParticipants = useCallback(() => {
    const room = roomRef.current;
    if (!room) return;

    const list: ParticipantUI[] = [];

    // Local participant
    const local = room.localParticipant;
    const localCamPub = local?.getTrackPublication(Track.Source.Camera);

    list.push({
      id: "me",
      userId: local ? local.identity : "user_me",
      name: `${userName} (You)`,
      rawName: userName,
      isLocal: true,
      isHost,
      mic: isMicOnRef.current,
      cam: isCameraOnRef.current,
      avatar: "/img/avatars/a1.svg",
      hand: Boolean(raisedHandsRef.current[local?.identity || "user_me"] || isHandRaisedRef.current),
      camTrack: localCamPub?.track,
    });

    // Remote participants
    room.remoteParticipants?.forEach((p: RemoteParticipant) => {
      const camPub = p.getTrackPublication(Track.Source.Camera);
      const micPub = p.getTrackPublication(Track.Source.Microphone);
      const hasMic = typeof p.isMicrophoneEnabled === "boolean" ? p.isMicrophoneEnabled : micPub ? !micPub.isMuted : false;
      const hasCam = typeof p.isCameraEnabled === "boolean" ? p.isCameraEnabled : camPub ? !camPub.isMuted : false;

      let meta: any = {};
      try {
        meta = JSON.parse(p.metadata || "{}");
      } catch {}

      const avatarNum = ((Math.abs(p.identity.split("").reduce((a, b) => a + b.charCodeAt(0), 0)) % 30) + 2);

      list.push({
        id: p.identity,
        userId: p.identity,
        name: p.name || "Participant",
        rawName: p.name || "Participant",
        isLocal: false,
        isHost: Boolean(meta.isHost),
        mic: hasMic,
        cam: hasCam,
        avatar: `/img/avatars/a${avatarNum}.svg`,
        hand: Boolean(raisedHandsRef.current[p.identity]),
        camTrack: camPub?.track,
      });
    });

    setParticipants(list);
  }, [userName, isHost]);

  const syncParticipantsRef = useRef(syncParticipants);
  syncParticipantsRef.current = syncParticipants;

  // Connect to LiveKit SFU Room ONCE per meeting session
  useEffect(() => {
    if (!enabled) {
      setRoomState("disconnected");
      return;
    }
    let isCancelled = false;
    let activeRoom: Room | null = null;

    const connectToRoom = async () => {
      try {
        const tokenParams = new URLSearchParams({
          room: mid,
          username: userName,
          isHost: String(isHost),
          title: meetingTitle,
        });
        if (requestId) {
          tokenParams.set("requestId", requestId);
        }
        const tokenRes = await fetch(`/api/token?${tokenParams.toString()}`);
        const tokenData = await tokenRes.json();

        if (isCancelled) return;
        if (tokenData.requiresApproval) {
          setRoomState("disconnected");
          onRequiresApprovalRef.current?.();
          return;
        }
        if (!tokenData.success || !tokenData.token) {
          onShowToastRef.current(`Failed to join: ${tokenData.error || "Access denied"}`);
          setRoomState("disconnected");
          return;
        }

        if (typeof tokenData.isHost === "boolean") {
          onHostResolvedRef.current?.(tokenData.isHost);
        }

        setIsLocked(Boolean(tokenData.meeting?.is_locked));

        const room = new Room({
          adaptiveStream: true,
          dynacast: true,
        });

        activeRoom = room;
        roomRef.current = room;

        // 1. Remote media tracks
        room.on(RoomEvent.TrackSubscribed, (track, publication, participant) => {
          if (track.source === Track.Source.Microphone) {
            const audioEl = track.attach();
            audioEl.id = `audio_${participant.identity}`;
            audioEl.style.display = "none";
            document.body.appendChild(audioEl);
          } else if (track.source === Track.Source.ScreenShare) {
            setRemoteScreenTrack(track);
            setRemotePresenterName(participant.name || "Presenter");
          }
          syncParticipantsRef.current?.();
        });

        room.on(RoomEvent.TrackUnsubscribed, (track, publication, participant) => {
          track.detach();
          if (track.source === Track.Source.ScreenShare) {
            setRemoteScreenTrack(null);
            setRemotePresenterName("");
          }
          if (track.source === Track.Source.Microphone) {
            const el = document.getElementById(`audio_${participant.identity}`);
            el?.remove();
          }
          syncParticipantsRef.current?.();
        });

        room.on(RoomEvent.LocalTrackUnpublished, (publication) => {
          if (publication.source === Track.Source.ScreenShare) {
            setIsScreenSharing(false);
            setLocalScreenTrack(null);
          }
        });

        // 2. DataChannel topics handling
        room.on(RoomEvent.DataReceived, (payload: Uint8Array, participant, kind, topic) => {
          try {
            const text = new TextDecoder().decode(payload);
            const data = JSON.parse(text);

            if (topic === "whiteboard") {
              whiteboardListenersRef.current.forEach((cb) => cb(data));
            } else if (topic === "poll_update") {
              pollListenersRef.current.forEach((cb) => cb());
            } else if (topic === "whiteboard_toggle") {
              setIsWhiteboardActive(Boolean(data.active));
              if (typeof data.collaborative === "boolean") {
                setWhiteboardCollab(data.collaborative);
              }
              onShowToastRef.current(data.active ? "Host opened the whiteboard" : "Host closed the whiteboard");
            } else if (topic === "chat") {
              setChatMessages((prev) => [...prev, data]);
              onIncomingChatMessageRef.current?.(data);
            } else if (topic === "reaction") {
              const emoji = data.emoji || "👍";
              const sender = data.sender || "";
              const id = `em_${Date.now()}_${Math.random()}`;
              const left = 18 + Math.random() * 64;
              setFloatingEmojis((prev) => [...prev, { id, emoji, left, sender }]);
              setTimeout(() => {
                setFloatingEmojis((prev) => prev.filter((item) => item.id !== id));
              }, 2700);
            } else if (topic === "mute_command" || topic === "mute_all_command") {
              if (data.targetId === "all" || topic === "mute_all_command") {
                if (!isHost) {
                  room.localParticipant.setMicrophoneEnabled(false).catch(() => {});
                  setIsMicOn(false);
                  isMicOnRef.current = false;
                  syncParticipantsRef.current?.();
                  onShowToastRef.current("The host muted all participants");
                }
              } else if (String(data.targetId) === String(room.localParticipant.identity)) {
                room.localParticipant.setMicrophoneEnabled(false).catch(() => {});
                setIsMicOn(false);
                isMicOnRef.current = false;
                syncParticipantsRef.current?.();
                onShowToastRef.current("The host muted your microphone");
              }
            } else if (topic === "hand_state") {
              const uId = String(data.userId);
              const isH = Boolean(data.hand);
              raisedHandsRef.current[uId] = isH;
              setRaisedHands({ ...raisedHandsRef.current });
              syncParticipantsRef.current?.();
              if (isH) {
                onShowToastRef.current(`${data.name || "A participant"} raised hand ✋`);
              }
            } else if (topic === "lower_hand_command") {
              const myId = String(room.localParticipant.identity);
              if (String(data.targetId) === myId || data.targetId === "all") {
                setIsHandRaised(false);
                isHandRaisedRef.current = false;
                raisedHandsRef.current[myId] = false;
                setRaisedHands({ ...raisedHandsRef.current });
                syncParticipantsRef.current?.();
                onShowToastRef.current("The host lowered your hand");
              }
            } else if (topic === "lower_all_hands") {
              raisedHandsRef.current = {};
              setRaisedHands({});
              setIsHandRaised(false);
              isHandRaisedRef.current = false;
              syncParticipantsRef.current?.();
              onShowToastRef.current("All hands have been lowered");
            } else if (topic === "lock_state") {
              const locked = Boolean(data.locked);
              setIsLocked(locked);
              isLockedRef.current = locked;
              onShowToastRef.current(locked ? "The host locked the meeting" : "The host unlocked the meeting");
            } else if (topic === "unmute_request") {
              if (String(data.targetId) === String(room.localParticipant.identity)) {
                if (confirm(`${data.from || "A participant"} requested you to unmute your microphone. Unmute now?`)) {
                  room.localParticipant.setMicrophoneEnabled(true).catch(() => {});
                  setIsMicOn(true);
                  isMicOnRef.current = true;
                  syncParticipantsRef.current?.();
                }
              }
            } else if (topic === "cam_request") {
              if (String(data.targetId) === String(room.localParticipant.identity)) {
                if (confirm(`${data.from || "A participant"} requested you to turn on your camera. Turn on now?`)) {
                  room.localParticipant.setCameraEnabled(true).catch(() => {});
                  setIsCameraOn(true);
                  isCameraOnRef.current = true;
                  syncParticipantsRef.current?.();
                }
              }
            } else if (topic === "stop_cam_command") {
              if (String(data.targetId) === String(room.localParticipant.identity)) {
                room.localParticipant.setCameraEnabled(false).catch(() => {});
                setIsCameraOn(false);
                isCameraOnRef.current = false;
                syncParticipantsRef.current?.();
                onShowToastRef.current("The host asked you to turn off your camera");
              }
            } else if (topic === "kick_command") {
              if (String(data.targetId) === String(room.localParticipant.identity)) {
                alert("You have been removed from the meeting by the host.");
                room.disconnect();
                onKickSelfRef.current();
              }
            } else if (topic === "participant_state") {
              syncParticipantsRef.current?.();
            }
          } catch (e) {
            console.warn("DataChannel message parse error:", e);
          }
        });

        // 3. Room participant state listeners
        room.on(RoomEvent.ParticipantConnected, (p) => {
          onShowToastRef.current(`${p.name || "A participant"} joined`);
          syncParticipantsRef.current?.();
        });

        room.on(RoomEvent.ParticipantDisconnected, (p) => {
          onShowToastRef.current(`${p.name || "A participant"} left`);
          const el = document.getElementById(`audio_${p.identity}`);
          el?.remove();
          syncParticipantsRef.current?.();
        });

        room.on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
          setActiveSpeakerId(speakers.length ? speakers[0].identity : null);
        });

        room.on(RoomEvent.TrackPublished, () => syncParticipantsRef.current?.());
        room.on(RoomEvent.TrackUnpublished, () => syncParticipantsRef.current?.());
        room.on(RoomEvent.TrackMuted, () => syncParticipantsRef.current?.());
        room.on(RoomEvent.TrackUnmuted, () => syncParticipantsRef.current?.());
        room.on(RoomEvent.LocalTrackPublished, () => syncParticipantsRef.current?.());
        room.on(RoomEvent.LocalTrackUnpublished, () => syncParticipantsRef.current?.());

        // Connect room
        await room.connect(tokenData.url, tokenData.token);
        if (isCancelled) {
          room.disconnect();
          return;
        }

        setRoomState("connected");
        onShowToastRef.current("Connected to meeting room");

        // Publish local mic and cam if enabled
        if (initialMic) {
          room.localParticipant.setMicrophoneEnabled(true).catch((e) => {
            console.warn("Microphone enable error:", e);
            setIsMicOn(false);
            isMicOnRef.current = false;
            syncParticipantsRef.current?.();
          });
        }
        if (initialCam) {
          room.localParticipant.setCameraEnabled(true).catch((e) => {
            console.warn("Camera enable error:", e);
            setIsCameraOn(false);
            isCameraOnRef.current = false;
            syncParticipantsRef.current?.();
          });
        }

        syncParticipantsRef.current?.();
      } catch (err: any) {
        console.error("Room connection failure:", err);
        setRoomState("disconnected");
        onShowToastRef.current(`Failed to connect: ${err.message}`);
      }
    };

    connectToRoom();

    return () => {
      isCancelled = true;
      activeRoom?.disconnect();
    };
  }, [mid, userName, isHost, meetingTitle, initialMic, initialCam, enabled]);

  // Hardware control: Mic
  const toggleMic = useCallback(async () => {
    const room = roomRef.current;
    if (!room) return;
    const next = !isMicOnRef.current;
    isMicOnRef.current = next;
    setIsMicOn(next);

    try {
      await room.localParticipant.setMicrophoneEnabled(next);
    } catch (e) {
      console.warn("setMicrophoneEnabled error:", e);
    }

    broadcastData("participant_state", { userId: room.localParticipant.identity, mic: next, cam: isCameraOnRef.current });
    syncParticipantsRef.current?.();
    onShowToastRef.current?.(next ? "Microphone on" : "Microphone muted");
  }, [broadcastData]);

  // Hardware control: Cam
  const toggleCam = useCallback(async () => {
    const room = roomRef.current;
    if (!room) return;
    const next = !isCameraOnRef.current;
    isCameraOnRef.current = next;
    setIsCameraOn(next);

    try {
      await room.localParticipant.setCameraEnabled(next);
    } catch (e) {
      console.warn("setCameraEnabled error:", e);
    }

    broadcastData("participant_state", { userId: room.localParticipant.identity, mic: isMicOnRef.current, cam: next });
    syncParticipantsRef.current?.();
    onShowToastRef.current?.(next ? "Camera on" : "Camera off");
  }, [broadcastData]);

  // Hardware control: Screen Share
  const toggleScreenShare = useCallback(async () => {
    const room = roomRef.current;
    if (!room) return;
    if (isScreenSharing) {
      await room.localParticipant.setScreenShareEnabled(false);
      setIsScreenSharing(false);
      setLocalScreenTrack(null);
      onShowToastRef.current?.("Screen sharing stopped");
    } else {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
        alert("Screen sharing is not supported in this browser.");
        return;
      }
      try {
        const publication = await room.localParticipant.setScreenShareEnabled(true, {
          audio: true,
          contentHint: "motion",
        });
        setIsScreenSharing(true);
        const pub = publication || room.localParticipant.getTrackPublication(Track.Source.ScreenShare);
        const track = pub?.track;
        if (track) {
          setLocalScreenTrack(track);
          if (track.mediaStreamTrack) {
            track.mediaStreamTrack.onended = () => {
              room.localParticipant.setScreenShareEnabled(false).catch(() => {});
              setIsScreenSharing(false);
              setLocalScreenTrack(null);
              onShowToastRef.current?.("Screen sharing stopped");
            };
          }
        }
        onShowToastRef.current?.("You are sharing your screen");
      } catch (e) {
        console.warn("Screen share cancelled/failed:", e);
      }
    }
  }, [isScreenSharing]);

  // Whiteboard Stage Toggle (Host broadcasts to all)
  const toggleWhiteboard = useCallback(
    (forceState?: boolean) => {
      const next = typeof forceState === "boolean" ? forceState : !isWhiteboardActive;
      setIsWhiteboardActive(next);

      if (isHost) {
        broadcastData("whiteboard_toggle", { active: next, collaborative: whiteboardCollab });
        fetch("/api/meetings", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "toggle_whiteboard",
            mid,
            active: next ? 1 : 0,
            collaborative: whiteboardCollab ? 1 : 0,
          }),
        }).catch(() => {});
      }
    },
    [isWhiteboardActive, isHost, whiteboardCollab, mid, broadcastData]
  );

  // Send Chat Message
  const sendChatMessage = useCallback(
    async (text: string, toUserId?: string | null, attachment?: { url: string; name: string; size: string }) => {
      if (!text && !attachment) return;
      const avatarNum = ((Math.abs((roomRef.current?.localParticipant.identity || userName).split("").reduce((a, b) => a + b.charCodeAt(0), 0)) % 30) + 2);
      const msg: ChatMessageRecord = {
        meeting_id: mid,
        message_id: `m_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        from_user_id: roomRef.current?.localParticipant.identity || "user_me",
        from_name: userName,
        from_avatar: isHost ? "/img/avatars/a1.svg" : `/img/avatars/a${avatarNum}.svg`,
        to_user_id: toUserId || null,
        message: text || null,
        file_url: attachment?.url || null,
        file_name: attachment?.name || null,
        file_size: attachment?.size || null,
        created_at: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      };

      broadcastData("chat", msg);
      setChatMessages((prev) => [...prev, msg]);

      fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(msg),
      }).catch(() => {});
    },
    [mid, userName, broadcastData]
  );

  // Send Emoji Reaction
  const sendReaction = useCallback(
    (emoji: string) => {
      broadcastData("reaction", { emoji, sender: userName });
      const id = `em_${Date.now()}_${Math.random()}`;
      const left = 18 + Math.random() * 64;
      setFloatingEmojis((prev) => [...prev, { id, emoji, left, sender: userName }]);
      setTimeout(() => {
        setFloatingEmojis((prev) => prev.filter((item) => item.id !== id));
      }, 2700);
    },
    [broadcastData, userName]
  );

  // Hand controls
  const toggleHand = useCallback(
    (forceState?: boolean) => {
      const room = roomRef.current;
      const localId = room?.localParticipant?.identity || "user_me";
      const next = typeof forceState === "boolean" ? forceState : !isHandRaisedRef.current;
      setIsHandRaised(next);
      isHandRaisedRef.current = next;
      raisedHandsRef.current[localId] = next;
      setRaisedHands({ ...raisedHandsRef.current });

      broadcastData("hand_state", {
        userId: localId,
        hand: next,
        name: userName,
      });
      syncParticipantsRef.current?.();
      onShowToastRef.current(next ? "Your hand is raised" : "Hand lowered");
    },
    [broadcastData, userName]
  );

  const lowerParticipantHand = useCallback(
    (targetUserId: string) => {
      const room = roomRef.current;
      const localId = room?.localParticipant?.identity || "user_me";
      if (targetUserId === localId || targetUserId === "me") {
        toggleHand(false);
        return;
      }
      raisedHandsRef.current[targetUserId] = false;
      setRaisedHands({ ...raisedHandsRef.current });
      broadcastData("lower_hand_command", { targetId: targetUserId, from: userName });
      syncParticipantsRef.current?.();
      onShowToastRef.current("Participant's hand lowered");
    },
    [broadcastData, toggleHand, userName]
  );

  const lowerAllHands = useCallback(() => {
    raisedHandsRef.current = {};
    setRaisedHands({});
    setIsHandRaised(false);
    isHandRaisedRef.current = false;
    broadcastData("lower_all_hands", { from: userName });
    syncParticipantsRef.current?.();
    onShowToastRef.current("All hands lowered");
  }, [broadcastData, userName]);

  // Mute All controls
  const muteAll = useCallback(() => {
    const room = roomRef.current;
    if (!room) return;

    broadcastData("mute_command", { targetId: "all", from: userName });
    broadcastData("mute_all_command", { from: userName });

    // If host is alone in room, mute local mic as well so host sees immediate feedback
    const remoteCount = room.remoteParticipants?.size || 0;
    if (remoteCount === 0 && isMicOnRef.current) {
      room.localParticipant.setMicrophoneEnabled(false).catch(() => {});
      setIsMicOn(false);
      isMicOnRef.current = false;
      broadcastData("participant_state", { userId: room.localParticipant.identity, mic: false, cam: isCameraOnRef.current });
      syncParticipantsRef.current?.();
    }
    onShowToastRef.current("All participants muted");
  }, [broadcastData, userName]);

  // Lock Meeting controls
  const toggleLock = useCallback(async () => {
    const next = !isLockedRef.current;
    setIsLocked(next);
    isLockedRef.current = next;

    try {
      await fetch("/api/meetings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "lock",
          mid,
          locked: next,
        }),
      });

      broadcastData("lock_state", { locked: next, from: userName });
      onShowToastRef.current(next ? "Meeting locked - new attendees cannot join" : "Meeting unlocked");
      return next;
    } catch (e) {
      console.error("Failed to toggle lock:", e);
      setIsLocked(!next);
      isLockedRef.current = !next;
      return !next;
    }
  }, [mid, userName, broadcastData]);

  return {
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
  };
}
