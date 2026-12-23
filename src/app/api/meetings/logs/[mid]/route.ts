import { NextRequest, NextResponse } from "next/server";
import { db, ensureDatabaseSchema } from "@/lib/db";
import {
  buildMeetingOwnerScopeSql,
  getAuthenticatedUser,
  getScopedAccountUserIds,
} from "@/lib/auth";
import { normalizeMeetingId } from "@/lib/utils";
import {
  countWords,
  normalizeActionItems,
  normalizeSentiment,
  normalizeTranscriptTag,
  safeJsonParse,
} from "@/lib/meetingLogUtils";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ mid: string }> }
) {
  try {
    await ensureDatabaseSchema();
    const authUser = await getAuthenticatedUser(req);
    if (!authUser) {
      return NextResponse.json({ success: false, error: "Authentication required" }, { status: 401 });
    }

    const { mid: rawMid } = await context.params;
    const mid = normalizeMeetingId(rawMid || "");
    if (!mid) {
      return NextResponse.json({ success: false, error: "Missing meeting ID" }, { status: 400 });
    }

    const scopedIds = await getScopedAccountUserIds(authUser);
    const ownerScope = buildMeetingOwnerScopeSql(scopedIds, "");

    const [mRows]: any = await db.execute(
      `SELECT id, meeting_id, title, host_name, host_user_id, account_user_id, status,
              COALESCE(scheduled_date, DATE(created_at)) AS meeting_date,
              COALESCE(scheduled_time, TIME(created_at)) AS meeting_time,
              created_at, updated_at, ended_at
       FROM meetings
       WHERE (meeting_id = ? OR REPLACE(meeting_id, '-', '') = REPLACE(?, '-', ''))
         AND ${ownerScope.clause}
       LIMIT 1`,
      [mid, mid, ...ownerScope.params]
    );

    const meeting = mRows?.[0];
    if (!meeting) {
      return NextResponse.json({ success: false, error: "Meeting not found" }, { status: 404 });
    }

    const canonicalMid = meeting.meeting_id;

    const [[partRows], [recRows], [trRows], [noteRows], [revRows]]: any = await Promise.all([
      db.execute(
        `SELECT user_id, name, email, role, joined_at, last_seen
         FROM participants
         WHERE meeting_id = ?
         ORDER BY (role = 'host') DESC, joined_at ASC`,
        [canonicalMid]
      ),
      db.execute(
        `SELECT id, file_name, mime_type, file_size, duration_seconds,
                gdrive_file_id, gdrive_web_view_link, google_email, created_at
         FROM meeting_recordings
         WHERE meeting_id = ?
         ORDER BY id DESC
         LIMIT 10`,
        [canonicalMid]
      ),
      db.execute(
        `SELECT id, speaker_name, speaker_user_id, text, tag, spoken_at
         FROM meeting_transcripts
         WHERE meeting_id = ?
         ORDER BY id ASC
         LIMIT 1000`,
        [canonicalMid]
      ),
      db.execute(
        `SELECT summary, key_points_json, decisions_json, action_items_json,
                topics_json, sentiment_json, full_transcript, updated_at
         FROM meeting_ai_notes
         WHERE meeting_id = ?
         LIMIT 1`,
        [canonicalMid]
      ),
      db.execute(
        `SELECT id, meeting_id, reviewer_name, rating, tags, comment, created_at
         FROM meeting_reviews
         WHERE meeting_id = ? OR REPLACE(meeting_id, '-', '') = REPLACE(?, '-', '')
         ORDER BY id DESC
         LIMIT 50`,
        [canonicalMid, canonicalMid]
      ),
    ]);

    const participants = Array.isArray(partRows) ? partRows : [];
    const recordings = Array.isArray(recRows) ? recRows : [];
    const transcriptRaw = Array.isArray(trRows) ? trRows : [];
    const noteRow = noteRows?.[0] || null;
    const reviews = Array.isArray(revRows) ? revRows : [];

    // Determine timeline base timestamp
    const firstSpokenMs = transcriptRaw[0]?.spoken_at
      ? new Date(transcriptRaw[0].spoken_at).getTime()
      : null;
    const firstJoinMs = participants[0]?.joined_at
      ? Math.min(
          ...participants
            .map((p: any) => (p.joined_at ? new Date(p.joined_at).getTime() : Infinity))
            .filter(Number.isFinite)
        )
      : null;
    const baseMs =
      firstSpokenMs && firstJoinMs
        ? Math.min(firstSpokenMs, firstJoinMs)
        : firstSpokenMs || firstJoinMs || new Date(meeting.created_at).getTime();

    const lines = transcriptRaw.map((row: any, idx: number) => {
      const spokenMs = row.spoken_at ? new Date(row.spoken_at).getTime() : baseMs + idx * 15000;
      const offsetSec = Math.max(0, Math.round((spokenMs - baseMs) / 1000));
      return {
        id: row.id,
        speaker_name: String(row.speaker_name || "Speaker"),
        speaker_user_id: row.speaker_user_id || null,
        text: String(row.text || ""),
        tag: normalizeTranscriptTag(row.tag, row.text),
        spoken_at: row.spoken_at,
        offset_sec: offsetSec,
      };
    });

    // Compute total duration in seconds
    const maxRecSec = recordings.reduce(
      (mx: number, r: any) => Math.max(mx, Number(r.duration_seconds || 0)),
      0
    );
    const maxOffsetSec = lines.length > 0 ? lines[lines.length - 1].offset_sec + 15 : 0;
    let durationSeconds = Math.max(maxRecSec, maxOffsetSec);
    if (durationSeconds <= 0 && participants.length > 0) {
      const starts = participants
        .map((p: any) => (p.joined_at ? new Date(p.joined_at).getTime() : 0))
        .filter((t: number) => t > 0);
      const ends = participants
        .map((p: any) => (p.last_seen ? new Date(p.last_seen).getTime() : 0))
        .filter((t: number) => t > 0);
      if (starts.length && ends.length) {
        durationSeconds = Math.max(0, Math.round((Math.max(...ends) - Math.min(...starts)) / 1000));
      }
    }
    if (durationSeconds <= 0 && meeting.ended_at && meeting.created_at) {
      durationSeconds = Math.max(
        0,
        Math.round(
          (new Date(meeting.ended_at).getTime() - new Date(meeting.created_at).getTime()) / 1000
        )
      );
    }

    // Compute talk time per speaker (words / 2.4 sec, capped by gap to next line)
    const talkMap: Record<string, number> = {};
    let totalWords = 0;
    lines.forEach((l: any, i: number) => {
      const w = countWords(l.text);
      totalWords += w;
      const nextOffset = lines[i + 1] ? lines[i + 1].offset_sec : l.offset_sec + 30;
      const gap = Math.max(2, nextOffset - l.offset_sec);
      const sec = Math.min(gap, Math.max(1, w / 2.4));
      talkMap[l.speaker_name] = (talkMap[l.speaker_name] || 0) + sec;
    });

    const talkTime = Object.entries(talkMap)
      .map(([speaker, seconds]) => ({ speaker, seconds: Math.round(seconds) }))
      .sort((a, b) => b.seconds - a.seconds);

    const aiNotes = noteRow
      ? {
          summary: String(noteRow.summary || ""),
          key_points: safeJsonParse<string[]>(noteRow.key_points_json, []),
          decisions: safeJsonParse<string[]>(noteRow.decisions_json, []),
          action_items: normalizeActionItems(noteRow.action_items_json),
          topics: safeJsonParse<string[]>(noteRow.topics_json, []),
          sentiment: normalizeSentiment(noteRow.sentiment_json),
          full_transcript: String(noteRow.full_transcript || ""),
          updated_at: noteRow.updated_at || null,
        }
      : null;

    return NextResponse.json(
      {
        success: true,
        detail: {
          meeting: {
            id: meeting.id,
            meeting_id: canonicalMid,
            title: meeting.title || "Untitled Meeting",
            host_name: meeting.host_name || authUser.fullname || "Host",
            status: meeting.status || "waiting",
            meeting_date: String(meeting.meeting_date).slice(0, 10),
            meeting_time: String(meeting.meeting_time || "00:00").slice(0, 5),
            created_at: meeting.created_at,
            ended_at: meeting.ended_at || null,
            duration_seconds: durationSeconds,
          },
          participants,
          recordings,
          transcript: lines,
          word_count: totalWords,
          talk_time: talkTime,
          ai_notes: aiNotes,
          reviews,
        },
      },
      { headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  } catch (err: any) {
    console.error("Meeting log detail API error:", err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
