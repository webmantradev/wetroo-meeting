import { NextRequest, NextResponse } from "next/server";
import { db, ensureDatabaseSchema } from "@/lib/db";

export const dynamic = "force-dynamic";



export async function GET(req: NextRequest) {
  try {
    await ensureDatabaseSchema();
    const mid = (req.nextUrl.searchParams.get("mid") || req.nextUrl.searchParams.get("room") || "").replace(/\D/g, "");
    if (!mid) {
      return NextResponse.json({ error: "Missing meeting ID" }, { status: 400 });
    }

    const [rows]: any = await db.execute("SELECT * FROM whiteboard_sessions WHERE meeting_id = ?", [mid]);
    const row = rows[0];

    if (!row) {
      await db.execute(
        `INSERT IGNORE INTO whiteboard_sessions (meeting_id, elements_json, theme, collaborative, is_active)
         VALUES (?, '[]', 'white', 0, 0)`,
        [mid]
      );
      return NextResponse.json({
        success: true,
        meeting_id: mid,
        elements: [],
        theme: "white",
        collaborative: false,
        is_active: false,
        updated_at: new Date().toISOString(),
      });
    }

    let elements = [];
    try {
      elements = JSON.parse(row.elements_json || "[]");
    } catch {
      elements = [];
    }

    return NextResponse.json({
      success: true,
      meeting_id: mid,
      elements,
      theme: row.theme || "white",
      collaborative: Boolean(row.collaborative),
      is_active: Boolean(row.is_active),
      updated_by: row.updated_by,
      updated_at: row.updated_at,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    await ensureDatabaseSchema();
    const data = await req.json().catch(() => ({}));
    const mid = String(data.mid || data.meeting_id || "").replace(/\D/g, "");
    if (!mid) {
      return NextResponse.json({ error: "Missing meeting ID" }, { status: 400 });
    }

    const elementsJson = typeof data.elements === "string" ? data.elements : JSON.stringify(data.elements || []);
    const theme = String(data.theme || "white").trim();
    const collab = data.collaborative ? 1 : 0;
    const isActive = data.is_active ? 1 : 0;
    const updatedBy = String(data.user_id || data.username || "system").trim();

    await db.execute(
      `INSERT INTO whiteboard_sessions (meeting_id, elements_json, theme, collaborative, is_active, updated_by, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, NOW())
       ON DUPLICATE KEY UPDATE
         elements_json = VALUES(elements_json),
         theme = VALUES(theme),
         collaborative = VALUES(collaborative),
         is_active = VALUES(is_active),
         updated_by = VALUES(updated_by),
         updated_at = NOW()`,
      [mid, elementsJson, theme, collab, isActive, updatedBy]
    );

    return NextResponse.json({
      success: true,
      meeting_id: mid,
      theme,
      collaborative: Boolean(collab),
      is_active: Boolean(isActive),
      saved_at: new Date().toISOString(),
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    await ensureDatabaseSchema();
    const sp = req.nextUrl.searchParams;
    const mid = (sp.get("mid") || sp.get("room") || "").replace(/\D/g, "");

    if (!mid) {
      return NextResponse.json({ error: "Missing meeting ID" }, { status: 400 });
    }

    await db.execute(
      `UPDATE whiteboard_sessions SET elements_json = '[]', updated_at = NOW() WHERE meeting_id = ?`,
      [mid]
    );

    return NextResponse.json({
      success: true,
      meeting_id: mid,
      cleared: true,
      message: "Whiteboard canvas cleared",
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
