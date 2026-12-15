import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { db, ensureDatabaseSchema } from "@/lib/db";
import { getAuthenticatedUser, resolveIsUserHostForMeeting } from "@/lib/auth";
import { normalizeMeetingId } from "@/lib/utils";

export const dynamic = "force-dynamic";

async function findMeetingByMid(mid: string) {
  const [rows]: any = await db.execute(
    "SELECT * FROM meetings WHERE meeting_id = ? OR REPLACE(meeting_id, '-', '') = REPLACE(?, '-', '') LIMIT 1",
    [mid, mid]
  );
  return Array.isArray(rows) ? rows[0] : null;
}

async function isHostCurrentlyInMeeting(meeting: any, mid: string): Promise<boolean> {
  if (!meeting) return false;
  // Require an active host heartbeat in participants (or active status with recent host presence)
  const [hostRows]: any = await db.execute(
    `SELECT id FROM participants
     WHERE (meeting_id = ? OR REPLACE(meeting_id, '-', '') = REPLACE(?, '-', ''))
       AND role = 'host'
       AND status = 'joined'
       AND last_seen >= NOW() - INTERVAL 90 SECOND
     LIMIT 1`,
    [mid, mid]
  );
  if (Array.isArray(hostRows) && hostRows.length > 0) {
    return true;
  }
  return String(meeting.status || "").toLowerCase() === "active";
}

/**
 * GET /api/waiting-room
 * - Guest mode: ?mid=xxx&requestId=yyy -> returns { status, hostJoined, meetingStatus }
 * - Host mode : ?mid=xxx&mode=host     -> returns { pendingRequests: [...] }
 */
export async function GET(req: NextRequest) {
  try {
    await ensureDatabaseSchema();
    const sp = req.nextUrl.searchParams;
    const rawMid = sp.get("mid") || "";
    const mid = normalizeMeetingId(rawMid);
    const mode = (sp.get("mode") || "guest").trim().toLowerCase();
    const requestId = (sp.get("requestId") || "").trim();

    if (!mid) {
      return NextResponse.json({ error: "Missing meeting ID" }, { status: 400 });
    }

    const meeting = await findMeetingByMid(mid);
    if (!meeting) {
      return NextResponse.json({ error: "Meeting not found" }, { status: 404 });
    }

    const canonicalMid = String(meeting.meeting_id || mid);
    const hostJoined = await isHostCurrentlyInMeeting(meeting, canonicalMid);

    if (mode === "host") {
      const authUser = await getAuthenticatedUser(req).catch(() => null);
      const roleParam = sp.get("role") || "host";
      const callerIsHost = await resolveIsUserHostForMeeting(meeting, authUser, roleParam);
      if (!callerIsHost) {
        return NextResponse.json({ error: "Only the host can view join requests" }, { status: 403 });
      }

      const [pending]: any = await db.execute(
        `SELECT request_id, guest_name, guest_email, status, created_at, updated_at
         FROM meeting_join_requests
         WHERE meeting_id = ? AND status = 'waiting'
         ORDER BY created_at ASC`,
        [canonicalMid]
      );

      return NextResponse.json(
        {
          success: true,
          hostJoined,
          pendingRequests: Array.isArray(pending) ? pending : [],
        },
        { headers: { "Cache-Control": "no-store, max-age=0" } }
      );
    }

    // Guest status check
    if (!requestId) {
      return NextResponse.json({ error: "Missing requestId" }, { status: 400 });
    }

    const [reqRows]: any = await db.execute(
      `SELECT request_id, guest_name, status, updated_at
       FROM meeting_join_requests
       WHERE meeting_id = ? AND request_id = ?
       LIMIT 1`,
      [canonicalMid, requestId]
    );

    const row = Array.isArray(reqRows) ? reqRows[0] : null;
    if (!row) {
      return NextResponse.json(
        { success: true, status: "not_found", hostJoined, meetingStatus: meeting.status },
        { headers: { "Cache-Control": "no-store, max-age=0" } }
      );
    }

    return NextResponse.json(
      {
        success: true,
        requestId: row.request_id,
        status: row.status,
        hostJoined,
        meetingStatus: meeting.status,
      },
      { headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  } catch (err: any) {
    console.error("Waiting room GET error:", err);
    return NextResponse.json({ error: err.message || "Failed to check waiting room" }, { status: 500 });
  }
}

/**
 * POST /api/waiting-room
 * - action: "request"   -> Guest requests to join; creates/refreshes waiting row
 * - action: "admit"     -> Host approves one guest request
 * - action: "deny"      -> Host denies one guest request
 * - action: "admit_all" -> Host approves all waiting guests
 */
export async function POST(req: NextRequest) {
  try {
    await ensureDatabaseSchema();
    const data = await req.json().catch(() => ({}));
    const action = String(data.action || "request").trim().toLowerCase();
    const rawMid = String(data.mid || data.meeting_id || "");
    const mid = normalizeMeetingId(rawMid);

    if (!mid) {
      return NextResponse.json({ error: "Missing meeting ID" }, { status: 400 });
    }

    const meeting = await findMeetingByMid(mid);
    if (!meeting) {
      return NextResponse.json({ error: "Meeting not found" }, { status: 404 });
    }

    const canonicalMid = String(meeting.meeting_id || mid);
    const hostJoined = await isHostCurrentlyInMeeting(meeting, canonicalMid);

    if (action === "request") {
      // Safety net: if the caller is actually the authenticated host/owner, admit immediately
      const reqAuthUser = await getAuthenticatedUser(req).catch(() => null);
      if (await resolveIsUserHostForMeeting(meeting, reqAuthUser, data.role)) {
        return NextResponse.json({
          success: true,
          isHost: true,
          requestId: `host_${reqAuthUser?.id || "owner"}`,
          status: "approved",
          hostJoined: true,
        });
      }

      const guestName = String(data.name || "Guest").trim().slice(0, 150) || "Guest";
      const guestEmail = String(data.email || "").trim().toLowerCase().slice(0, 255);
      const existingReqId = String(data.requestId || "").trim().slice(0, 64);
      const requestId = existingReqId || `req_${crypto.randomBytes(12).toString("hex")}`;

      if (meeting.is_locked) {
        return NextResponse.json(
          { success: false, error: "This meeting is locked by the host.", locked: true },
          { status: 403 }
        );
      }

      // If this requestId was already approved, keep it approved!
      const [existingRows]: any = await db.execute(
        `SELECT request_id, status FROM meeting_join_requests WHERE meeting_id = ? AND request_id = ? LIMIT 1`,
        [canonicalMid, requestId]
      );
      const existing = Array.isArray(existingRows) ? existingRows[0] : null;
      if (existing && existing.status === "approved") {
        return NextResponse.json({
          success: true,
          requestId,
          status: "approved",
          hostJoined,
        });
      }

      await db.execute(
        `INSERT INTO meeting_join_requests (meeting_id, request_id, guest_name, guest_email, status, created_at, updated_at)
         VALUES (?, ?, ?, NULLIF(?, ''), 'waiting', NOW(), NOW())
         ON DUPLICATE KEY UPDATE
           guest_name = VALUES(guest_name),
           guest_email = COALESCE(NULLIF(VALUES(guest_email), ''), guest_email),
           status = 'waiting',
           updated_at = NOW()`,
        [canonicalMid, requestId, guestName, guestEmail]
      );

      return NextResponse.json({
        success: true,
        requestId,
        status: "waiting",
        hostJoined,
      });
    }

    // Host moderation actions: admit / deny / admit_all
    const authUser = await getAuthenticatedUser(req).catch(() => null);
    const callerIsHost = await resolveIsUserHostForMeeting(meeting, authUser, data.role || "host");
    if (!callerIsHost) {
      return NextResponse.json({ error: "Only the host can approve or deny participants" }, { status: 403 });
    }

    const approvedBy = authUser ? `${authUser.fullname} (#${authUser.id})` : "Host";

    if (action === "admit") {
      const requestId = String(data.requestId || "").trim();
      if (!requestId) {
        return NextResponse.json({ error: "Missing requestId" }, { status: 400 });
      }
      await db.execute(
        `UPDATE meeting_join_requests
         SET status = 'approved', approved_by = ?, updated_at = NOW()
         WHERE meeting_id = ? AND request_id = ?`,
        [approvedBy, canonicalMid, requestId]
      );
      return NextResponse.json({ success: true, action: "admit", requestId });
    }

    if (action === "deny") {
      const requestId = String(data.requestId || "").trim();
      if (!requestId) {
        return NextResponse.json({ error: "Missing requestId" }, { status: 400 });
      }
      await db.execute(
        `UPDATE meeting_join_requests
         SET status = 'denied', approved_by = ?, updated_at = NOW()
         WHERE meeting_id = ? AND request_id = ?`,
        [approvedBy, canonicalMid, requestId]
      );
      return NextResponse.json({ success: true, action: "deny", requestId });
    }

    if (action === "admit_all") {
      await db.execute(
        `UPDATE meeting_join_requests
         SET status = 'approved', approved_by = ?, updated_at = NOW()
         WHERE meeting_id = ? AND status = 'waiting'`,
        [approvedBy, canonicalMid]
      );
      return NextResponse.json({ success: true, action: "admit_all" });
    }

    return NextResponse.json({ error: `Unknown action: ${action}` }, { status: 400 });
  } catch (err: any) {
    console.error("Waiting room POST error:", err);
    return NextResponse.json({ error: err.message || "Waiting room action failed" }, { status: 500 });
  }
}
