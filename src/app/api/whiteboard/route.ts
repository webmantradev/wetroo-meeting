import { NextRequest, NextResponse } from "next/server";
import { db, ensureDatabaseSchema } from "@/lib/db";
import { normalizeMeetingId } from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    await ensureDatabaseSchema();
    const rawMid = req.nextUrl.searchParams.get("mid") || req.nextUrl.searchParams.get("room") || "";
    const mid = normalizeMeetingId(rawMid);
    if (!mid) {
      return NextResponse.json({ error: "Missing meeting ID" }, { status: 400 });
    }

    const [rows]: any = await db.execute(
      "SELECT * FROM whiteboard_sessions WHERE meeting_id = ? OR REPLACE(meeting_id, '-', '') = REPLACE(?, '-', '')",
      [mid, mid]
    );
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
      meeting_id: row.meeting_id,
      elements,
      theme: row.theme || "white",
      collaborative: Boolean(row.collaborative),
      is_active: Boolean(row.is_active),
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
    const rawMid = String(data.mid || data.meeting_id || "");
    const mid = normalizeMeetingId(rawMid);

    if (!mid) {
      return NextResponse.json({ error: "Missing meeting ID" }, { status: 400 });
    }

    const elementsJson = JSON.stringify(Array.isArray(data.elements) ? data.elements : []);
    const theme = String(data.theme || "white");
    const collaborative = data.collaborative ? 1 : 0;
    const isActive = data.is_active ? 1 : 0;

    await db.execute(
      `INSERT INTO whiteboard_sessions (meeting_id, elements_json, theme, collaborative, is_active, updated_at)
       VALUES (?, ?, ?, ?, ?, NOW())
       ON DUPLICATE KEY UPDATE
         elements_json = VALUES(elements_json),
         theme = VALUES(theme),
         collaborative = VALUES(collaborative),
         is_active = VALUES(is_active),
         updated_at = NOW()`,
      [mid, elementsJson, theme, collaborative, isActive]
    );

    return NextResponse.json({
      success: true,
      meeting_id: mid,
      element_count: (data.elements || []).length,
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
    const rawMid = sp.get("mid") || sp.get("room") || "";
    const mid = normalizeMeetingId(rawMid);

    if (!mid) {
      return NextResponse.json({ error: "Missing meeting ID" }, { status: 400 });
    }

    await db.execute(
      "UPDATE whiteboard_sessions SET elements_json = '[]', updated_at = NOW() WHERE meeting_id = ? OR REPLACE(meeting_id, '-', '') = REPLACE(?, '-', '')",
      [mid, mid]
    );

    return NextResponse.json({ success: true, meeting_id: mid, cleared: true });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
