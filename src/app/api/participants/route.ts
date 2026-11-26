import { NextRequest, NextResponse } from "next/server";
import { db, ensureDatabaseSchema } from "@/lib/db";

export const dynamic = "force-dynamic";



export async function GET(req: NextRequest) {
  try {
    await ensureDatabaseSchema();
    const mid = (req.nextUrl.searchParams.get("mid") || "").replace(/\D/g, "");
    if (!mid) {
      return NextResponse.json({ error: "Missing meeting ID" }, { status: 400 });
    }

    const [participants]: any = await db.execute(
      `SELECT user_id, name, role, is_muted, is_camera_off, hand_raised, status, joined_at, last_seen
       FROM participants
       WHERE meeting_id = ? AND status = 'joined' AND last_seen >= NOW() - INTERVAL 45 SECOND
       ORDER BY (role = 'host') DESC, hand_raised DESC, joined_at ASC`,
      [mid]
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
    const mid = String(data.mid || data.meeting_id || "").replace(/\D/g, "");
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

        await db.execute(
          `INSERT INTO participants (meeting_id, user_id, name, role, is_muted, is_camera_off, hand_raised, status, joined_at, last_seen)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'joined', NOW(), NOW())
           ON DUPLICATE KEY UPDATE
             name = VALUES(name),
             is_muted = VALUES(is_muted),
             is_camera_off = VALUES(is_camera_off),
             hand_raised = VALUES(hand_raised),
             status = 'joined',
             last_seen = NOW()`,
          [mid, userId, name, role, isMuted, isCamOff, handRaised]
        );

        const [mRows]: any = await db.execute(
          "SELECT is_locked, whiteboard_active, whiteboard_collab FROM meetings WHERE meeting_id = ?",
          [mid]
        );
        const mInfo = mRows[0] || { is_locked: 0, whiteboard_active: 0, whiteboard_collab: 0 };

        return NextResponse.json({
          success: true,
          is_locked: Boolean(mInfo.is_locked),
          whiteboard_active: Boolean(mInfo.whiteboard_active),
          whiteboard_collab: Boolean(mInfo.whiteboard_collab),
        });
      }

      case "raise_hand": {
        const hand = data.hand ? 1 : 0;
        await db.execute(
          "UPDATE participants SET hand_raised = ?, last_seen = NOW() WHERE meeting_id = ? AND user_id = ?",
          [hand, mid, userId]
        );
        return NextResponse.json({ success: true, hand_raised: Boolean(hand) });
      }

      case "mute": {
        const muted = data.muted ? 1 : 0;
        const targetUserId = String(data.target_user_id || userId).trim();
        await db.execute(
          "UPDATE participants SET is_muted = ?, last_seen = NOW() WHERE meeting_id = ? AND user_id = ?",
          [muted, mid, targetUserId]
        );
        return NextResponse.json({ success: true, target: targetUserId, is_muted: Boolean(muted) });
      }

      case "lower_all": {
        await db.execute("UPDATE participants SET hand_raised = 0 WHERE meeting_id = ?", [mid]);
        return NextResponse.json({ success: true, message: "All hands lowered" });
      }

      case "leave": {
        await db.execute(
          "UPDATE participants SET status = 'left', last_seen = NOW() WHERE meeting_id = ? AND user_id = ?",
          [mid, userId]
        );
        return NextResponse.json({ success: true, status: "left" });
      }

      default:
        return NextResponse.json({ error: `Unknown action: ${action}` }, { status: 400 });
    }
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
