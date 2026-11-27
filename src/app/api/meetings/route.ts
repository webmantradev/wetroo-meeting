import { NextRequest, NextResponse } from "next/server";
import { db, ensureDatabaseSchema } from "@/lib/db";
import { generateMeetingId, normalizeMeetingId } from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    await ensureDatabaseSchema();
    const sp = req.nextUrl.searchParams;
    const date = sp.get("date");

    if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
      const [meetings]: any = await db.execute(
        `SELECT id, meeting_id, title, host_name, status, is_locked,
                COALESCE(scheduled_date, DATE(created_at)) AS meeting_date,
                COALESCE(scheduled_time, TIME(created_at)) AS meeting_time,
                created_at
         FROM meetings
         WHERE COALESCE(scheduled_date, DATE(created_at)) = ?
         ORDER BY COALESCE(scheduled_time, TIME(created_at)) DESC, id DESC`,
        [date]
      );
      return NextResponse.json(
        { success: true, date, meetings },
        { headers: { "Cache-Control": "no-store, max-age=0" } }
      );
    }

    const rawMid = sp.get("mid") || "";
    const mid = normalizeMeetingId(rawMid);

    if (!mid) {
      const [meetings]: any = await db.execute(
        `SELECT meeting_id, title, host_name, status, is_locked, created_at, scheduled_date, scheduled_time
         FROM meetings ORDER BY created_at DESC LIMIT 10`
      );
      return NextResponse.json({ success: true, meetings });
    }

    const [rows]: any = await db.execute(
      "SELECT * FROM meetings WHERE meeting_id = ? OR REPLACE(meeting_id, '-', '') = REPLACE(?, '-', '')",
      [mid, mid]
    );
    const meeting = rows[0];

    if (!meeting) {
      return NextResponse.json({ error: "Meeting not found", exists: false }, { status: 404 });
    }

    const [cntRows]: any = await db.execute(
      `SELECT COUNT(*) as active_count FROM participants
       WHERE (meeting_id = ? OR REPLACE(meeting_id, '-', '') = REPLACE(?, '-', ''))
         AND status = 'joined' AND last_seen >= NOW() - INTERVAL 45 SECOND`,
      [mid, mid]
    );
    const activeCount = Number(cntRows[0]?.active_count || 0);

    return NextResponse.json({
      success: true,
      exists: true,
      meeting,
      active_count: activeCount,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    await ensureDatabaseSchema();
    const data = await req.json().catch(() => ({}));
    const action = String(data.action || "status").trim();
    const rawMid = String(data.mid || data.meeting_id || "");
    const mid = normalizeMeetingId(rawMid);
    const appBaseUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";

    // Action 1: Create a meeting for later (Google Meet style: xxx-yyyy-zzz)
    if (action === "create_later") {
      const newMid = generateMeetingId();
      const title = String(data.title || "Scheduled meeting").trim();
      const hostName = String(data.host_name || "Host").trim();
      const hostUserId = String(data.host_user_id || `user_host_${Math.random().toString(36).slice(2, 8)}`).trim();
      const nowUtc = new Date();
      const schDate = data.date ? String(data.date).trim() : nowUtc.toISOString().slice(0, 10);
      const schTime = data.time ? String(data.time).trim() : nowUtc.toISOString().slice(11, 19);

      await db.execute(
        `INSERT INTO meetings (meeting_id, title, host_name, host_user_id, status, scheduled_date, scheduled_time)
         VALUES (?, ?, ?, ?, 'waiting', ?, ?)`,
        [newMid, title, hostName, hostUserId, schDate, schTime]
      );

      const meetingUrl = `${appBaseUrl}/${newMid}`;

      return NextResponse.json({
        success: true,
        meeting_id: newMid,
        formatted_id: newMid,
        title,
        url: meetingUrl,
      });
    }

    // Action 2: Start an instant meeting (Google Meet style: xxx-yyyy-zzz)
    if (action === "create_instant") {
      const newMid = generateMeetingId();
      const title = String(data.title || "Instant meeting").trim();
      const hostName = String(data.host_name || "Host").trim();
      const hostUserId = String(data.host_user_id || `user_host_${Math.random().toString(36).slice(2, 8)}`).trim();
      const nowUtc = new Date();
      const curDate = nowUtc.toISOString().slice(0, 10);
      const curTime = nowUtc.toISOString().slice(11, 19);

      await db.execute(
        `INSERT INTO meetings (meeting_id, title, host_name, host_user_id, status, scheduled_date, scheduled_time)
         VALUES (?, ?, ?, ?, 'active', ?, ?)`,
        [newMid, title, hostName, hostUserId, curDate, curTime]
      );

      const meetingUrl = `${appBaseUrl}/meeting/${newMid}?role=host&title=Instant+meeting&instant=1`;

      return NextResponse.json({
        success: true,
        meeting_id: newMid,
        url: meetingUrl,
      });
    }

    if (!mid) {
      return NextResponse.json({ error: "Missing meeting ID" }, { status: 400 });
    }

    switch (action) {
      case "create": {
        const title = String(data.title || "Sales meeting").trim();
        const hostName = String(data.host_name || "Host").trim();
        const hostUserId = String(data.host_user_id || `user_host_${Math.random().toString(36).slice(2, 8)}`).trim();

        await db.execute(
          `INSERT INTO meetings (meeting_id, title, host_name, host_user_id, status)
           VALUES (?, ?, ?, ?, 'active')
           ON DUPLICATE KEY UPDATE title = VALUES(title), host_name = VALUES(host_name), status = 'active'`,
          [mid, title, hostName, hostUserId]
        );
        return NextResponse.json({ success: true, mid, title });
      }

      case "lock": {
        const locked = data.locked ? 1 : 0;
        await db.execute(
          "UPDATE meetings SET is_locked = ? WHERE meeting_id = ? OR REPLACE(meeting_id, '-', '') = REPLACE(?, '-', '')",
          [locked, mid, mid]
        );
        return NextResponse.json({ success: true, is_locked: Boolean(locked) });
      }

      case "toggle_whiteboard": {
        const active = data.active ? 1 : 0;
        const collab = data.collaborative ? 1 : 0;
        await db.execute(
          "UPDATE meetings SET whiteboard_active = ?, whiteboard_collab = ? WHERE meeting_id = ? OR REPLACE(meeting_id, '-', '') = REPLACE(?, '-', '')",
          [active, collab, mid, mid]
        );
        await db.execute(
          "UPDATE whiteboard_sessions SET is_active = ?, collaborative = ? WHERE meeting_id = ? OR REPLACE(meeting_id, '-', '') = REPLACE(?, '-', '')",
          [active, collab, mid, mid]
        );
        return NextResponse.json({
          success: true,
          whiteboard_active: Boolean(active),
          whiteboard_collab: Boolean(collab),
        });
      }

      case "end": {
        await db.execute(
          "UPDATE meetings SET status = 'ended' WHERE meeting_id = ? OR REPLACE(meeting_id, '-', '') = REPLACE(?, '-', '')",
          [mid, mid]
        );
        return NextResponse.json({ success: true, status: "ended" });
      }

      default:
        return NextResponse.json({ error: `Unknown action: ${action}` }, { status: 400 });
    }
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    await ensureDatabaseSchema();
    const sp = req.nextUrl.searchParams;
    const rawMid = sp.get("mid") || "";
    const mid = normalizeMeetingId(rawMid);
    if (!mid) {
      return NextResponse.json({ error: "Missing meeting ID" }, { status: 400 });
    }

    await db.execute(
      "UPDATE meetings SET status = 'ended' WHERE meeting_id = ? OR REPLACE(meeting_id, '-', '') = REPLACE(?, '-', '')",
      [mid, mid]
    );
    return NextResponse.json({ success: true, meeting_id: mid, status: "ended" });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
