import { NextRequest, NextResponse } from "next/server";
import { db, ensureDatabaseSchema } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    await ensureDatabaseSchema();
    const sp = req.nextUrl.searchParams;
    const mid = (sp.get("mid") || "general").replace(/[^a-zA-Z0-9_-]/g, "");
    const noteType = (sp.get("type") || "meeting").trim();

    const [rows]: any = await db.execute(
      "SELECT * FROM meeting_notes WHERE meeting_id = ? AND note_type = ?",
      [mid, noteType]
    );

    const note = rows[0];
    return NextResponse.json({
      success: true,
      meeting_id: mid,
      note_type: noteType,
      notes: note?.notes || "",
      updated_by: note?.updated_by || null,
      updated_at: note?.updated_at || null,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    await ensureDatabaseSchema();
    const data = await req.json().catch(() => ({}));
    const mid = String(data.mid || data.meeting_id || "general").replace(/[^a-zA-Z0-9_-]/g, "");
    const noteType = String(data.type || data.note_type || "meeting").trim();
    const notes = String(data.notes || "").trim();
    const userId = String(data.user_id || data.username || "user").trim();

    await db.execute(
      `INSERT INTO meeting_notes (meeting_id, notes, note_type, updated_by, updated_at)
       VALUES (?, ?, ?, ?, NOW())
       ON DUPLICATE KEY UPDATE
         notes = VALUES(notes),
         updated_by = VALUES(updated_by),
         updated_at = NOW()`,
      [mid, notes, noteType, userId]
    );

    return NextResponse.json({
      success: true,
      meeting_id: mid,
      note_type: noteType,
      notes,
      updated_at: new Date().toISOString(),
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    await ensureDatabaseSchema();
    const sp = req.nextUrl.searchParams;
    const mid = (sp.get("mid") || "general").replace(/[^a-zA-Z0-9_-]/g, "");
    const noteType = (sp.get("type") || "meeting").trim();

    await db.execute(
      "DELETE FROM meeting_notes WHERE meeting_id = ? AND note_type = ?",
      [mid, noteType]
    );

    return NextResponse.json({
      success: true,
      meeting_id: mid,
      note_type: noteType,
      message: "Notes cleared",
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
