"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Calendar,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Link2,
  MicOff,
  Pause,
  Play,
  Radio,
  Search,
  Send,
  Subtitles,
  UserCheck,
  Users,
} from "lucide-react";
import { copyToClipboard } from "@/lib/utils";
import {
  formatAmPm,
  formatDurationShort,
  formatEndTimeAmPm,
  formatFullDate,
  formatMmSs,
  getInitials,
  getSpeakerColor,
  type LogMeetingDetail,
} from "@/types/meetingLog";

interface LogTranscriptPanelProps {
  detail: LogMeetingDetail | null;
  isLoading: boolean;
  onShowToast: (msg: string) => void;
}

const TAG_META: Record<string, { label: string; cls: string }> = {
  decision: { label: "Decision", cls: "mlog-c-green" },
  action: { label: "Action item", cls: "mlog-c-amber" },
  question: { label: "Question", cls: "mlog-c-blue" },
};

function highlightMatch(text: string, query: string): React.ReactNode {
  if (!query) return text;
  const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const parts = text.split(new RegExp(`(${escaped})`, "gi"));
  return parts.map((part, idx) =>
    part.toLowerCase() === query.toLowerCase() ? <mark key={idx}>{part}</mark> : part
  );
}

export default function LogTranscriptPanel({
  detail,
  isLoading,
  onShowToast,
}: LogTranscriptPanelProps) {
  const [search, setSearch] = useState("");
  const [speakerFilter, setSpeakerFilter] = useState("");
  const [tagFilter, setTagFilter] = useState("");
  const [playing, setPlaying] = useState(false);
  const [pos, setPos] = useState(0);
  const [speed, setSpeed] = useState(2);

  const listRef = useRef<HTMLDivElement | null>(null);
  const lineRefs = useRef<Record<number, HTMLDivElement | null>>({});

  const mid = detail?.meeting.meeting_id || null;
  const lines = detail?.transcript || [];
  const hasTranscript = lines.length > 0;
  const totalDur = useMemo(() => {
    if (!detail) return 60;
    const maxLine = lines.length > 0 ? lines[lines.length - 1].offset_sec + 20 : 0;
    return Math.max(detail.meeting.duration_seconds || 0, maxLine, 60);
  }, [detail, lines]);

  // Reset playback and filters when meeting changes
  useEffect(() => {
    setPlaying(false);
    setPos(0);
    setSearch("");
    setSpeakerFilter("");
    setTagFilter("");
    if (listRef.current) listRef.current.scrollTop = 0;
  }, [mid]);

  // Playback timer
  useEffect(() => {
    if (!playing || !hasTranscript) return;
    const interval = setInterval(() => {
      setPos((prev) => {
        const next = prev + speed * 0.25;
        if (next >= totalDur) {
          setPlaying(false);
          return totalDur;
        }
        return next;
      });
    }, 250);
    return () => clearInterval(interval);
  }, [playing, speed, totalDur, hasTranscript]);

  // Find active transcript line index for current playback cursor
  const activeLineIdx = useMemo(() => {
    if (!hasTranscript || (!playing && pos === 0)) return -1;
    let idx = -1;
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].offset_sec <= pos) idx = i;
      else break;
    }
    return idx;
  }, [lines, pos, playing, hasTranscript]);

  // Auto-scroll active line into view during playback or scrubbing
  useEffect(() => {
    if (activeLineIdx < 0) return;
    const el = lineRefs.current[activeLineIdx];
    const box = listRef.current;
    if (el && box) {
      const top = el.offsetTop - box.offsetTop - 70;
      box.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
    }
  }, [activeLineIdx]);

  const speakers = useMemo(
    () => Array.from(new Set(lines.map((l) => l.speaker_name))),
    [lines]
  );

  const filteredLines = useMemo(() => {
    const q = search.trim().toLowerCase();
    return lines
      .map((line, originalIdx) => ({ line, originalIdx }))
      .filter(({ line }) => {
        if (speakerFilter && line.speaker_name !== speakerFilter) return false;
        if (tagFilter && line.tag !== tagFilter) return false;
        if (q && !line.text.toLowerCase().includes(q)) return false;
        return true;
      });
  }, [lines, search, speakerFilter, tagFilter]);

  if (isLoading && !detail) {
    return (
      <main className="mlog-panel">
        <div className="mlog-empty" style={{ marginTop: 60 }}>
          Loading meeting details…
        </div>
      </main>
    );
  }

  if (!detail) {
    return (
      <main className="mlog-panel">
        <div className="mlog-empty" style={{ marginTop: 60 }}>
          <b>Select a meeting from the log</b>
          Choose any meeting on the left to inspect its transcript, timeline, and AI insights.
        </div>
      </main>
    );
  }

  const { meeting, participants, recordings, ai_notes } = detail;
  const primaryRecording = recordings[0] || null;
  const shareOrigin =
    typeof window !== "undefined" ? window.location.origin : "https://meet.wetroo.com";
  const meetUrl = `${shareOrigin}/${meeting.meeting_id}`;
  const meetDisplayCode = `${shareOrigin.replace(/^https?:\/\//, "")}/${meeting.meeting_id}`;

  const handleCopyLink = async () => {
    await copyToClipboard(meetUrl);
    onShowToast("Meeting link copied");
  };

  const handleDownloadTranscript = () => {
    if (!hasTranscript) return;
    const endLabel = formatEndTimeAmPm(meeting.meeting_time, meeting.duration_seconds);
    const timeRange = endLabel
      ? `${formatAmPm(meeting.meeting_time)} – ${endLabel}`
      : formatAmPm(meeting.meeting_time);
    const head = [
      meeting.title,
      `${formatFullDate(meeting.meeting_date)} · ${timeRange}`,
      meetUrl,
      participants.length
        ? `Participants: ${participants.map((p) => p.name).join(", ")}`
        : `Host: ${meeting.host_name}`,
      "",
    ].join("\n");
    const body = lines
      .map((l) => `[${formatMmSs(l.offset_sec)}] ${l.speaker_name}: ${l.text}`)
      .join("\n");
    const blob = new Blob([`${head}\n${body}\n`], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${meeting.title.replace(/[^\w]+/g, "_")}_${meeting.meeting_date}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    onShowToast("Transcript downloaded");
  };

  const handleShareNotes = async () => {
    const parts: string[] = [
      `Meeting notes — ${meeting.title} (${formatFullDate(meeting.meeting_date)})`,
    ];
    if (ai_notes?.summary) parts.push(`Summary:\n${ai_notes.summary}`);
    const decs = ai_notes?.decisions?.length ? ai_notes.decisions : ai_notes?.key_points || [];
    if (decs.length) {
      parts.push(
        `${ai_notes?.decisions?.length ? "Decisions" : "Key points"}:\n${decs
          .map((d) => `• ${d}`)
          .join("\n")}`
      );
    }
    if (ai_notes?.action_items?.length) {
      parts.push(
        `Action items:\n${ai_notes.action_items
          .map((a) => `• ${a.text}${a.owner ? ` — ${a.owner}` : ""}${a.due ? ` (due ${a.due})` : ""}`)
          .join("\n")}`
      );
    }
    await copyToClipboard(parts.join("\n\n"));
    onShowToast("Meeting notes copied — paste into email or chat");
  };

  const handleTimelineClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    setPos(ratio * totalDur);
  };

  const statusColor =
    meeting.status === "active"
      ? "mlog-c-green"
      : meeting.status === "ended"
        ? "mlog-c-muted"
        : "mlog-c-amber";

  return (
    <main className="mlog-panel">
      <div className="mlog-mhead">
        <div className="mlog-mtitle-row">
          <div style={{ minWidth: 0, flex: 1 }}>
            <h2>{meeting.title}</h2>
            <div className="mlog-minfo">
              <span className="mlog-minfo-item">
                <Calendar size={12} /> {formatFullDate(meeting.meeting_date)}
              </span>
              <span className="mlog-minfo-item">
                <Clock size={12} /> {formatAmPm(meeting.meeting_time)}
                {formatEndTimeAmPm(meeting.meeting_time, meeting.duration_seconds)
                  ? ` – ${formatEndTimeAmPm(meeting.meeting_time, meeting.duration_seconds)}`
                  : ""}
                {meeting.duration_seconds > 0
                  ? ` (${formatDurationShort(meeting.duration_seconds)})`
                  : ""}
              </span>
              <span className="mlog-minfo-item">
                <Link2 size={12} />
                <span className="mlog-code">{meetDisplayCode}</span>
              </span>
              <span className="mlog-minfo-item">
                <UserCheck size={12} /> Host: {meeting.host_name}
              </span>
              <span className="mlog-minfo-item">
                <Users size={12} /> {Math.max(1, participants.length)} participant
                {Math.max(1, participants.length) === 1 ? "" : "s"}
              </span>
            </div>

            <div className="mlog-minfo" style={{ marginTop: 8, gap: 8 }}>
              <span className={`mlog-badge ${statusColor}`} style={{ textTransform: "capitalize" }}>
                {meeting.status}
              </span>

              {primaryRecording?.gdrive_web_view_link ? (
                <a
                  href={primaryRecording.gdrive_web_view_link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mlog-badge mlog-c-red"
                  title="Open recording in Google Drive"
                >
                  <Radio size={11} /> Recorded to Drive <ExternalLink size={10} />
                </a>
              ) : (
                <span className="mlog-badge mlog-c-muted">
                  <Radio size={11} /> Not recorded
                </span>
              )}

              <span className={`mlog-badge ${hasTranscript ? "mlog-c-green" : "mlog-c-muted"}`}>
                <Subtitles size={11} />
                {hasTranscript
                  ? `Transcript · ${lines.length} segments · ${detail.word_count} words`
                  : "Transcription was off"}
              </span>
            </div>
          </div>

          <div style={{ display: "flex", gap: 7, flexShrink: 0 }}>
            <button
              type="button"
              className="mlog-btn"
              onClick={handleCopyLink}
              title="Copy Meet link"
            >
              <Copy size={13} />
            </button>
            <button
              type="button"
              className="mlog-btn"
              onClick={handleDownloadTranscript}
              disabled={!hasTranscript}
            >
              <Download size={13} /> Transcript
            </button>
            <button
              type="button"
              className="mlog-btn primary"
              onClick={handleShareNotes}
              disabled={!hasTranscript && !ai_notes?.summary}
            >
              <Send size={13} /> Share notes
            </button>
          </div>
        </div>

        {hasTranscript && (
          <>
            <div className="mlog-player">
              <button
                type="button"
                className="mlog-play"
                onClick={() => {
                  if (pos >= totalDur) setPos(0);
                  setPlaying((p) => !p);
                }}
                title="Step through the transcript"
              >
                {playing ? <Pause size={14} /> : <Play size={14} />}
              </button>
              <span className="mlog-time">{formatMmSs(pos)}</span>
              <div className="mlog-timeline" onClick={handleTimelineClick}>
                <div className="mlog-segs">
                  {lines[0]?.offset_sec > 0 && (
                    <span style={{ width: `${(lines[0].offset_sec / totalDur) * 100}%` }} />
                  )}
                  {lines.map((l, idx) => {
                    const nextSec = lines[idx + 1]
                      ? lines[idx + 1].offset_sec
                      : Math.min(totalDur, l.offset_sec + 20);
                    const widthPct = Math.max(0.5, ((nextSec - l.offset_sec) / totalDur) * 100);
                    return (
                      <span
                        key={l.id}
                        style={{
                          width: `${widthPct}%`,
                          background: getSpeakerColor(l.speaker_name),
                          opacity: 0.78,
                        }}
                        title={`${l.speaker_name} · ${formatMmSs(l.offset_sec)}`}
                      />
                    );
                  })}
                </div>
                <div
                  className="mlog-cursor"
                  style={{ left: `${Math.min(100, (pos / totalDur) * 100)}%` }}
                />
              </div>
              <span className="mlog-time">{formatMmSs(totalDur)}</span>
              <select
                className="mlog-sel"
                value={speed}
                onChange={(e) => setSpeed(Number(e.target.value))}
                title="Playback speed"
              >
                <option value={1}>1×</option>
                <option value={2}>2×</option>
                <option value={5}>5×</option>
                <option value={10}>10×</option>
              </select>
            </div>

            <div className="mlog-tools">
              <div className="mlog-search">
                <Search size={13} className="mlog-search-ic" />
                <input
                  type="text"
                  className="mlog-input"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search in transcript…"
                />
              </div>
              <select
                className="mlog-sel"
                value={speakerFilter}
                onChange={(e) => setSpeakerFilter(e.target.value)}
              >
                <option value="">All speakers</option>
                {speakers.map((sp) => (
                  <option key={sp} value={sp}>
                    {sp}
                  </option>
                ))}
              </select>
              <select
                className="mlog-sel"
                value={tagFilter}
                onChange={(e) => setTagFilter(e.target.value)}
              >
                <option value="">All moments</option>
                <option value="decision">Decisions</option>
                <option value="action">Action items</option>
                <option value="question">Questions</option>
              </select>
              <span className="mlog-time">
                {filteredLines.length} of {lines.length} lines
              </span>
            </div>
          </>
        )}
      </div>

      <div className="mlog-tr" ref={listRef}>
        {!hasTranscript ? (
          <div className="mlog-empty">
            <MicOff size={28} style={{ margin: "0 auto 10px", color: "#cbd5e1" }} />
            <b>No transcript for this meeting</b>
            AI Note Taker wasn&apos;t turned on during this meeting. Enable AI Note Taker inside the
            meeting controls to capture live transcripts and AI insights automatically.
          </div>
        ) : filteredLines.length === 0 ? (
          <div className="mlog-empty">
            <Search size={24} style={{ margin: "0 auto 8px", color: "#cbd5e1" }} />
            No transcript lines match your filters.
          </div>
        ) : (
          filteredLines.map(({ line, originalIdx }) => {
            const isNow = originalIdx === activeLineIdx;
            const tagInfo = line.tag ? TAG_META[line.tag] : null;
            return (
              <div
                key={line.id}
                ref={(el) => {
                  lineRefs.current[originalIdx] = el;
                }}
                className={`mlog-line ${isNow ? "now" : ""}`}
              >
                <div
                  className="mlog-avatar"
                  style={{ background: getSpeakerColor(line.speaker_name), marginTop: 2 }}
                >
                  {getInitials(line.speaker_name)}
                </div>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 4 }}>
                    <span className="mlog-who">{line.speaker_name}</span>
                    <button
                      type="button"
                      className="mlog-ts"
                      onClick={() => setPos(line.offset_sec)}
                      title="Jump to this moment"
                    >
                      {formatMmSs(line.offset_sec)}
                    </button>
                    {tagInfo && (
                      <span className={`mlog-badge ${tagInfo.cls}`} style={{ marginLeft: 4 }}>
                        {tagInfo.label}
                      </span>
                    )}
                  </div>
                  <p>{highlightMatch(line.text, search.trim())}</p>
                </div>
              </div>
            );
          })
        )}
      </div>
    </main>
  );
}
