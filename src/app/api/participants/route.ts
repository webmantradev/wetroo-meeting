import { NextRequest, NextResponse } from "next/server";
import { db, ensureDatabaseSchema } from "@/lib/db";
import { getAuthenticatedUser } from "@/lib/auth";
import { normalizeMeetingId } from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    await ensureDatabaseSchema();
    const rawMid = req.nextUrl.searchParams.get("mid") || "";
    const mid = normalizeMeetingId(rawMid);
    if (!mid) {
      return NextResponse.json({ error: "Missing meeting ID" }, { status: 400 });
    }

    const [participants]: any = await db.execute(
      `SELECT user_id, name, role, is_muted, is_camera_off, hand_raised, status, joined_at, last_seen
       FROM participants
       WHERE (meeting_id = ? OR REPLACE(meeting_id, '-', '') = REPLACE(?, '-', ''))
         AND status = 'joined' AND last_seen >= NOW() - INTERVAL 45 SECOND
       ORDER BY (role = 'host') DESC, hand_raised DESC, joined_at ASC`,
      [mid, mid]
    );

    return NextResponse.json({
      success: true,
      count: participants.length,
      participants,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    await ensureDatabaseSchema();
    const data = await req.json().catch(() => ({}));
    const action = String(data.action || "heartbeat").trim();
    const rawMid = String(data.mid || data.meeting_id || "");
    const mid = normalizeMeetingId(rawMid);
    const userId = String(data.user_id || "").trim();

    if (!mid || !userId) {
      return NextResponse.json({ error: "Missing meeting_id or user_id" }, { status: 400 });
    }

    switch (action) {
      case "heartbeat": {
        const name = String(data.name || "Participant").trim();
        const role = String(data.role || "guest").trim();
        const isMuted = data.is_muted ? 1 : 0;
        const isCamOff = data.is_camera_off ? 1 : 0;
        const handRaised = data.hand_raised ? 1 : 0;

        let email = typeof data.email === "string" ? data.email.trim().toLowerCase() : "";
        if (!email) {
          const authUser = await getAuthenticatedUser(req).catch(() => null);
          if (authUser?.email) {
            email = authUser.email.trim().toLowerCase();
          }
        }

        await db.execute(
          `INSERT INTO participants (meeting_id, user_id, name, email, role, is_muted, is_camera_off, hand_raised, status, joined_at, last_seen)
           VALUES (?, ?, ?, NULLIF(?, ''), ?, ?, ?, ?, 'joined', NOW(), NOW())
           ON DUPLICATE KEY UPDATE
             name = VALUES(name),
             email = COALESCE(NULLIF(VALUES(email), ''), email),
             role = VALUES(role),
             is_muted = VALUES(is_muted),
             is_camera_off = VALUES(is_camera_off),
             hand_raised = VALUES(hand_raised),
             status = 'joined',
             last_seen = NOW()`,
          [mid, userId, name, email, role, isMuted, isCamOff, handRaised]
        );

        // Keep meeting status active whenever the host is present in the room
        if (role === "host") {
          await db.execute(
            "UPDATE meetings SET status = 'active' WHERE (meeting_id = ? OR REPLACE(meeting_id, '-', '') = REPLACE(?, '-', '')) AND status <> 'ended'",
            [mid, mid]
          );
        }

        return NextResponse.json({ success: true, action: "heartbeat" });
      }

      case "toggle_hand": {
        const hand = data.hand_raised ? 1 : 0;
        await db.execute(
          "UPDATE participants SET hand_raised = ?, last_seen = NOW() WHERE (meeting_id = ? OR REPLACE(meeting_id, '-', '') = REPLACE(?, '-', '')) AND user_id = ?",
          [hand, mid, mid, userId]
        );
        return NextResponse.json({ success: true, hand_raised: Boolean(hand) });
      }

      case "mute": {
        const muted = data.is_muted ? 1 : 0;
        await db.execute(
          "UPDATE participants SET is_muted = ?, last_seen = NOW() WHERE (meeting_id = ? OR REPLACE(meeting_id, '-', '') = REPLACE(?, '-', '')) AND user_id = ?",
          [muted, mid, mid, userId]
        );
        return NextResponse.json({ success: true, is_muted: Boolean(muted) });
      }

      case "leave": {
        await db.execute(
          "UPDATE participants SET status = 'left', last_seen = NOW() WHERE (meeting_id = ? OR REPLACE(meeting_id, '-', '') = REPLACE(?, '-', '')) AND user_id = ?",
          [mid, mid, userId]
        );
        return NextResponse.json({ success: true, status: "left" });
      }

      case "kick": {
        const targetUserId = String(data.target_user_id || "").trim();
        if (targetUserId) {
          await db.execute(
            "UPDATE participants SET status = 'left', last_seen = NOW() WHERE (meeting_id = ? OR REPLACE(meeting_id, '-', '') = REPLACE(?, '-', '')) AND user_id = ?",
            [mid, mid, targetUserId]
          );
        }
        return NextResponse.json({ success: true, kicked: targetUserId });
      }

      default:
        return NextResponse.json({ error: `Unknown action: ${action}` }, { status: 400 });
    }
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
