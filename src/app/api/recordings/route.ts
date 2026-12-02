import { NextRequest, NextResponse } from "next/server";
import { db, ensureDatabaseSchema } from "@/lib/db";
import { getAuthenticatedUser } from "@/lib/auth";
import { getPublicOrigin, normalizeRecordingDate, uploadRecordingToGoogleDrive } from "@/lib/gdrive";
import { normalizeMeetingId } from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    await ensureDatabaseSchema();
    const rawMid = req.nextUrl.searchParams.get("mid") || "";
    const mid = normalizeMeetingId(rawMid);
    if (!mid) {
      return NextResponse.json({ success: false, error: "Missing meeting ID" }, { status: 400 });
    }

    const [rows]: any = await db.execute(
      `SELECT id, meeting_id, file_name, mime_type, file_size, duration_seconds,
              gdrive_file_id, gdrive_web_view_link, google_email, created_at
       FROM meeting_recordings
       WHERE meeting_id = ?
       ORDER BY id DESC
       LIMIT 20`,
      [mid]
    );

    return NextResponse.json(
      { success: true, recordings: rows || [] },
      { headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    await ensureDatabaseSchema();
    const authUser = await getAuthenticatedUser(req);
    if (!authUser) {
      return NextResponse.json(
        { success: false, code: "AUTH_REQUIRED", error: "Sign in with Wetroo to save recordings to Google Drive." },
        { status: 401 }
      );
    }

    const formData = await req.formData();
    const file = formData.get("file");
    const rawMid = String(formData.get("mid") || "");
    const mid = normalizeMeetingId(rawMid) || "meeting";
    const title = String(formData.get("title") || "Wetroo Meeting").trim();
    const durationSeconds = Math.max(0, Math.round(Number(formData.get("duration_seconds") || 0)));

    if (!file || !(file instanceof Blob)) {
      return NextResponse.json({ success: false, error: "No recording file provided." }, { status: 400 });
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    if (buffer.length === 0) {
      return NextResponse.json({ success: false, error: "Recording file is empty." }, { status: 400 });
    }

    const mimeType = file.type || "video/webm";
    const ext = mimeType.includes("mp4") ? "mp4" : "webm";
    const safeTitle = title.replace(/[^a-zA-Z0-9_-]+/g, "_").slice(0, 48) || "Wetroo_Meeting";
    const dateFolder = normalizeRecordingDate(String(formData.get("date") || ""));
    const rawTime = String(formData.get("time") || "");
    const timePart = /^\d{2}-\d{2}(-\d{2})?$/.test(rawTime)
      ? rawTime
      : new Date().toISOString().slice(11, 19).replace(/:/g, "-");
    const fileName = `${safeTitle}_${mid}_${timePart}.${ext}`;

    const uploaded = await uploadRecordingToGoogleDrive({
      accountUserId: authUser.id,
      fileName,
      mimeType,
      buffer,
      requestOrigin: getPublicOrigin(req),
      dateFolder,
    });

    const [insertRes]: any = await db.execute(
      `INSERT INTO meeting_recordings
         (meeting_id, account_user_id, file_name, mime_type, file_size, duration_seconds, gdrive_file_id, gdrive_web_view_link, google_email)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        mid,
        authUser.id,
        uploaded.name,
        mimeType,
        buffer.length,
        durationSeconds,
        uploaded.id,
        uploaded.webViewLink,
        uploaded.googleEmail,
      ]
    );

    return NextResponse.json({
      success: true,
      recording: {
        id: insertRes?.insertId || Date.now(),
        meeting_id: mid,
        file_name: uploaded.name,
        file_size: buffer.length,
        duration_seconds: durationSeconds,
        gdrive_file_id: uploaded.id,
        gdrive_web_view_link: uploaded.webViewLink,
        google_email: uploaded.googleEmail,
      },
    });
  } catch (err: any) {
    console.error("Recording upload error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to save recording to Google Drive." },
      { status: 500 }
    );
  }
}
