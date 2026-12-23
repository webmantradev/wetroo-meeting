import type { SentimentBreakdown, StructuredActionItem, TranscriptTag } from "@/lib/meetingLogUtils";
import type { MeetingReviewRecord } from "@/types/meeting";

export interface LogParticipant {
  user_id: string;
  name: string;
  email?: string | null;
  role: "host" | "cohost" | "guest" | string;
  joined_at?: string | null;
  last_seen?: string | null;
}

export interface LogMeetingSummary {
  id: number;
  meeting_id: string;
  title: string;
  host_name: string;
  status: "waiting" | "active" | "ended" | string;
  meeting_date: string;
  meeting_time: string;
  created_at: string;
  ended_at?: string | null;
  duration_seconds: number;
  has_recording: boolean;
  recording_url?: string | null;
  has_transcript: boolean;
  transcript_segments: number;
  word_count: number;
  has_external: boolean;
  decisions_count: number;
  actions_total: number;
  actions_done: number;
  participants: LogParticipant[];
  review_count?: number;
  review_avg?: number | null;
  search_blob: string;
}

export interface LogTranscriptLine {
  id: number;
  speaker_name: string;
  speaker_user_id?: string | null;
  text: string;
  tag: TranscriptTag | null;
  spoken_at?: string | null;
  offset_sec: number;
}

export interface LogRecording {
  id: number;
  file_name: string;
  mime_type?: string;
  file_size?: number;
  duration_seconds?: number;
  gdrive_file_id?: string | null;
  gdrive_web_view_link?: string | null;
  google_email?: string | null;
  created_at?: string;
}

export interface LogAiNotes {
  summary: string;
  key_points: string[];
  decisions: string[];
  action_items: StructuredActionItem[];
  topics: string[];
  sentiment: SentimentBreakdown | null;
  full_transcript: string;
  updated_at?: string | null;
}

export interface LogMeetingDetail {
  meeting: {
    id: number;
    meeting_id: string;
    title: string;
    host_name: string;
    status: string;
    meeting_date: string;
    meeting_time: string;
    created_at: string;
    ended_at?: string | null;
    duration_seconds: number;
  };
  participants: LogParticipant[];
  recordings: LogRecording[];
  transcript: LogTranscriptLine[];
  word_count: number;
  talk_time: Array<{ speaker: string; seconds: number }>;
  ai_notes: LogAiNotes | null;
  reviews?: MeetingReviewRecord[];
}

const AVATAR_PALETTE = [
  "#7539FF",
  "#1A73E8",
  "#0D9488",
  "#DB2777",
  "#EA580C",
  "#0EA5E9",
  "#16A34A",
  "#CA8A04",
  "#9333EA",
  "#E11D48",
  "#475569",
];

export function getSpeakerColor(name: string): string {
  const s = String(name || "User").trim().toLowerCase();
  let hash = 0;
  for (let i = 0; i < s.length; i++) {
    hash = (hash * 31 + s.charCodeAt(i)) | 0;
  }
  return AVATAR_PALETTE[Math.abs(hash) % AVATAR_PALETTE.length];
}

export function getInitials(name: string): string {
  const parts = String(name || "U")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "U";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function formatMmSs(sec: number): string {
  const s = Math.max(0, Math.round(sec || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return (h ? `${h}:${String(m).padStart(2, "0")}` : String(m)) + ":" + String(r).padStart(2, "0");
}

export function formatDurationShort(sec: number): string {
  const s = Math.max(0, Math.round(sec || 0));
  if (s < 60) return s > 0 ? `${s}s` : "—";
  const mins = Math.round(s / 60);
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
}

export function formatAmPm(hhmm: string): string {
  if (!hhmm || !hhmm.includes(":")) return "";
  const [rawH, rawM] = hhmm.split(":").map(Number);
  if (Number.isNaN(rawH) || Number.isNaN(rawM)) return hhmm;
  const suffix = rawH >= 12 ? "PM" : "AM";
  const h = rawH % 12 || 12;
  return `${h}:${String(rawM).padStart(2, "0")} ${suffix}`;
}

export function formatEndTimeAmPm(startHhmm: string, durationSeconds: number): string {
  if (!startHhmm || !startHhmm.includes(":") || durationSeconds < 60) return "";
  const [rawH, rawM] = startHhmm.split(":").map(Number);
  if (Number.isNaN(rawH) || Number.isNaN(rawM)) return "";
  const totalMin = (rawH * 60 + rawM + Math.round(durationSeconds / 60)) % (24 * 60);
  const endH = Math.floor(totalMin / 60);
  const endM = totalMin % 60;
  return formatAmPm(`${String(endH).padStart(2, "0")}:${String(endM).padStart(2, "0")}`);
}

export function formatIsoTimeAmPm(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return formatAmPm(`${hh}:${mm}`);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function formatDayLabel(dateIso: string): string {
  const parts = String(dateIso || "").split("-").map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return dateIso;
  const dt = new Date(parts[0], parts[1] - 1, parts[2]);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffDays = Math.round((today.getTime() - dt.getTime()) / 86400000);
  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Yesterday";
  return `${DAYS[dt.getDay()]}, ${dt.getDate()} ${MONTHS[dt.getMonth()]}`;
}

export function formatFullDate(dateIso: string): string {
  const parts = String(dateIso || "").split("-").map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return dateIso;
  const dt = new Date(parts[0], parts[1] - 1, parts[2]);
  return `${DAYS[dt.getDay()]}, ${dt.getDate()} ${MONTHS[dt.getMonth()]} ${dt.getFullYear()}`;
}
