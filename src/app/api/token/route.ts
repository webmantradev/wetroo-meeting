import { NextRequest, NextResponse } from "next/server";
import { AccessToken } from "livekit-server-sdk";
import { db, ensureDatabaseSchema } from "@/lib/db";
import { getAuthenticatedUser, resolveIsUserHostForMeeting } from "@/lib/auth";
import { normalizeMeetingId } from "@/lib/utils";

export const dynamic = "force-dynamic";



export async function GET(req: NextRequest) {
  try {
    await ensureDatabaseSchema();
    const sp = req.nextUrl.searchParams;
    const rawRoom = (sp.get("room") || sp.get("mid") || "").trim();
    const username = (sp.get("username") || sp.get("name") || "Participant").trim();
    const isHostParam = sp.get("isHost") || sp.get("role") || "false";
    const requestId = (sp.get("requestId") || "").trim();
    const title = (sp.get("title") || "Sales meeting").trim();

    if (!rawRoom) {
      return NextResponse.json({ error: "Missing room / mid parameter" }, { status: 400 });
    }

    const cleanMid = normalizeMeetingId(rawRoom) || rawRoom.replace(/[^a-zA-Z0-9_-]/g, "");
    const roomName = `room_${cleanMid}`;
    const userId =
      (sp.get("userId") || "").trim() || `user_${Math.random().toString(36).slice(2, 10)}`;

    const authUser = await getAuthenticatedUser(req).catch(() => null);

    // 1. Fetch or create meeting record
    const [rows]: any = await db.execute(
      "SELECT * FROM meetings WHERE meeting_id = ? OR REPLACE(meeting_id, '-', '') = REPLACE(?, '-', '')",
      [cleanMid, cleanMid]
    );
    let meeting = rows[0];
    let isHost = false;

    if (!meeting) {
      isHost = await resolveIsUserHostForMeeting(null, authUser, isHostParam);
      if (!isHost) {
        return NextResponse.json(
          { error: "Waiting for the host to start this meeting", requiresApproval: true },
          { status: 403 }
        );
      }
      const nowUtc = new Date();
      const curDate = nowUtc.toISOString().slice(0, 10);
      const curTime = nowUtc.toISOString().slice(11, 19);
      const hostUidVal = authUser ? String(authUser.id) : userId;
      const accUserId = authUser ? authUser.id : null;
      await db.execute(
        `INSERT INTO meetings (meeting_id, title, host_name, host_user_id, account_user_id, status, scheduled_date, scheduled_time)
         VALUES (?, ?, ?, ?, ?, 'active', ?, ?)`,
        [cleanMid, title, username, hostUidVal, accUserId, curDate, curTime]
      );
      const [newRows]: any = await db.execute("SELECT * FROM meetings WHERE meeting_id = ?", [cleanMid]);
      meeting = newRows[0];
    } else {
      isHost = await resolveIsUserHostForMeeting(meeting, authUser, isHostParam);
      const canonicalMid = String(meeting.meeting_id || cleanMid);

      if (isHost) {
        // Host can join at any time — activate meeting if currently waiting/ended
        if (String(meeting.status || "").toLowerCase() !== "active") {
          await db.execute("UPDATE meetings SET status = 'active' WHERE meeting_id = ?", [canonicalMid]);
          meeting.status = "active";
        }
      } else {
        // Guest must be explicitly approved by the host in meeting_join_requests
        if (meeting.is_locked) {
          const [pRows]: any = await db.execute(
            "SELECT status FROM participants WHERE meeting_id = ? AND user_id = ?",
            [canonicalMid, userId]
          );
          if (!pRows[0] || pRows[0].status === "left") {
            return NextResponse.json(
              { error: "This meeting is locked by the host", locked: true },
              { status: 403 }
            );
          }
        }

        let isApproved = false;
        if (requestId) {
          const [reqRows]: any = await db.execute(
            `SELECT status FROM meeting_join_requests WHERE meeting_id = ? AND request_id = ? LIMIT 1`,
            [canonicalMid, requestId]
          );
          if (Array.isArray(reqRows) && reqRows[0]?.status === "approved") {
            isApproved = true;
          }
        }

        if (!isApproved) {
          return NextResponse.json(
            {
              error: "Waiting for host to join and approve your request",
              requiresApproval: true,
            },
            { status: 403 }
          );
        }
      }
    }

    // 2. Upsert participant
    const role = isHost ? "host" : "guest";
    await db.execute(
      `INSERT INTO participants (meeting_id, user_id, name, role, status, joined_at, last_seen)
       VALUES (?, ?, ?, ?, 'joined', NOW(), NOW())
       ON DUPLICATE KEY UPDATE name = VALUES(name), role = VALUES(role), status = 'joined', last_seen = NOW()`,
      [cleanMid, userId, username, role]
    );

    // 3. Ensure whiteboard session exists
    await db.execute(
      `INSERT IGNORE INTO whiteboard_sessions (meeting_id, elements_json, theme, collaborative, is_active)
       VALUES (?, '[]', 'white', 0, 0)`,
      [cleanMid]
    );

    // 4. Mint signed LiveKit JWT Token
    const apiKey = process.env.LIVEKIT_API_KEY || "APIbg6DLXqdkfD3";
    const apiSecret = process.env.LIVEKIT_API_SECRET || "oK8JYnEyHjSR3GPDQcR7N3yp11tyQmFp9BQD6adje0V";
    const wsUrl = process.env.NEXT_PUBLIC_LIVEKIT_URL || "wss://test-uarv3c17.livekit.cloud";

    const at = new AccessToken(apiKey, apiSecret, {
      identity: userId,
      name: username,
      ttl: "6h",
      metadata: JSON.stringify({ isHost, username, joinedAt: new Date().toISOString() }),
    });

    at.addGrant({
      room: roomName,
      roomJoin: true,
      canPublish: true,
      canPublishData: true, // REQUIRED for Whiteboard, Chat, and Moderation DataChannels
      canSubscribe: true,
      roomAdmin: isHost,
      roomRecord: isHost,
    });

    const token = await at.toJwt();

    return NextResponse.json({
      success: true,
      token,
      url: wsUrl,
      room: roomName,
      mid: cleanMid,
      userId,
      username,
      isHost,
      meeting: {
        id: meeting.id,
        title: meeting.title,
        host_name: meeting.host_name,
        is_locked: Boolean(meeting.is_locked),
        status: meeting.status,
      },
    });
  } catch (err: any) {
    console.error("LiveKit token generation error:", err);
    return NextResponse.json({ error: err.message || "Failed to generate token" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    await ensureDatabaseSchema();
    const data = await req.json().catch(() => ({}));
    const rawRoom = String(data.room || data.mid || "").trim();
    const username = String(data.username || data.name || "Participant").trim();
    const isHost = Boolean(data.isHost || data.is_host || data.role === "host");
    const title = String(data.title || "Sales meeting").trim();

    if (!rawRoom) {
      return NextResponse.json({ error: "Missing room / mid parameter" }, { status: 400 });
    }

    const cleanMid = normalizeMeetingId(rawRoom) || rawRoom.replace(/[^a-zA-Z0-9_-]/g, "");
    const roomName = `room_${cleanMid}`;
    const userId =
      String(data.userId || data.user_id || "").trim() || `user_${Math.random().toString(36).slice(2, 10)}`;

    const [rows]: any = await db.execute(
      "SELECT * FROM meetings WHERE meeting_id = ? OR REPLACE(meeting_id, '-', '') = REPLACE(?, '-', '')",
      [cleanMid, cleanMid]
    );
    let meeting = rows[0];

    if (!meeting) {
      const nowUtc = new Date();
      const curDate = nowUtc.toISOString().slice(0, 10);
      const curTime = nowUtc.toISOString().slice(11, 19);
      await db.execute(
        `INSERT INTO meetings (meeting_id, title, host_name, host_user_id, status, scheduled_date, scheduled_time)
         VALUES (?, ?, ?, ?, 'active', ?, ?)`,
        [cleanMid, title, username, userId, curDate, curTime]
      );
      const [newRows]: any = await db.execute("SELECT * FROM meetings WHERE meeting_id = ?", [cleanMid]);
      meeting = newRows[0];
    } else if (meeting.is_locked && !isHost) {
      const [pRows]: any = await db.execute(
        "SELECT status FROM participants WHERE meeting_id = ? AND user_id = ?",
        [cleanMid, userId]
      );
      if (!pRows[0] || pRows[0].status === "left") {
        return NextResponse.json(
          { error: "This meeting is locked by the host", locked: true },
          { status: 403 }
        );
      }
    }

    const role = isHost ? "host" : "guest";
    await db.execute(
      `INSERT INTO participants (meeting_id, user_id, name, role, status, joined_at, last_seen)
       VALUES (?, ?, ?, ?, 'joined', NOW(), NOW())
       ON DUPLICATE KEY UPDATE name = VALUES(name), role = VALUES(role), status = 'joined', last_seen = NOW()`,
      [cleanMid, userId, username, role]
    );

    await db.execute(
      `INSERT IGNORE INTO whiteboard_sessions (meeting_id, elements_json, theme, collaborative, is_active)
       VALUES (?, '[]', 'white', 0, 0)`,
      [cleanMid]
    );

    const apiKey = process.env.LIVEKIT_API_KEY || "APIbg6DLXqdkfD3";
    const apiSecret = process.env.LIVEKIT_API_SECRET || "oK8JYnEyHjSR3GPDQcR7N3yp11tyQmFp9BQD6adje0V";
    const wsUrl = process.env.NEXT_PUBLIC_LIVEKIT_URL || "wss://test-uarv3c17.livekit.cloud";

    const at = new AccessToken(apiKey, apiSecret, {
      identity: userId,
      name: username,
      ttl: "6h",
      metadata: JSON.stringify({ isHost, username, joinedAt: new Date().toISOString() }),
    });

    at.addGrant({
      room: roomName,
      roomJoin: true,
      canPublish: true,
      canPublishData: true,
      canSubscribe: true,
      roomAdmin: isHost,
      roomRecord: isHost,
    });

    const token = await at.toJwt();

    return NextResponse.json({
      success: true,
      token,
      url: wsUrl,
      room: roomName,
      mid: cleanMid,
      userId,
      username,
      isHost,
      meeting: {
        id: meeting.id,
        title: meeting.title,
        host_name: meeting.host_name,
        is_locked: Boolean(meeting.is_locked),
        status: meeting.status,
      },
    });
  } catch (err: any) {
    console.error("LiveKit token generation error:", err);
    return NextResponse.json({ error: err.message || "Failed to generate token" }, { status: 500 });
  }
}
