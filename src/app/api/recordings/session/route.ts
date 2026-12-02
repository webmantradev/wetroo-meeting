import { NextRequest, NextResponse } from "next/server";
import { ensureDatabaseSchema } from "@/lib/db";
import { getAuthenticatedUser } from "@/lib/auth";
import {
  createResumableUploadSession,
  getPublicOrigin,
  normalizeRecordingDate,
} from "@/lib/gdrive";
import { normalizeMeetingId } from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    await ensureDatabaseSchema();
    const authUser = await getAuthenticatedUser(req);
    if (!authUser) {
      return NextResponse.json(
        {
          success: false,
          code: "AUTH_REQUIRED",
          error: "Sign in with Wetroo to save recordings to Google Drive.",
        },
        { status: 401 }
      );
    }

    const body = await req.json();
    const mid = normalizeMeetingId(String(body.mid || "")) || "meeting";
    const title = String(body.title || "Wetroo Meeting").trim();
    const mimeType = String(body.mimeType || "video/webm").trim() || "video/webm";
    const fileSize = Math.max(0, Math.round(Number(body.fileSize || 0)));
    const dateFolder = normalizeRecordingDate(String(body.date || ""));
    const rawTime = String(body.time || "");
    const timePart = /^\d{2}-\d{2}(-\d{2})?$/.test(rawTime)
      ? rawTime
      : new Date().toISOString().slice(11, 19).replace(/:/g, "-");

    const ext = mimeType.includes("mp4") ? "mp4" : "webm";
    const safeTitle = title.replace(/[^a-zA-Z0-9_-]+/g, "_").slice(0, 48) || "Wetroo_Meeting";
    const fileName = `${safeTitle}_${mid}_${timePart}.${ext}`;

    const session = await createResumableUploadSession({
      accountUserId: authUser.id,
      fileName,
      mimeType,
      fileSize,
      requestOrigin: getPublicOrigin(req),
      dateFolder,
    });

    return NextResponse.json({
      success: true,
      uploadUrl: session.uploadUrl,
      fileName: session.fileName,
      folderPath: session.folderPath,
      googleEmail: session.googleEmail,
      mid,
    });
  } catch (err: any) {
    console.error("Recording session error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Could not start Google Drive upload." },
      { status: 500 }
    );
  }
}
