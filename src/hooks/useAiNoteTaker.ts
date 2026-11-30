"use client";

import { useState, useEffect, useRef, useCallback } from "react";

export interface TranscriptSegment {
  id: number;
  speaker_name: string;
  speaker_user_id?: string | null;
  text: string;
  spoken_at: string;
}

export interface AiNotesData {
  summary: string;
  key_points: string[];
  action_items: string[];
  full_transcript: string;
  updated_at?: string | null;
}

interface UseAiNoteTakerOptions {
  meetingId: string;
  meetingTitle: string;
  speakerName: string;
  speakerUserId: string;
  onToast?: (msg: string) => void;
}

export function useAiNoteTaker({
  meetingId,
  meetingTitle,
  speakerName,
  speakerUserId,
  onToast,
}: UseAiNoteTakerOptions) {
  const [isEnabled, setIsEnabled] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [isSupported, setIsSupported] = useState(true);
  const [isGenerating, setIsGenerating] = useState(false);
  const [interimText, setInterimText] = useState("");
  const [transcript, setTranscript] = useState<TranscriptSegment[]>([]);
  const [aiNotes, setAiNotes] = useState<AiNotesData | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);

  const recognitionRef = useRef<any>(null);
  const isEnabledRef = useRef(false);
  isEnabledRef.current = isEnabled;

  // Check browser Web Speech API support
  useEffect(() => {
    if (typeof window === "undefined") return;
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    setIsSupported(Boolean(SpeechRec));
  }, []);

  // Load existing transcript & AI notes from database on mount
  useEffect(() => {
    if (!meetingId) return;
    let cancelled = false;
    fetch(`/api/ai-notes?mid=${encodeURIComponent(meetingId)}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((data) => {
        if (cancelled || !data.success) return;
        if (Array.isArray(data.transcript)) setTranscript(data.transcript);
        if (data.ai_notes) setAiNotes(data.ai_notes);
        if (data.is_enabled) setIsEnabled(true);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [meetingId]);

  // Save finalized utterance to database
  const appendUtterance = useCallback(
    async (text: string) => {
      const clean = text.trim();
      if (!clean) return;

      const optimistic: TranscriptSegment = {
        id: Date.now() + Math.floor(Math.random() * 1000),
        speaker_name: speakerName,
        speaker_user_id: speakerUserId,
        text: clean,
        spoken_at: new Date().toISOString(),
      };
      setTranscript((prev) => [...prev, optimistic]);

      try {
        const res = await fetch("/api/ai-notes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "append",
            mid: meetingId,
            speaker_name: speakerName,
            speaker_user_id: speakerUserId,
            text: clean,
          }),
        });
        const data = await res.json();
        if (data.success && data.segment?.id) {
          setTranscript((prev) =>
            prev.map((item) => (item.id === optimistic.id ? data.segment : item))
          );
        }
      } catch {
        // Keep optimistic segment in UI even if a single network call hiccups
      }
    },
    [meetingId, speakerName, speakerUserId]
  );

  // Start / Stop Web Speech Recognition when isEnabled changes
  useEffect(() => {
    if (typeof window === "undefined") return;

    const stopRecognition = () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.onend = null;
          recognitionRef.current.stop();
        } catch {}
        recognitionRef.current = null;
      }
      setIsListening(false);
      setInterimText("");
    };

    if (!isEnabled) {
      stopRecognition();
      return;
    }

    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      setIsSupported(false);
      setStatusError("Live speech recognition requires Chrome, Edge, or Safari.");
      return;
    }

    setStatusError(null);
    const recognition = new SpeechRec();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = "en-US";

    recognition.onstart = () => {
      setIsListening(true);
      setStatusError(null);
    };

    recognition.onresult = (event: any) => {
      let interim = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        const piece = String(res[0]?.transcript || "");
        if (res.isFinal) {
          appendUtterance(piece);
        } else {
          interim += piece;
        }
      }
      setInterimText(interim.trim());
    };

    recognition.onerror = (event: any) => {
      const code = String(event?.error || "");
      if (code === "not-allowed" || code === "service-not-allowed") {
        setStatusError("Microphone permission denied for AI Note Taker.");
        setIsEnabled(false);
      } else if (code !== "no-speech" && code !== "aborted") {
        setStatusError(`Transcription notice: ${code}`);
      }
    };

    recognition.onend = () => {
      setIsListening(false);
      setInterimText("");
      // Auto-restart while AI Note Taker remains enabled
      if (isEnabledRef.current) {
        setTimeout(() => {
          if (isEnabledRef.current && recognitionRef.current === recognition) {
            try {
              recognition.start();
            } catch {}
          }
        }, 350);
      }
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      setStatusError("Unable to start microphone transcription.");
    }

    return () => {
      stopRecognition();
    };
  }, [isEnabled, appendUtterance]);

  const toggleEnabled = useCallback(async () => {
    const next = !isEnabledRef.current;
    setIsEnabled(next);
    setStatusError(null);

    if (onToast) {
      onToast(next ? "AI Note Taker enabled — transcribing live" : "AI Note Taker paused");
    }

    try {
      await fetch("/api/ai-notes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "toggle",
          mid: meetingId,
          enabled: next,
        }),
      });
    } catch {}
  }, [meetingId, onToast]);

  const generateSummary = useCallback(
    async (manualNotes = "", silent = false): Promise<AiNotesData | null> => {
      setIsGenerating(true);
      try {
        const res = await fetch("/api/ai-notes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "generate",
            mid: meetingId,
            title: meetingTitle,
            manual_notes: manualNotes,
          }),
        });
        const data = await res.json();
        if (data.success && data.ai_notes) {
          setAiNotes(data.ai_notes);
          if (!silent && onToast) {
            onToast("AI meeting notes generated & saved");
          }
          return data.ai_notes;
        }
        return null;
      } catch {
        if (!silent && onToast) {
          onToast("Could not generate AI notes right now");
        }
        return null;
      } finally {
        setIsGenerating(false);
      }
    },
    [meetingId, meetingTitle, onToast]
  );

  const stopNoteTaker = useCallback(() => {
    setIsEnabled(false);
  }, []);

  return {
    isEnabled,
    isListening,
    isSupported,
    isGenerating,
    interimText,
    transcript,
    aiNotes,
    statusError,
    toggleEnabled,
    generateSummary,
    stopNoteTaker,
  };
}
