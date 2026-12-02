"use client";

import { useState, useEffect, useRef, useCallback } from "react";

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
  onToast?: (msg: string) => void;
}

export function useMeetingRecorder({
  meetingId,
  meetingTitle,
  onToast,
}: UseMeetingRecorderOptions) {
  const [isRecording, setIsRecording] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [recordings, setRecordings] = useState<SavedRecording[]>([]);
  const [pendingRecording, setPendingRecording] = useState<{
    blob: Blob;
    duration: number;
  } | null>(null);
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
      onToast?.("Uploading recording to Google Drive…");

      try {
        const now = new Date();
        const pad = (n: number) => String(n).padStart(2, "0");
        const localDate = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
        const localTime = `${pad(now.getHours())}-${pad(now.getMinutes())}-${pad(now.getSeconds())}`;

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
        const data = await res.json();
        if (res.ok && data.success && data.recording) {
          setRecordings((prev) => [data.recording, ...prev]);
          onToast?.(`Recording saved to Google Drive (Wetroo Meet Recordings/${localDate})`);
        } else {
          triggerLocalDownload(blob);
          onToast?.(
            `${data.error || "Drive upload failed"} — saved a local copy instead`
          );
        }
      } catch {
        triggerLocalDownload(blob);
        onToast?.("Upload error — saved recording locally instead");
      } finally {
        setIsUploading(false);
      }
    },
    [meetingId, meetingTitle, onToast, triggerLocalDownload]
  );

  const finalizeAndUpload = useCallback(
    async (blob: Blob, duration: number) => {
      if (blob.size === 0) return;

      if (!gdriveConnectedRef.current) {
        // Keep the recording in memory and ask the user: connect Drive or download
        setPendingRecording({ blob, duration });
        return;
      }

      await uploadToDrive(blob, duration);
    },
    [uploadToDrive]
  );

  /** User chose "Download instead" for a pending (not-yet-uploaded) recording */
  const downloadPendingRecording = useCallback(() => {
    setPendingRecording((pending) => {
      if (pending) triggerLocalDownload(pending.blob);
      return null;
    });
  }, [triggerLocalDownload]);

  const discardPendingRecording = useCallback(() => setPendingRecording(null), []);

  // Auto-upload the pending recording as soon as Drive becomes connected
  useEffect(() => {
    if (!gdrive.connected || !pendingRecording || isUploading) return;
    const { blob, duration } = pendingRecording;
    setPendingRecording(null);
    uploadToDrive(blob, duration);
  }, [gdrive.connected, pendingRecording, isUploading, uploadToDrive]);

  const startRecording = useCallback(async () => {
    if (isRecording || isUploading) return;

    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getDisplayMedia) {
      onToast?.("Screen recording is not supported in this browser");
      return;
    }

    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: 24 },
        audio: true,
      });
      streamsRef.current.push(displayStream);

      let micStream: MediaStream | null = null;
      try {
        micStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        streamsRef.current.push(micStream);
      } catch {
        // Proceed with display audio only if mic unavailable
      }

      const combinedTracks: MediaStreamTrack[] = [...displayStream.getVideoTracks()];
      const displayAudioTracks = displayStream.getAudioTracks();
      const micAudioTracks = micStream ? micStream.getAudioTracks() : [];

      if (displayAudioTracks.length > 0 && micAudioTracks.length > 0) {
        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
        const ctx = new AudioCtx();
        audioCtxRef.current = ctx;
        const dest = ctx.createMediaStreamDestination();
        ctx.createMediaStreamSource(new MediaStream(displayAudioTracks)).connect(dest);
        ctx.createMediaStreamSource(new MediaStream(micAudioTracks)).connect(dest);
        combinedTracks.push(...dest.stream.getAudioTracks());
      } else if (displayAudioTracks.length > 0) {
        combinedTracks.push(...displayAudioTracks);
      } else if (micAudioTracks.length > 0) {
        combinedTracks.push(...micAudioTracks);
      }

      const mixedStream = new MediaStream(combinedTracks);
      const preferredTypes = [
        "video/webm;codecs=vp9,opus",
        "video/webm;codecs=vp8,opus",
        "video/webm",
      ];
      const mimeType =
        preferredTypes.find((t) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(t)) ||
        "";

      chunksRef.current = [];
      const recorder = mimeType
        ? new MediaRecorder(mixedStream, { mimeType })
        : new MediaRecorder(mixedStream);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        const finalDuration = recordSecondsRef.current;
        const blob = new Blob(chunksRef.current, { type: mimeType || "video/webm" });
        chunksRef.current = [];
        cleanupStreams();
        setIsRecording(false);
        setIsPaused(false);
        setRecordSeconds(0);
        finalizeAndUpload(blob, finalDuration);
      };

      // If user clicks browser "Stop sharing" button, stop recording cleanly
      const videoTrack = displayStream.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.onended = () => {
          if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
            mediaRecorderRef.current.stop();
          }
        };
      }

      mediaRecorderRef.current = recorder;
      recorder.start(1000);
      setRecordSeconds(0);
      setIsPaused(false);
      setIsRecording(true);
      onToast?.(
        gdriveConnectedRef.current
          ? "Recording started — will save to Google Drive when stopped"
          : "Recording started (connect Google Drive to auto-save to Drive)"
      );
    } catch (err: any) {
      cleanupStreams();
      if (err?.name !== "NotAllowedError") {
        onToast?.("Could not start recording");
      }
    }
  }, [isRecording, isUploading, cleanupStreams, finalizeAndUpload, onToast]);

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
    isPaused,
    isUploading,
    recordSeconds,
    recordings,
    gdrive,
    hasPendingRecording: Boolean(pendingRecording),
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
