import { NextRequest, NextResponse } from "next/server";
import { writeFile, mkdir } from "fs/promises";
import path from "path";
import { db, ensureDatabaseSchema } from "@/lib/db";
import { normalizeMeetingId } from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    await ensureDatabaseSchema();
    const sp = req.nextUrl.searchParams;
    const mid = normalizeMeetingId(sp.get("mid") || "");
    const userId = (sp.get("user_id") || "").trim();

    if (!mid) {
      return NextResponse.json({ error: "Missing meeting ID" }, { status: 400 });
    }

    // Public messages (to_user_id IS NULL) + private messages where user is sender or recipient
    const [messages]: any = await db.execute(
      `SELECT message_id, from_user_id, from_name, to_user_id, message, file_url, file_name, file_size, is_system, created_at
       FROM chat_messages
       WHERE (meeting_id = ? OR REPLACE(meeting_id, '-', '') = REPLACE(?, '-', ''))
         AND (to_user_id IS NULL OR to_user_id = '' OR to_user_id = ? OR from_user_id = ?)
       ORDER BY created_at ASC
       LIMIT 200`,
      [mid, mid, userId, userId]
    );

    return NextResponse.json({
      success: true,
      count: messages.length,
      messages,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    await ensureDatabaseSchema();
    const contentType = req.headers.get("content-type") || "";

    // Handle file uploads (multipart/form-data)
    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      const file = formData.get("file") as File | null;
      const mid = normalizeMeetingId(formData.get("mid") as string || "");

      if (!file || !mid) {
        return NextResponse.json({ error: "Missing file or meeting ID" }, { status: 400 });
      }

      const uploadDir = path.join(process.cwd(), "public", "uploads");
      await mkdir(uploadDir, { recursive: true });

      const ext = path.extname(file.name) || ".bin";
      const safeName = `f_${Date.now()}_${Math.random().toString(36).slice(2, 8)}${ext}`;
      const targetPath = path.join(uploadDir, safeName);

      const buffer = Buffer.from(await file.arrayBuffer());
      await writeFile(targetPath, buffer);

      return NextResponse.json({
        success: true,
        file_url: `/uploads/${safeName}`,
        file_name: file.name,
        file_size: `${Math.round(file.size / 1024)} KB`,
      });
    }

    const data = await req.json().catch(() => ({}));
    const mid = normalizeMeetingId(data.mid || data.meeting_id || "");
    const msgId = String(data.message_id || `m_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`).trim();
    const fromUserId = String(data.from_user_id || "user_anonymous").trim();
    const fromName = String(data.from_name || "Anonymous").trim();
    const toUserId = data.to_user_id ? String(data.to_user_id).trim() : null;
    const message = data.message ? String(data.message).trim() : null;
    const fileUrl = data.file_url ? String(data.file_url).trim() : null;
    const fileName = data.file_name ? String(data.file_name).trim() : null;
    const fileSize = data.file_size ? String(data.file_size).trim() : null;
    const isSystem = data.is_system ? 1 : 0;

    if (!mid) {
      return NextResponse.json({ error: "Missing meeting ID" }, { status: 400 });
    }

    await db.execute(
      `INSERT INTO chat_messages (meeting_id, message_id, from_user_id, from_name, to_user_id, message, file_url, file_name, file_size, is_system, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
      [mid, msgId, fromUserId, fromName, toUserId, message, fileUrl, fileName, fileSize, isSystem]
    );

    return NextResponse.json({
      success: true,
      message_id: msgId,
      created_at: new Date().toISOString(),
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    await ensureDatabaseSchema();
    const sp = req.nextUrl.searchParams;
    const mid = normalizeMeetingId(sp.get("mid") || "");
    const msgId = (sp.get("message_id") || "").trim();

    if (!mid) {
      return NextResponse.json({ error: "Missing meeting ID" }, { status: 400 });
    }

    if (msgId) {
      await db.execute(
        "DELETE FROM chat_messages WHERE (meeting_id = ? OR REPLACE(meeting_id, '-', '') = REPLACE(?, '-', '')) AND message_id = ?",
        [mid, mid, msgId]
      );
      return NextResponse.json({ success: true, meeting_id: mid, message_id: msgId, deleted: true });
    } else {
      await db.execute(
        "DELETE FROM chat_messages WHERE (meeting_id = ? OR REPLACE(meeting_id, '-', '') = REPLACE(?, '-', ''))",
        [mid, mid]
      );
      return NextResponse.json({ success: true, meeting_id: mid, cleared: true });
    }
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
