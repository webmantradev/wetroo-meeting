"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { Room, RoomEvent, Track } from "livekit-client";

export type RecordingMode = "audio" | "video" | "screen";

export interface SavedRecording {
  id: number;
  meeting_id: string;
  file_name: string;
  file_size: number;
  duration_seconds: number;
  gdrive_file_id?: string | null;
  gdrive_web_view_link?: string | null;
  google_email?: string | null;
  created_at?: string;
}

export interface GDriveStatus {
  loading: boolean;
  authenticated: boolean;
  connected: boolean;
  email: string | null;
  name: string | null;
}

interface UseMeetingRecorderOptions {
  meetingId: string;
  meetingTitle: string;
  roomRef?: React.RefObject<Room | null>;
  onToast?: (msg: string) => void;
}

export function useMeetingRecorder({
  meetingId,
  meetingTitle,
  roomRef,
  onToast,
}: UseMeetingRecorderOptions) {
  const [isRecording, setIsRecording] = useState(false);
  const [recordingMode, setRecordingMode] = useState<RecordingMode>("video");
  const [isPaused, setIsPaused] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [recordings, setRecordings] = useState<SavedRecording[]>([]);
  const [pendingRecording, setPendingRecording] = useState<{
    blob: Blob;
    duration: number;
  } | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [gdrive, setGdrive] = useState<GDriveStatus>({
    loading: true,
    authenticated: false,
    connected: false,
    email: null,
    name: null,
  });

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamsRef = useRef<MediaStream[]>([]);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const canvasTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const roomCleanupRef = useRef<(() => void) | null>(null);
  const recordSecondsRef = useRef(0);
  recordSecondsRef.current = recordSeconds;
  const gdriveConnectedRef = useRef(false);
  gdriveConnectedRef.current = gdrive.connected;

  const refreshGDriveStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/gdrive/status", { cache: "no-store" });
      const data = await res.json();
      setGdrive({
        loading: false,
        authenticated: Boolean(data.authenticated),
        connected: Boolean(data.connected),
        email: data.email || null,
        name: data.name || null,
      });
    } catch {
      setGdrive((prev) => ({ ...prev, loading: false }));
    }
  }, []);

  const loadRecordings = useCallback(async () => {
    if (!meetingId) return;
    try {
      const res = await fetch(`/api/recordings?mid=${encodeURIComponent(meetingId)}`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (data.success && Array.isArray(data.recordings)) {
        setRecordings(data.recordings);
      }
    } catch {}
  }, [meetingId]);

  useEffect(() => {
    refreshGDriveStatus();
    loadRecordings();
  }, [refreshGDriveStatus, loadRecordings]);

  // Listen for Google Drive OAuth popup completion
  useEffect(() => {
    if (typeof window === "undefined") return;
    const handleMessage = (event: MessageEvent) => {
      const payload = event.data;
      if (!payload || typeof payload !== "object") return;
      if (payload.type === "wetroo_gdrive_connected") {
        setUploadError(null);
        refreshGDriveStatus();
        onToast?.(
          payload.email
            ? `Google Drive connected (${payload.email})`
            : "Google Drive connected"
        );
      } else if (payload.type === "wetroo_gdrive_error") {
        onToast?.(payload.error || "Google Drive connection failed");
      }
    };
    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, [refreshGDriveStatus, onToast]);

  // Live timer ONLY when actively recording and not paused
  useEffect(() => {
    if (!isRecording || isPaused) return;
    const interval = setInterval(() => {
      setRecordSeconds((s) => s + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [isRecording, isPaused]);

  const cleanupStreams = useCallback(() => {
    if (canvasTimerRef.current) {
      clearInterval(canvasTimerRef.current);
      canvasTimerRef.current = null;
    }
    if (roomCleanupRef.current) {
      try {
        roomCleanupRef.current();
      } catch {}
      roomCleanupRef.current = null;
    }
    for (const s of streamsRef.current) {
      s.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {}
      });
    }
    streamsRef.current = [];
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
  }, []);

  const triggerLocalDownload = useCallback(
    (blob: Blob) => {
      if (typeof window === "undefined") return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const safeTitle = meetingTitle.replace(/[^a-zA-Z0-9_-]+/g, "_").slice(0, 40) || "Wetroo_Meet";
      a.href = url;
      a.download = `${safeTitle}_${meetingId}.webm`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    },
    [meetingId, meetingTitle]
  );

  const uploadToDrive = useCallback(
    async (blob: Blob, duration: number) => {
      setIsUploading(true);
      setUploadError(null);
      onToast?.("Uploading recording to Google Drive…");

      const now = new Date();
      const pad = (n: number) => String(n).padStart(2, "0");
      const localDate = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
      const localTime = `${pad(now.getHours())}-${pad(now.getMinutes())}-${pad(now.getSeconds())}`;
      const mimeType = blob.type || "video/webm";

      try {
        // 1) Try Direct Resumable Upload (browser -> Google Drive directly, bypasses Nginx/Next.js body size limits)
        const sessRes = await fetch("/api/recordings/session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mid: meetingId,
            title: meetingTitle,
            mimeType,
            fileSize: blob.size,
            date: localDate,
            time: localTime,
          }),
        });
        const sessData = await sessRes.json().catch(() => ({}));

        if (sessRes.ok && sessData.success && sessData.uploadUrl) {
          try {
            const putRes = await fetch(sessData.uploadUrl, {
              method: "PUT",
              headers: { "Content-Type": mimeType },
              body: blob,
            });
            if (putRes.ok) {
              const driveFile = await putRes.json().catch(() => ({}));
              const compRes = await fetch("/api/recordings/complete", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  mid: meetingId,
                  fileName: driveFile.name || sessData.fileName,
                  mimeType,
                  fileSize: blob.size,
                  durationSeconds: duration,
                  gdriveFileId: driveFile.id,
                  gdriveWebViewLink: driveFile.webViewLink,
                  googleEmail: sessData.googleEmail,
                }),
              });
              const compData = await compRes.json().catch(() => ({}));
              if (compData.recording) {
                setRecordings((prev) => [compData.recording, ...prev]);
              }
              onToast?.(`Recording saved to Google Drive (${sessData.folderPath || `Wetroo Meet Recordings/${localDate}`})`);
              return;
            }
          } catch {
            // Direct PUT failed (e.g. CORS/adblocker) — fall through to server upload below
          }
        } else if (sessRes.status === 401 || sessData.error) {
          // Clear auth/token error from session init — don't waste bandwidth retrying via server
          const msg = sessData.error || "Google Drive upload failed.";
          setUploadError(msg);
          setPendingRecording({ blob, duration });
          onToast?.(msg);
          return;
        }

        // 2) Fallback: upload via Next.js server (/api/recordings)
        const form = new FormData();
        form.append("file", blob, `recording_${meetingId}.webm`);
        form.append("mid", meetingId);
        form.append("title", meetingTitle);
        form.append("duration_seconds", String(duration));
        form.append("date", localDate);
        form.append("time", localTime);

        const res = await fetch("/api/recordings", {
          method: "POST",
          body: form,
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.success && data.recording) {
          setRecordings((prev) => [data.recording, ...prev]);
          onToast?.(`Recording saved to Google Drive (Wetroo Meet Recordings/${localDate})`);
        } else {
          const msg = data.error || `Drive upload failed (HTTP ${res.status})`;
          setUploadError(msg);
          setPendingRecording({ blob, duration });
          onToast?.(msg);
        }
      } catch (err: any) {
        const msg = err?.message || "Network error while uploading to Google Drive";
        setUploadError(msg);
        setPendingRecording({ blob, duration });
        onToast?.(msg);
      } finally {
        setIsUploading(false);
      }
    },
    [meetingId, meetingTitle, onToast]
  );

  const finalizeAndUpload = useCallback(
    async (blob: Blob, duration: number) => {
      if (blob.size === 0) return;

      // Always re-check Drive connection live (user may have connected in another tab/dropdown)
      let isConnected = gdriveConnectedRef.current;
      try {
        const res = await fetch("/api/gdrive/status", { cache: "no-store" });
        const data = await res.json();
        isConnected = Boolean(data.connected);
        setGdrive({
          loading: false,
          authenticated: Boolean(data.authenticated),
          connected: isConnected,
          email: data.email || null,
          name: data.name || null,
        });
      } catch {}

      if (!isConnected) {
        setUploadError(null);
        setPendingRecording({ blob, duration });
        return;
      }

      await uploadToDrive(blob, duration);
    },
    [uploadToDrive]
  );

  /** Retry saving the pending recording to Google Drive */
  const retryPendingUpload = useCallback(() => {
    if (!pendingRecording || isUploading) return;
    const { blob, duration } = pendingRecording;
    setPendingRecording(null);
    uploadToDrive(blob, duration);
  }, [pendingRecording, isUploading, uploadToDrive]);

  /** User explicitly chose "Download instead" for a pending recording */
  const downloadPendingRecording = useCallback(() => {
    setUploadError(null);
    setPendingRecording((pending) => {
      if (pending) triggerLocalDownload(pending.blob);
      return null;
    });
  }, [triggerLocalDownload]);

  const discardPendingRecording = useCallback(() => {
    setUploadError(null);
    setPendingRecording(null);
  }, []);

  // Auto-upload the pending recording as soon as Drive becomes connected (only when there is no prior error)
  useEffect(() => {
    if (!gdrive.connected || !pendingRecording || isUploading || uploadError) return;
    const { blob, duration } = pendingRecording;
    setPendingRecording(null);
    uploadToDrive(blob, duration);
  }, [gdrive.connected, pendingRecording, isUploading, uploadError, uploadToDrive]);

  const buildMixedMeetingAudio = useCallback(
    async (extraAudioTracks: MediaStreamTrack[] = []): Promise<MediaStreamTrack[]> => {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;
      if (ctx.state === "suspended") {
        await ctx.resume().catch(() => {});
      }
      const dest = ctx.createMediaStreamDestination();

      // Silent keepalive source so MediaRecorder never stalls when everyone is muted
      const osc = ctx.createOscillator();
      const silentGain = ctx.createGain();
      silentGain.gain.value = 0;
      osc.connect(silentGain).connect(dest);
      osc.start();

      const connectedTrackIds = new Set<string>();
      const connectTrack = (track?: MediaStreamTrack | null) => {
        if (!track || track.readyState === "ended" || connectedTrackIds.has(track.id)) return;
        connectedTrackIds.add(track.id);
        try {
          ctx.createMediaStreamSource(new MediaStream([track])).connect(dest);
        } catch {}
      };

      for (const t of extraAudioTracks) connectTrack(t);

      const room = roomRef?.current || null;
      let hasLocalMic = false;

      if (room) {
        room.localParticipant.audioTrackPublications.forEach((pub) => {
          const mt = pub.track?.mediaStreamTrack;
          if (mt && mt.readyState === "live") {
            connectTrack(mt);
            hasLocalMic = true;
          }
        });

        room.remoteParticipants.forEach((p) => {
          p.audioTrackPublications.forEach((pub) => {
            if (pub.track?.mediaStreamTrack) {
              connectTrack(pub.track.mediaStreamTrack);
            }
          });
        });

        // Also capture participants who join or unmute while recording
        const onTrackSubscribed = (track: Track) => {
          if (track.kind === Track.Kind.Audio && track.mediaStreamTrack) {
            connectTrack(track.mediaStreamTrack);
          }
        };
        const onLocalTrackPublished = (pub: any) => {
          if (pub?.track?.kind === Track.Kind.Audio && pub.track.mediaStreamTrack) {
            connectTrack(pub.track.mediaStreamTrack);
          }
        };
        room.on(RoomEvent.TrackSubscribed, onTrackSubscribed);
        room.on(RoomEvent.LocalTrackPublished, onLocalTrackPublished);
        roomCleanupRef.current = () => {
          room.off(RoomEvent.TrackSubscribed, onTrackSubscribed);
          room.off(RoomEvent.LocalTrackPublished, onLocalTrackPublished);
        };
      }

      if (!hasLocalMic && navigator.mediaDevices?.getUserMedia) {
        try {
          const micStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
          streamsRef.current.push(micStream);
          micStream.getAudioTracks().forEach((t) => connectTrack(t));
        } catch {
          // Proceed with remote/display audio only if mic permission is denied
        }
      }

      return dest.stream.getAudioTracks();
    },
    [roomRef]
  );

  const startRecording = useCallback(
    async (mode: RecordingMode = "video") => {
      if (isRecording || isUploading) return;
      if (typeof window === "undefined" || typeof MediaRecorder === "undefined") {
        onToast?.("Recording is not supported in this browser");
        return;
      }

      try {
        const combinedTracks: MediaStreamTrack[] = [];
        let displayVideoTrack: MediaStreamTrack | null = null;

        if (mode === "screen") {
          if (!navigator.mediaDevices?.getDisplayMedia) {
            onToast?.("Screen recording is not supported in this browser");
            return;
          }
          const displayStream = await navigator.mediaDevices.getDisplayMedia({
            video: { frameRate: 24 },
            audio: true,
          });
          streamsRef.current.push(displayStream);
          displayVideoTrack = displayStream.getVideoTracks()[0] || null;
          combinedTracks.push(...displayStream.getVideoTracks());
          const audioTracks = await buildMixedMeetingAudio(displayStream.getAudioTracks());
          combinedTracks.push(...audioTracks);
        } else if (mode === "video") {
          // Record the meeting video tiles (all active cameras / stage) WITHOUT screen sharing
          const canvas = document.createElement("canvas");
          canvas.width = 1280;
          canvas.height = 720;
          const ctx2d = canvas.getContext("2d");

          const drawFrame = () => {
            if (!ctx2d) return;
            ctx2d.fillStyle = "#0F172A";
            ctx2d.fillRect(0, 0, canvas.width, canvas.height);

            const videos = Array.from(
              document.querySelectorAll<HTMLVideoElement>(".room video, .stage video, video")
            ).filter((v) => v.readyState >= 2 && v.videoWidth > 0 && v.videoHeight > 0);
            // Deduplicate identical srcObject streams
            const uniqueVideos: HTMLVideoElement[] = [];
            const seen = new Set<any>();
            for (const v of videos) {
              const key = v.srcObject || v;
              if (!seen.has(key)) {
                seen.add(key);
                uniqueVideos.push(v);
              }
            }

            if (uniqueVideos.length === 0) {
              ctx2d.fillStyle = "#E2E8F0";
              ctx2d.font = "600 32px Inter, system-ui, sans-serif";
              ctx2d.textAlign = "center";
              ctx2d.fillText(meetingTitle || "Wetroo Meet", canvas.width / 2, canvas.height / 2 - 12);
              ctx2d.fillStyle = "#94A3B8";
              ctx2d.font = "400 18px Inter, system-ui, sans-serif";
              ctx2d.fillText("Voice & Meeting Recording Active", canvas.width / 2, canvas.height / 2 + 24);
              return;
            }

            const count = uniqueVideos.length;
            const cols = count === 1 ? 1 : count <= 4 ? 2 : 3;
            const rows = Math.ceil(count / cols);
            const pad = 12;
            const cellW = (canvas.width - pad * (cols + 1)) / cols;
            const cellH = (canvas.height - pad * (rows + 1)) / rows;

            uniqueVideos.forEach((vid, i) => {
              const c = i % cols;
              const r = Math.floor(i / cols);
              const x = pad + c * (cellW + pad);
              const y = pad + r * (cellH + pad);

              // Preserve aspect ratio (contain inside cell)
              const vw = vid.videoWidth;
              const vh = vid.videoHeight;
              const scale = Math.min(cellW / vw, cellH / vh);
              const dw = vw * scale;
              const dh = vh * scale;
              const dx = x + (cellW - dw) / 2;
              const dy = y + (cellH - dh) / 2;

              ctx2d.fillStyle = "#1E293B";
              ctx2d.fillRect(x, y, cellW, cellH);
              try {
                ctx2d.drawImage(vid, dx, dy, dw, dh);
              } catch {}
            });
          };

          drawFrame();
          canvasTimerRef.current = setInterval(drawFrame, 42); // ~24 fps, stays active in background tabs
          const canvasStream = canvas.captureStream(24);
          streamsRef.current.push(canvasStream);
          combinedTracks.push(...canvasStream.getVideoTracks());

          const audioTracks = await buildMixedMeetingAudio();
          combinedTracks.push(...audioTracks);
        } else {
          // mode === "audio" — Voice-only call recording (all participants' audio, no screen share)
          const audioTracks = await buildMixedMeetingAudio();
          combinedTracks.push(...audioTracks);
        }

        const mixedStream = new MediaStream(combinedTracks);
        const preferredTypes =
          mode === "audio"
            ? ["audio/webm;codecs=opus", "audio/webm"]
            : ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];
        const mimeType =
          preferredTypes.find((t) => MediaRecorder.isTypeSupported(t)) || "";

        chunksRef.current = [];
        const recorder = mimeType
          ? new MediaRecorder(mixedStream, { mimeType })
          : new MediaRecorder(mixedStream);

        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) {
            chunksRef.current.push(ev.data);
          }
        };

        const fallbackType = mode === "audio" ? "audio/webm" : "video/webm";
        recorder.onstop = () => {
          const finalDuration = recordSecondsRef.current;
          const blob = new Blob(chunksRef.current, { type: mimeType || fallbackType });
          chunksRef.current = [];
          cleanupStreams();
          setIsRecording(false);
          setIsPaused(false);
          setRecordSeconds(0);
          finalizeAndUpload(blob, finalDuration);
        };

        // If user clicks browser "Stop sharing" button in screen mode, stop recording cleanly
        if (displayVideoTrack) {
          displayVideoTrack.onended = () => {
            if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
              mediaRecorderRef.current.stop();
            }
          };
        }

        mediaRecorderRef.current = recorder;
        recorder.start(1000);
        setRecordingMode(mode);
        setRecordSeconds(0);
        setIsPaused(false);
        setIsRecording(true);
        const modeLabel =
          mode === "audio" ? "Voice recording" : mode === "video" ? "Video call recording" : "Screen recording";
        onToast?.(
          gdriveConnectedRef.current
            ? `${modeLabel} started — will save to Google Drive when stopped`
            : `${modeLabel} started (connect Google Drive to auto-save)`
        );
      } catch (err: any) {
        cleanupStreams();
        if (err?.name !== "NotAllowedError") {
          onToast?.("Could not start recording");
        }
      }
    },
    [isRecording, isUploading, meetingTitle, buildMixedMeetingAudio, cleanupStreams, finalizeAndUpload, onToast]
  );

  const togglePauseRecording = useCallback(() => {
    const rec = mediaRecorderRef.current;
    if (!rec || !isRecording) return;
    if (rec.state === "recording") {
      rec.pause();
      setIsPaused(true);
      onToast?.("Recording paused");
    } else if (rec.state === "paused") {
      rec.resume();
      setIsPaused(false);
      onToast?.("Recording resumed");
    }
  }, [isRecording, onToast]);

  const stopRecording = useCallback(() => {
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== "inactive") {
      rec.stop();
    } else {
      cleanupStreams();
      setIsRecording(false);
      setIsPaused(false);
    }
  }, [cleanupStreams]);

  const connectGoogleDrive = useCallback(() => {
    if (typeof window === "undefined") return;
    const width = 520;
    const height = 640;
    const left = window.screenX + Math.max(0, (window.outerWidth - width) / 2);
    const top = window.screenY + Math.max(0, (window.outerHeight - height) / 2);
    const returnTo = window.location.pathname + window.location.search;
    const url = `/api/gdrive/auth?popup=1&returnTo=${encodeURIComponent(returnTo)}`;
    const popup = window.open(
      url,
      "wetroo_gdrive_oauth",
      `width=${width},height=${height},left=${left},top=${top},resizable=yes,scrollbars=yes`
    );
    if (!popup) {
      // Popup blocked fallback: open in new tab
      window.open(url, "_blank", "noopener,noreferrer");
    }
  }, []);

  const disconnectGoogleDrive = useCallback(async () => {
    try {
      const res = await fetch("/api/gdrive/disconnect", { method: "POST" });
      const data = await res.json();
      if (data.success) {
        setGdrive((prev) => ({ ...prev, connected: false, email: null, name: null }));
        onToast?.("Google Drive disconnected");
      }
    } catch {
      onToast?.("Could not disconnect Google Drive");
    }
  }, [onToast]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        try {
          mediaRecorderRef.current.stop();
        } catch {}
      }
      cleanupStreams();
    };
  }, [cleanupStreams]);

  return {
    isRecording,
    recordingMode,
    isPaused,
    isUploading,
    recordSeconds,
    recordings,
    gdrive,
    hasPendingRecording: Boolean(pendingRecording),
    uploadError,
    retryPendingUpload,
    downloadPendingRecording,
    discardPendingRecording,
    startRecording,
    togglePauseRecording,
    stopRecording,
    connectGoogleDrive,
    disconnectGoogleDrive,
    refreshGDriveStatus,
  };
}
