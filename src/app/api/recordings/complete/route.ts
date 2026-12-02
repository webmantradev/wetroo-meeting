import { NextRequest, NextResponse } from "next/server";
import { db, ensureDatabaseSchema } from "@/lib/db";
import { getAuthenticatedUser } from "@/lib/auth";
import { normalizeMeetingId } from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    await ensureDatabaseSchema();
    const authUser = await getAuthenticatedUser(req);
    if (!authUser) {
      return NextResponse.json({ success: false, error: "Not authenticated" }, { status: 401 });
    }

    const body = await req.json();
    const mid = normalizeMeetingId(String(body.mid || "")) || "meeting";
    const fileName = String(body.fileName || "recording.webm").slice(0, 255);
    const mimeType = String(body.mimeType || "video/webm").slice(0, 100);
    const fileSize = Math.max(0, Math.round(Number(body.fileSize || 0)));
    const durationSeconds = Math.max(0, Math.round(Number(body.durationSeconds || 0)));
    const gdriveFileId = String(body.gdriveFileId || "");
    const gdriveWebViewLink =
      String(body.gdriveWebViewLink || "") ||
      (gdriveFileId ? `https://drive.google.com/file/d/${gdriveFileId}/view` : "");
    const googleEmail = body.googleEmail ? String(body.googleEmail) : null;

    if (!gdriveFileId) {
      return NextResponse.json({ success: false, error: "Missing Google Drive file ID." }, { status: 400 });
    }

    const [insertRes]: any = await db.execute(
      `INSERT INTO meeting_recordings
         (meeting_id, account_user_id, file_name, mime_type, file_size, duration_seconds, gdrive_file_id, gdrive_web_view_link, google_email)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        mid,
        authUser.id,
        fileName,
        mimeType,
        fileSize,
        durationSeconds,
        gdriveFileId,
        gdriveWebViewLink,
        googleEmail,
      ]
    );

    return NextResponse.json({
      success: true,
      recording: {
        id: insertRes?.insertId || Date.now(),
        meeting_id: mid,
        file_name: fileName,
        file_size: fileSize,
        duration_seconds: durationSeconds,
        gdrive_file_id: gdriveFileId,
        gdrive_web_view_link: gdriveWebViewLink,
        google_email: googleEmail,
      },
    });
  } catch (err: any) {
    console.error("Recording complete error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to save recording metadata." },
      { status: 500 }
    );
  }
}
