import { NextRequest, NextResponse } from "next/server";
import { db, ensureDatabaseSchema } from "@/lib/db";
import {
  buildMeetingOwnerScopeSql,
  getAuthenticatedUser,
  getScopedAccountUserIds,
} from "@/lib/auth";
import {
  countWords,
  normalizeActionItems,
  safeJsonParse,
} from "@/lib/meetingLogUtils";

export const dynamic = "force-dynamic";

function toDateStr(val: unknown): string {
  if (!val) return new Date().toISOString().slice(0, 10);
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  const s = String(val);
  const m = s.match(/(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : new Date().toISOString().slice(0, 10);
}

function toTimeStr(val: unknown): string {
  if (!val) return "00:00";
  const s = String(val);
  const m = s.match(/(\d{2}:\d{2})/);
  return m ? m[1] : "00:00";
}

export async function GET(req: NextRequest) {
  try {
    await ensureDatabaseSchema();
    const authUser = await getAuthenticatedUser(req);
    if (!authUser) {
      return NextResponse.json(
        { success: true, authenticated: false, meetings: [] },
        { headers: { "Cache-Control": "no-store, max-age=0" } }
      );
    }

    const daysParam = (req.nextUrl.searchParams.get("days") || "30").toLowerCase();
    const daysNum = daysParam === "all" ? null : Math.max(1, Math.min(365, Number(daysParam) || 30));

    const scopedIds = await getScopedAccountUserIds(authUser);
    const ownerScope = buildMeetingOwnerScopeSql(scopedIds, "m");

    const dateFilterSql = daysNum
      ? `AND COALESCE(m.scheduled_date, DATE(m.created_at)) >= DATE_SUB(CURDATE(), INTERVAL ? DAY)`
      : "";
    const params: any[] = [...ownerScope.params];
    if (daysNum) params.push(daysNum - 1);

    const [meetingRows]: any = await db.execute(
      `SELECT m.id, m.meeting_id, m.title, m.host_name, m.host_user_id, m.status,
              COALESCE(m.scheduled_date, DATE(m.created_at)) AS meeting_date,
              COALESCE(m.scheduled_time, TIME(m.created_at)) AS meeting_time,
              m.created_at, m.updated_at, m.ended_at,
              an.summary, an.key_points_json, an.decisions_json, an.action_items_json,
              an.full_transcript
       FROM meetings m
       LEFT JOIN meeting_ai_notes an ON an.meeting_id = m.meeting_id
       WHERE ${ownerScope.clause}
         ${dateFilterSql}
       ORDER BY COALESCE(m.scheduled_date, DATE(m.created_at)) DESC,
                COALESCE(m.scheduled_time, TIME(m.created_at)) DESC,
                m.id DESC
       LIMIT 150`,
      params
    );

    const rows: any[] = Array.isArray(meetingRows) ? meetingRows : [];
    if (rows.length === 0) {
      return NextResponse.json(
        { success: true, authenticated: true, meetings: [] },
        { headers: { "Cache-Control": "no-store, max-age=0" } }
      );
    }

    const mids = rows.map((r) => r.meeting_id);
    const placeholders = mids.map(() => "?").join(",");

    // Fetch participants, recordings, transcript stats, and reviews in parallel
    const [[partRows], [recRows], [trRows], [revRows]]: any = await Promise.all([
      db.execute(
        `SELECT meeting_id, user_id, name, email, role, joined_at, last_seen
         FROM participants
         WHERE meeting_id IN (${placeholders})
         ORDER BY (role = 'host') DESC, joined_at ASC`,
        mids
      ),
      db.execute(
        `SELECT meeting_id, COUNT(*) AS rec_count, MAX(duration_seconds) AS max_duration,
                MAX(gdrive_web_view_link) AS gdrive_link
         FROM meeting_recordings
         WHERE meeting_id IN (${placeholders})
         GROUP BY meeting_id`,
        mids
      ),
      db.execute(
        `SELECT meeting_id, COUNT(*) AS seg_count,
                MIN(spoken_at) AS first_spoken, MAX(spoken_at) AS last_spoken
         FROM meeting_transcripts
         WHERE meeting_id IN (${placeholders})
         GROUP BY meeting_id`,
        mids
      ),
      db.execute(
        `SELECT REPLACE(meeting_id, '-', '') AS norm_mid,
                COUNT(*) AS review_count,
                ROUND(AVG(rating), 1) AS review_avg
         FROM meeting_reviews
         WHERE REPLACE(meeting_id, '-', '') IN (${placeholders})
         GROUP BY REPLACE(meeting_id, '-', '')`,
        mids.map((id) => String(id).replace(/-/g, ""))
      ),
    ]);

    const partMap = new Map<string, any[]>();
    for (const p of Array.isArray(partRows) ? partRows : []) {
      const list = partMap.get(p.meeting_id) || [];
      list.push(p);
      partMap.set(p.meeting_id, list);
    }

    const recMap = new Map<string, any>();
    for (const r of Array.isArray(recRows) ? recRows : []) {
      recMap.set(r.meeting_id, r);
    }

    const trMap = new Map<string, any>();
    for (const t of Array.isArray(trRows) ? trRows : []) {
      trMap.set(t.meeting_id, t);
    }

    const revMap = new Map<string, { count: number; avg: number | null }>();
    for (const rv of Array.isArray(revRows) ? revRows : []) {
      revMap.set(String(rv.norm_mid || ""), {
        count: Number(rv.review_count || 0),
        avg: rv.review_avg != null ? Number(rv.review_avg) : null,
      });
    }

    const hostDomain = authUser.email?.includes("@")
      ? authUser.email.split("@")[1].toLowerCase()
      : null;

    const meetings = rows.map((m) => {
      const participants = partMap.get(m.meeting_id) || [];
      const rec = recMap.get(m.meeting_id);
      const tr = trMap.get(m.meeting_id);

      const segCount = Number(tr?.seg_count || 0);
      const fullTr = String(m.full_transcript || "");
      const hasTranscript = segCount > 0 || fullTr.trim().length > 0;
      const wordCount = fullTr.trim() ? countWords(fullTr) : 0;

      // Derive duration in seconds: recording -> participant span -> transcript span -> ended_at - created_at
      let durationSeconds = Number(rec?.max_duration || 0);
      if (durationSeconds <= 0 && participants.length > 0) {
        const starts = participants
          .map((p) => (p.joined_at ? new Date(p.joined_at).getTime() : 0))
          .filter((t) => t > 0);
        const ends = participants
          .map((p) => (p.last_seen ? new Date(p.last_seen).getTime() : 0))
          .filter((t) => t > 0);
        if (starts.length && ends.length) {
          durationSeconds = Math.max(0, Math.round((Math.max(...ends) - Math.min(...starts)) / 1000));
        }
      }
      if (durationSeconds <= 0 && tr?.first_spoken && tr?.last_spoken) {
        durationSeconds = Math.max(
          0,
          Math.round(
            (new Date(tr.last_spoken).getTime() - new Date(tr.first_spoken).getTime()) / 1000
          )
        );
      }
      if (durationSeconds <= 0 && m.ended_at && m.created_at) {
        durationSeconds = Math.max(
          0,
          Math.round((new Date(m.ended_at).getTime() - new Date(m.created_at).getTime()) / 1000)
        );
      }

      const actions = normalizeActionItems(m.action_items_json);
      const actionsTotal = actions.length;
      const actionsDone = actions.filter((a) => a.done).length;
      const decisions = safeJsonParse<string[]>(m.decisions_json, []);
      const keyPoints = safeJsonParse<string[]>(m.key_points_json, []);
      const decisionsCount = decisions.length > 0 ? decisions.length : keyPoints.length;

      const hasExternal = participants.some((p) => {
        if (p.role === "guest") return true;
        if (hostDomain && p.email && String(p.email).includes("@")) {
          return String(p.email).split("@")[1].toLowerCase() !== hostDomain;
        }
        return false;
      });

      return {
        id: m.id,
        meeting_id: m.meeting_id,
        title: m.title || "Untitled Meeting",
        host_name: m.host_name || authUser.fullname || "Host",
        status: m.status || "waiting",
        meeting_date: toDateStr(m.meeting_date),
        meeting_time: toTimeStr(m.meeting_time),
        created_at: m.created_at,
        ended_at: m.ended_at || null,
        duration_seconds: durationSeconds,
        has_recording: Boolean(rec && Number(rec.rec_count) > 0),
        recording_url: rec?.gdrive_link || null,
        has_transcript: hasTranscript,
        transcript_segments: segCount,
        word_count: wordCount,
        has_external: hasExternal,
        decisions_count: decisionsCount,
        actions_total: actionsTotal,
        actions_done: actionsDone,
        participants: participants.map((p) => ({
          user_id: p.user_id,
          name: p.name,
          email: p.email || null,
          role: p.role || "guest",
          joined_at: p.joined_at,
          last_seen: p.last_seen,
        })),
        review_count: revMap.get(String(m.meeting_id || "").replace(/-/g, ""))?.count || 0,
        review_avg: revMap.get(String(m.meeting_id || "").replace(/-/g, ""))?.avg ?? null,
        search_blob: `${m.title || ""} ${m.host_name || ""} ${m.meeting_id || ""} ${participants
          .map((p) => p.name)
          .join(" ")} ${fullTr}`.toLowerCase(),
      };
    });

    return NextResponse.json(
      { success: true, authenticated: true, meetings },
      { headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  } catch (err: any) {
    console.error("Meeting logs API error:", err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
