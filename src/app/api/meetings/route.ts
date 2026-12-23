import { NextRequest, NextResponse } from "next/server";
import { db, ensureDatabaseSchema } from "@/lib/db";
import {
  buildMeetingOwnerScopeSql,
  getAuthenticatedUser,
  getScopedAccountUserIds,
  resolveIsUserHostForMeeting,
} from "@/lib/auth";
import { generateMeetingId, normalizeMeetingId } from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    await ensureDatabaseSchema();
    const sp = req.nextUrl.searchParams;
    const date = sp.get("date");
    const scope = sp.get("scope");

    // Scope: Previous / All account meetings (requires Wetroo login; includes team members for account owners)
    if (scope === "previous" || scope === "all") {
      const authUser = await getAuthenticatedUser(req);
      if (!authUser) {
        return NextResponse.json(
          { success: true, authenticated: false, meetings: [] },
          { headers: { "Cache-Control": "no-store, max-age=0" } }
        );
      }

      const scopedIds = await getScopedAccountUserIds(authUser);
      const ownerScope = buildMeetingOwnerScopeSql(scopedIds, "m");

      const [meetings]: any = await db.execute(
        `SELECT m.id, m.meeting_id, m.title, m.host_name, m.status, m.is_locked,
                COALESCE(m.scheduled_date, DATE(m.created_at)) AS meeting_date,
                COALESCE(m.scheduled_time, TIME(m.created_at)) AS meeting_time,
                m.created_at,
                (an.id IS NOT NULL AND (an.summary IS NOT NULL OR an.full_transcript IS NOT NULL)) AS has_ai_notes,
                COALESCE(rev.review_count, 0) AS review_count,
                rev.review_avg AS review_avg
         FROM meetings m
         LEFT JOIN meeting_ai_notes an ON an.meeting_id = m.meeting_id
         LEFT JOIN (
           SELECT REPLACE(meeting_id, '-', '') AS norm_mid,
                  COUNT(*) AS review_count,
                  ROUND(AVG(rating), 1) AS review_avg
           FROM meeting_reviews
           GROUP BY REPLACE(meeting_id, '-', '')
         ) rev ON rev.norm_mid = REPLACE(m.meeting_id, '-', '')
         WHERE ${ownerScope.clause}
         ORDER BY m.created_at DESC, m.id DESC
         LIMIT 100`,
        ownerScope.params
      );

      return NextResponse.json(
        { success: true, authenticated: true, scope, meetings },
        { headers: { "Cache-Control": "no-store, max-age=0" } }
      );
    }

    // Daily meetings for calendar view (scoped to account / team)
    if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
      const authUser = await getAuthenticatedUser(req);
      if (!authUser) {
        return NextResponse.json(
          { success: true, authenticated: false, date, meetings: [] },
          { headers: { "Cache-Control": "no-store, max-age=0" } }
        );
      }

      const scopedIds = await getScopedAccountUserIds(authUser);
      const ownerScope = buildMeetingOwnerScopeSql(scopedIds, "m");

      const [meetings]: any = await db.execute(
        `SELECT m.id, m.meeting_id, m.title, m.host_name, m.status, m.is_locked,
                COALESCE(m.scheduled_date, DATE(m.created_at)) AS meeting_date,
                COALESCE(m.scheduled_time, TIME(m.created_at)) AS meeting_time,
                m.created_at,
                (an.id IS NOT NULL AND (an.summary IS NOT NULL OR an.full_transcript IS NOT NULL)) AS has_ai_notes,
                COALESCE(rev.review_count, 0) AS review_count,
                rev.review_avg AS review_avg
         FROM meetings m
         LEFT JOIN meeting_ai_notes an ON an.meeting_id = m.meeting_id
         LEFT JOIN (
           SELECT REPLACE(meeting_id, '-', '') AS norm_mid,
                  COUNT(*) AS review_count,
                  ROUND(AVG(rating), 1) AS review_avg
           FROM meeting_reviews
           GROUP BY REPLACE(meeting_id, '-', '')
         ) rev ON rev.norm_mid = REPLACE(m.meeting_id, '-', '')
         WHERE ${ownerScope.clause}
           AND COALESCE(m.scheduled_date, DATE(m.created_at)) = ?
         ORDER BY COALESCE(m.scheduled_time, TIME(m.created_at)) DESC, m.id DESC`,
        [...ownerScope.params, date]
      );
      return NextResponse.json(
        { success: true, authenticated: true, date, meetings },
        { headers: { "Cache-Control": "no-store, max-age=0" } }
      );
    }

    const rawMid = sp.get("mid") || "";
    const mid = normalizeMeetingId(rawMid);

    if (!mid) {
      const authUser = await getAuthenticatedUser(req);
      if (!authUser) {
        return NextResponse.json({ success: true, authenticated: false, meetings: [] });
      }
      const scopedIds = await getScopedAccountUserIds(authUser);
      const ownerScope = buildMeetingOwnerScopeSql(scopedIds, "");
      const [meetings]: any = await db.execute(
        `SELECT meeting_id, title, host_name, status, is_locked, created_at, scheduled_date, scheduled_time
         FROM meetings
         WHERE ${ownerScope.clause}
         ORDER BY created_at DESC LIMIT 20`,
        ownerScope.params
      );
      return NextResponse.json({ success: true, authenticated: true, meetings });
    }

    // Public single-meeting lookup so invited guests can join by code/link
    const [rows]: any = await db.execute(
      "SELECT * FROM meetings WHERE meeting_id = ? OR REPLACE(meeting_id, '-', '') = REPLACE(?, '-', '')",
      [mid, mid]
    );
    const meeting = rows[0];

    if (!meeting) {
      return NextResponse.json({ error: "Meeting not found", exists: false }, { status: 404 });
    }

    const [cntRows]: any = await db.execute(
      `SELECT COUNT(*) as active_count,
              SUM(CASE WHEN role = 'host' THEN 1 ELSE 0 END) as host_count
       FROM participants
       WHERE (meeting_id = ? OR REPLACE(meeting_id, '-', '') = REPLACE(?, '-', ''))
         AND status = 'joined' AND last_seen >= NOW() - INTERVAL 45 SECOND`,
      [mid, mid]
    );
    const activeCount = Number(cntRows[0]?.active_count || 0);
    const hostPresentCount = Number(cntRows[0]?.host_count || 0);
    const hostJoined = String(meeting.status || "").toLowerCase() === "active" || hostPresentCount > 0;
    const authUser = await getAuthenticatedUser(req).catch(() => null);
    const callerIsHost = await resolveIsUserHostForMeeting(meeting, authUser, req.nextUrl.searchParams.get("role"));

    return NextResponse.json(
      {
        success: true,
        exists: true,
        meeting,
        active_count: activeCount,
        host_joined: hostJoined,
        is_host: callerIsHost,
      },
      { headers: { "Cache-Control": "no-store, max-age=0" } }
    );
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

    // Creating a meeting requires a logged-in PAID Wetroo user
    if (action === "create_later" || action === "create_instant") {
      const authUser = await getAuthenticatedUser(req);
      if (!authUser) {
        return NextResponse.json(
          {
            success: false,
            code: "AUTH_REQUIRED",
            error: "Please sign in with your Wetroo account to create a meeting.",
          },
          { status: 401 }
        );
      }

      if (!authUser.isPaid) {
        return NextResponse.json(
          {
            success: false,
            code: "PAID_REQUIRED",
            error:
              authUser.paidReason ||
              "Only paid Wetroo plan users can create meetings. Please upgrade your plan.",
          },
          { status: 403 }
        );
      }

      const newMid = generateMeetingId();
      const defaultTitle = action === "create_instant" ? "Instant meeting" : "Scheduled meeting";
      const title = String(data.title || defaultTitle).trim();
      const hostName = authUser.fullname || String(data.host_name || "Host").trim();
      const hostUserId = String(authUser.id);
      const nowUtc = new Date();
      const schDate = data.date ? String(data.date).trim() : nowUtc.toISOString().slice(0, 10);
      const schTime = data.time ? String(data.time).trim() : nowUtc.toISOString().slice(11, 19);
      const status = action === "create_instant" ? "active" : "waiting";

      await db.execute(
        `INSERT INTO meetings (meeting_id, title, host_name, host_user_id, account_user_id, status, scheduled_date, scheduled_time)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [newMid, title, hostName, hostUserId, authUser.id, status, schDate, schTime]
      );

      const meetingUrl =
        action === "create_instant"
          ? `${appBaseUrl}/meeting/${newMid}?role=host&title=${encodeURIComponent(title)}&name=${encodeURIComponent(hostName)}&instant=1`
          : `${appBaseUrl}/${newMid}`;

      return NextResponse.json({
        success: true,
        meeting_id: newMid,
        formatted_id: newMid,
        title,
        host_name: hostName,
        url: meetingUrl,
      });
    }

    if (!mid) {
      return NextResponse.json({ error: "Missing meeting ID" }, { status: 400 });
    }

    switch (action) {
      case "create": {
        const authUser = await getAuthenticatedUser(req);
        const title = String(data.title || "Sales meeting").trim();
        const hostName = authUser?.fullname || String(data.host_name || "Host").trim();
        const hostUserId = authUser
          ? String(authUser.id)
          : String(data.host_user_id || `user_host_${Math.random().toString(36).slice(2, 8)}`).trim();
        const accountUserId = authUser ? authUser.id : null;

        await db.execute(
          `INSERT INTO meetings (meeting_id, title, host_name, host_user_id, account_user_id, status)
           VALUES (?, ?, ?, ?, ?, 'active')
           ON DUPLICATE KEY UPDATE
             title = VALUES(title),
             host_name = VALUES(host_name),
             account_user_id = COALESCE(account_user_id, VALUES(account_user_id)),
             status = 'active'`,
          [mid, title, hostName, hostUserId, accountUserId]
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
          "UPDATE meetings SET status = 'ended', ended_at = COALESCE(ended_at, NOW()) WHERE meeting_id = ? OR REPLACE(meeting_id, '-', '') = REPLACE(?, '-', '')",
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
      "UPDATE meetings SET status = 'ended', ended_at = COALESCE(ended_at, NOW()) WHERE meeting_id = ? OR REPLACE(meeting_id, '-', '') = REPLACE(?, '-', '')",
      [mid, mid]
    );
    return NextResponse.json({ success: true, meeting_id: mid, status: "ended" });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
