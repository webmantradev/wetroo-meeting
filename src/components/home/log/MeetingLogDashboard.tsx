"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckSquare,
  Clock,
  FileText,
  Gavel,
  LogIn,
  Video,
} from "lucide-react";
import "@/styles/meeting-log.css";
import type { AuthUser } from "@/lib/auth";
import type { LogMeetingDetail, LogMeetingSummary } from "@/types/meetingLog";
import LogMeetingList, { type LogListFilter } from "./LogMeetingList";
import LogTranscriptPanel from "./LogTranscriptPanel";
import LogInsightsPanel from "./LogInsightsPanel";

interface MeetingLogDashboardProps {
  user: AuthUser | null;
  isAuthLoading: boolean;
  onOpenLogin: () => void;
  onShowToast: (msg: string) => void;
}

export default function MeetingLogDashboard({
  user,
  isAuthLoading,
  onOpenLogin,
  onShowToast,
}: MeetingLogDashboardProps) {
  const [rangeDays, setRangeDays] = useState<"7" | "30" | "all">("30");
  const [meetings, setMeetings] = useState<LogMeetingSummary[]>([]);
  const [isLoadingList, setIsLoadingList] = useState(true);
  const [selectedMid, setSelectedMid] = useState<string | null>(null);
  const [detail, setDetail] = useState<LogMeetingDetail | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);
  const [isGeneratingAi, setIsGeneratingAi] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [listFilter, setListFilter] = useState<LogListFilter>("all");
  const [gdriveStatus, setGdriveStatus] = useState<{
    connected: boolean;
    email?: string | null;
  } | null>(null);

  // Load Google Drive connection status
  useEffect(() => {
    if (!user) {
      setGdriveStatus(null);
      return;
    }
    fetch("/api/gdrive/status", { cache: "no-store" })
      .then((r) => r.json())
      .then((data) => {
        if (data.success) {
          setGdriveStatus({ connected: Boolean(data.connected), email: data.email || null });
        }
      })
      .catch(() => {});
  }, [user]);

  // Load meeting logs list
  const loadLogs = useCallback(
    async (days: "7" | "30" | "all", keepSelection = false) => {
      if (!user) {
        setMeetings([]);
        setSelectedMid(null);
        setDetail(null);
        setIsLoadingList(false);
        return;
      }

      setIsLoadingList(true);
      try {
        const res = await fetch(`/api/meetings/logs?days=${encodeURIComponent(days)}`, {
          cache: "no-store",
        });
        const data = await res.json();
        if (data.success && Array.isArray(data.meetings)) {
          setMeetings(data.meetings);
          setSelectedMid((prev) => {
            if (keepSelection && prev && data.meetings.some((m: LogMeetingSummary) => m.meeting_id === prev)) {
              return prev;
            }
            return data.meetings[0]?.meeting_id || null;
          });
        } else {
          setMeetings([]);
          setSelectedMid(null);
          setDetail(null);
        }
      } catch {
        setMeetings([]);
      } finally {
        setIsLoadingList(false);
      }
    },
    [user]
  );

  useEffect(() => {
    if (!isAuthLoading) {
      loadLogs(rangeDays, false);
    }
  }, [rangeDays, isAuthLoading, loadLogs]);

  // Load selected meeting detail
  const loadDetail = useCallback(
    async (mid: string | null) => {
      if (!mid || !user) {
        setDetail(null);
        return;
      }
      setIsLoadingDetail(true);
      try {
        const res = await fetch(`/api/meetings/logs/${encodeURIComponent(mid)}`, {
          cache: "no-store",
        });
        const data = await res.json();
        if (data.success && data.detail) {
          setDetail(data.detail);
        } else {
          setDetail(null);
        }
      } catch {
        setDetail(null);
      } finally {
        setIsLoadingDetail(false);
      }
    },
    [user]
  );

  useEffect(() => {
    loadDetail(selectedMid);
  }, [selectedMid, loadDetail]);

  // Persist action item checkbox toggle
  const handleToggleActionItem = useCallback(
    async (index: number, done: boolean) => {
      if (!detail) return;
      const mid = detail.meeting.meeting_id;

      // Optimistic update on detail
      setDetail((prev) => {
        if (!prev || !prev.ai_notes) return prev;
        const nextItems = prev.ai_notes.action_items.map((item, i) =>
          i === index ? { ...item, done } : item
        );
        return {
          ...prev,
          ai_notes: { ...prev.ai_notes, action_items: nextItems },
        };
      });

      // Optimistic update on KPI list counts
      setMeetings((prev) =>
        prev.map((m) => {
          if (m.meeting_id !== mid) return m;
          const nextDone = Math.max(0, Math.min(m.actions_total, m.actions_done + (done ? 1 : -1)));
          return { ...m, actions_done: nextDone };
        })
      );

      try {
        const res = await fetch("/api/ai-notes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "toggle_action_item", mid, index, done }),
        });
        const data = await res.json();
        if (!data.success) {
          onShowToast(data.error || "Failed to update action item");
          loadDetail(mid);
          loadLogs(rangeDays, true);
        }
      } catch {
        onShowToast("Network error saving action item");
        loadDetail(mid);
      }
    },
    [detail, loadDetail, loadLogs, onShowToast, rangeDays]
  );

  // Generate or refresh AI insights for selected meeting
  const handleGenerateInsights = useCallback(async () => {
    if (!detail) return;
    const mid = detail.meeting.meeting_id;
    setIsGeneratingAi(true);
    try {
      const res = await fetch("/api/ai-notes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "generate",
          mid,
          title: detail.meeting.title,
        }),
      });
      const data = await res.json();
      if (data.success) {
        onShowToast("AI insights updated");
        await Promise.all([loadDetail(mid), loadLogs(rangeDays, true)]);
      } else {
        onShowToast(data.error || "Unable to generate AI insights");
      }
    } catch {
      onShowToast("Network error generating AI insights");
    } finally {
      setIsGeneratingAi(false);
    }
  }, [detail, loadDetail, loadLogs, onShowToast, rangeDays]);

  // Compute KPI strip values
  const kpis = useMemo(() => {
    const total = meetings.length;
    const externalCount = meetings.filter((m) => m.has_external).length;
    const totalSec = meetings.reduce((s, m) => s + (m.duration_seconds || 0), 0);
    const totalMin = Math.round(totalSec / 60);
    const avgMin = total > 0 ? Math.round(totalMin / total) : 0;
    const transcribed = meetings.filter((m) => m.has_transcript).length;
    const coveragePct = total > 0 ? Math.round((transcribed / total) * 100) : 0;
    const actionsTotal = meetings.reduce((s, m) => s + (m.actions_total || 0), 0);
    const actionsDone = meetings.reduce((s, m) => s + (m.actions_done || 0), 0);
    const actionsOpen = Math.max(0, actionsTotal - actionsDone);
    const decisionsTotal = meetings.reduce((s, m) => s + (m.decisions_count || 0), 0);

    return {
      total,
      externalCount,
      timeLabel: `${Math.floor(totalMin / 60)}h ${totalMin % 60}m`,
      avgMin,
      transcribed,
      coveragePct,
      actionsTotal,
      actionsOpen,
      actionsDone,
      decisionsTotal,
    };
  }, [meetings]);

  if (!isAuthLoading && !user) {
    return (
      <div className="mlog-root" style={{ alignItems: "center", justifyContent: "center", padding: 32 }}>
        <div
          className="mlog-panel"
          style={{ maxWidth: 420, width: "100%", padding: 32, textAlign: "center" }}
        >
          <div className="mlog-brand-icon" style={{ margin: "0 auto 14px", width: 44, height: 44 }}>
            <Video size={20} />
          </div>
          <h2 style={{ fontSize: 18, fontWeight: 700, margin: "0 0 8px" }}>Meeting Intelligence Log</h2>
          <p style={{ color: "#64748b", fontSize: 13.5, margin: "0 0 20px", lineHeight: 1.55 }}>
            Sign in with your Wetroo account to view meeting logs, searchable transcripts, talk-time
            analytics, and AI summaries.
          </p>
          <button
            type="button"
            className="mlog-btn primary"
            style={{ margin: "0 auto", padding: "9px 18px", fontSize: 13 }}
            onClick={onOpenLogin}
          >
            <LogIn size={15} /> Sign in to Wetroo Meet
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mlog-root">
      {/* Sub-header */}
      <div className="mlog-topbar">
        <div className="mlog-brand">
          <div className="mlog-brand-icon">
            <Video size={17} />
          </div>
          <div>
            <h1>Meeting Intelligence</h1>
            <small>
              Wetroo Meet logs, AI transcripts &amp; summaries
              {user?.fullname ? ` · ${user.fullname}` : ""}
            </small>
          </div>
        </div>

        <div className="mlog-topbar-right">
          {gdriveStatus && (
            <span
              className={`mlog-conn ${gdriveStatus.connected ? "" : "off"}`}
              title={gdriveStatus.email || "Google Drive recording storage"}
            >
              <span className="mlog-dot" />
              {gdriveStatus.connected ? "Google Drive connected" : "Google Drive not connected"}
            </span>
          )}
          <select
            className="mlog-sel"
            value={rangeDays}
            onChange={(e) => setRangeDays(e.target.value as "7" | "30" | "all")}
          >
            <option value="7">Last 7 days</option>
            <option value="30">Last 30 days</option>
            <option value="all">All time</option>
          </select>
        </div>
      </div>

      {/* KPI Strip */}
      <section className="mlog-kpis">
        <div className="mlog-kpi">
          <div className="mlog-kpi-ic mlog-c-blue">
            <Video size={17} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div className="mlog-kpi-lbl">Meetings</div>
            <div className="mlog-kpi-val">{kpis.total}</div>
            <div className="mlog-kpi-sub">{kpis.externalCount} with external guests</div>
          </div>
        </div>

        <div className="mlog-kpi">
          <div className="mlog-kpi-ic mlog-c-violet">
            <Clock size={17} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div className="mlog-kpi-lbl">Time in meetings</div>
            <div className="mlog-kpi-val">{kpis.timeLabel}</div>
            <div className="mlog-kpi-sub">Avg {kpis.avgMin} min / meeting</div>
          </div>
        </div>

        <div className="mlog-kpi">
          <div className="mlog-kpi-ic mlog-c-green">
            <FileText size={17} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div className="mlog-kpi-lbl">Transcribed</div>
            <div className="mlog-kpi-val">
              {kpis.transcribed} / {kpis.total}
            </div>
            <div className="mlog-kpi-sub">{kpis.coveragePct}% coverage</div>
          </div>
        </div>

        <div className="mlog-kpi">
          <div className="mlog-kpi-ic mlog-c-amber">
            <CheckSquare size={17} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div className="mlog-kpi-lbl">Action items</div>
            <div className="mlog-kpi-val">{kpis.actionsTotal}</div>
            <div className="mlog-kpi-sub">
              {kpis.actionsOpen} open · {kpis.actionsDone} done
            </div>
          </div>
        </div>

        <div className="mlog-kpi">
          <div className="mlog-kpi-ic mlog-c-red">
            <Gavel size={17} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div className="mlog-kpi-lbl">Decisions logged</div>
            <div className="mlog-kpi-val">{kpis.decisionsTotal}</div>
            <div className="mlog-kpi-sub">Across transcribed meetings</div>
          </div>
        </div>
      </section>

      {/* Main 3-column workspace */}
      <section className="mlog-grid">
        <LogMeetingList
          meetings={meetings}
          selectedMid={selectedMid}
          searchQuery={searchQuery}
          filter={listFilter}
          isLoading={isLoadingList || isAuthLoading}
          onSearchChange={setSearchQuery}
          onFilterChange={setListFilter}
          onSelectMeeting={setSelectedMid}
        />

        <LogTranscriptPanel
          detail={detail}
          isLoading={isLoadingDetail}
          onShowToast={onShowToast}
        />

        <LogInsightsPanel
          detail={detail}
          isGenerating={isGeneratingAi}
          onToggleActionItem={handleToggleActionItem}
          onGenerateInsights={handleGenerateInsights}
        />
      </section>
    </div>
  );
}
