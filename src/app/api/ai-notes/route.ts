import { NextRequest, NextResponse } from "next/server";
import { db, ensureDatabaseSchema } from "@/lib/db";
import { getAuthenticatedUser } from "@/lib/auth";
import { normalizeMeetingId } from "@/lib/utils";

export const dynamic = "force-dynamic";

interface StructuredAiNotes {
  summary: string;
  key_points: string[];
  action_items: string[];
}

function buildFallbackSummary(
  title: string,
  segments: Array<{ speaker_name: string; text: string }>,
  manualNotes: string
): StructuredAiNotes {
  const cleanedLines = segments
    .map((s) => ({
      speaker: String(s.speaker_name || "Speaker").trim(),
      text: String(s.text || "").trim(),
    }))
    .filter((s) => s.text.length > 0);

  if (cleanedLines.length === 0 && !manualNotes.trim()) {
    return {
      summary: `No spoken transcript was captured yet for "${title}". Enable the AI Note Taker and speak during the meeting to generate notes automatically.`,
      key_points: [],
      action_items: [],
    };
  }

  const speakers = Array.from(new Set(cleanedLines.map((s) => s.speaker)));
  const actionCueRegex =
    /\b(will|need to|needs to|should|must|action|follow[\s-]?up|send|share|schedule|prepare|create|update|review|check|call|email|deadline|by tomorrow|by friday|next step|todo|to-do|assign|complete|deliver)\b/i;

  const actionItems: string[] = [];
  const keyPoints: string[] = [];
  const seen = new Set<string>();

  for (const item of cleanedLines) {
    const normalized = item.text.toLowerCase();
    if (seen.has(normalized)) continue;
    seen.add(normalized);

    if (actionCueRegex.test(item.text) && actionItems.length < 8) {
      actionItems.push(`${item.speaker}: ${item.text}`);
    } else if (item.text.split(/\s+/).length >= 4 && keyPoints.length < 8) {
      keyPoints.push(`${item.speaker}: ${item.text}`);
    }
  }

  if (keyPoints.length === 0 && cleanedLines.length > 0) {
    for (const item of cleanedLines.slice(0, 5)) {
      keyPoints.push(`${item.speaker}: ${item.text}`);
    }
  }

  const plainManual = manualNotes
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (plainManual) {
    keyPoints.push(`Manual notes: ${plainManual.slice(0, 220)}`);
  }

  const totalWords = cleanedLines.reduce((acc, l) => acc + l.text.split(/\s+/).length, 0);
  const firstSnippet = cleanedLines[0]?.text || plainManual.slice(0, 140);
  const lastSnippet = cleanedLines.length > 1 ? cleanedLines[cleanedLines.length - 1].text : "";

  const summaryParts = [
    `Meeting "${title}" captured ${cleanedLines.length} transcript segment${cleanedLines.length === 1 ? "" : "s"} (~${totalWords} words)${speakers.length ? ` from ${speakers.join(", ")}` : ""}.`,
  ];
  if (firstSnippet) {
    summaryParts.push(`Discussion opened with: "${firstSnippet.slice(0, 160)}".`);
  }
  if (lastSnippet && lastSnippet !== firstSnippet) {
    summaryParts.push(`Latest point discussed: "${lastSnippet.slice(0, 160)}".`);
  }

  return {
    summary: summaryParts.join(" "),
    key_points: keyPoints,
    action_items: actionItems,
  };
}

async function resolveOpenAiKey(accountOwnerId: number | null): Promise<string | null> {
  if (process.env.OPENAI_API_KEY && process.env.OPENAI_API_KEY.trim()) {
    return process.env.OPENAI_API_KEY.trim();
  }
  if (accountOwnerId && accountOwnerId > 0) {
    try {
      const [rows]: any = await db.execute(
        `SELECT api_key FROM waba_gpt_business
         WHERE userid = ? AND api_key IS NOT NULL AND TRIM(api_key) <> ''
         ORDER BY (status = 'active') DESC, is_default DESC, id ASC
         LIMIT 1`,
        [accountOwnerId]
      );
      const key = String(rows?.[0]?.api_key || "").trim();
      if (key.startsWith("sk-")) return key;
    } catch {
      // waba_gpt_business table may not exist in standalone setups
    }
  }
  return null;
}

async function generateWithOpenAi(
  apiKey: string,
  title: string,
  transcriptText: string,
  manualNotes: string
): Promise<StructuredAiNotes | null> {
  try {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        temperature: 0.3,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content:
              "You are Wetroo AI Note Taker. Summarize the meeting transcript into strict JSON with keys: summary (string, 2-4 concise sentences), key_points (array of concise strings), action_items (array of concise actionable strings with owner if mentioned).",
          },
          {
            role: "user",
            content: `Meeting title: ${title}\n\nTranscript:\n${transcriptText.slice(0, 14000)}${
              manualNotes ? `\n\nManual notes:\n${manualNotes.slice(0, 2000)}` : ""
            }`,
          },
        ],
      }),
    });
    if (!res.ok) return null;
    const json = await res.json();
    const content = json?.choices?.[0]?.message?.content;
    if (!content) return null;
    const parsed = JSON.parse(content);
    return {
      summary: String(parsed.summary || "").trim(),
      key_points: Array.isArray(parsed.key_points)
        ? parsed.key_points.map((x: any) => String(x).trim()).filter(Boolean)
        : [],
      action_items: Array.isArray(parsed.action_items)
        ? parsed.action_items.map((x: any) => String(x).trim()).filter(Boolean)
        : [],
    };
  } catch {
    return null;
  }
}

export async function GET(req: NextRequest) {
  try {
    await ensureDatabaseSchema();
    const rawMid = req.nextUrl.searchParams.get("mid") || "";
    const mid = normalizeMeetingId(rawMid);
    if (!mid) {
      return NextResponse.json({ success: false, error: "Missing meeting ID" }, { status: 400 });
    }

    const [noteRows]: any = await db.execute(
      `SELECT meeting_id, is_enabled, summary, key_points_json, action_items_json, full_transcript, updated_at
       FROM meeting_ai_notes
       WHERE meeting_id = ?
       LIMIT 1`,
      [mid]
    );

    const [transcriptRows]: any = await db.execute(
      `SELECT id, speaker_name, speaker_user_id, text, spoken_at
       FROM meeting_transcripts
       WHERE meeting_id = ?
       ORDER BY id ASC
       LIMIT 500`,
      [mid]
    );

    const row = noteRows?.[0];
    let keyPoints: string[] = [];
    let actionItems: string[] = [];
    try {
      if (row?.key_points_json) keyPoints = JSON.parse(row.key_points_json);
    } catch {}
    try {
      if (row?.action_items_json) actionItems = JSON.parse(row.action_items_json);
    } catch {}

    return NextResponse.json(
      {
        success: true,
        meeting_id: mid,
        is_enabled: Boolean(row?.is_enabled),
        transcript: transcriptRows || [],
        ai_notes: row
          ? {
              summary: row.summary || "",
              key_points: keyPoints,
              action_items: actionItems,
              full_transcript: row.full_transcript || "",
              updated_at: row.updated_at || null,
            }
          : null,
      },
      { headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    await ensureDatabaseSchema();
    const body = await req.json().catch(() => ({}));
    const action = String(body.action || "").trim();
    const mid = normalizeMeetingId(String(body.mid || body.meeting_id || ""));

    if (!mid) {
      return NextResponse.json({ success: false, error: "Missing meeting ID" }, { status: 400 });
    }

    const authUser = await getAuthenticatedUser(req).catch(() => null);

    // 1. Toggle AI Note Taker ON/OFF
    if (action === "toggle") {
      const enabled = body.enabled ? 1 : 0;
      await db.execute(
        `INSERT INTO meeting_ai_notes (meeting_id, account_user_id, is_enabled)
         VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE
           is_enabled = VALUES(is_enabled),
           account_user_id = COALESCE(account_user_id, VALUES(account_user_id))`,
        [mid, authUser?.id || null, enabled]
      );

      return NextResponse.json({
        success: true,
        meeting_id: mid,
        is_enabled: Boolean(enabled),
      });
    }

    // 2. Append a finalized live transcript utterance
    if (action === "append") {
      const text = String(body.text || "").trim().slice(0, 4000);
      const speakerName = String(body.speaker_name || authUser?.fullname || "Speaker").trim().slice(0, 120);
      const speakerUserId = String(body.speaker_user_id || authUser?.id || "").trim().slice(0, 100);

      if (!text) {
        return NextResponse.json({ success: false, error: "Empty transcript text" }, { status: 400 });
      }

      const [insertRes]: any = await db.execute(
        `INSERT INTO meeting_transcripts (meeting_id, speaker_name, speaker_user_id, text)
         VALUES (?, ?, ?, ?)`,
        [mid, speakerName, speakerUserId || null, text]
      );

      const formattedLine = `[${new Date().toISOString().slice(11, 19)}] ${speakerName}: ${text}`;
      await db.execute(
        `INSERT INTO meeting_ai_notes (meeting_id, account_user_id, is_enabled, full_transcript)
         VALUES (?, ?, 1, ?)
         ON DUPLICATE KEY UPDATE
           is_enabled = 1,
           account_user_id = COALESCE(account_user_id, VALUES(account_user_id)),
           full_transcript = CONCAT(COALESCE(CONCAT(full_transcript, '\n'), ''), VALUES(full_transcript))`,
        [mid, authUser?.id || null, formattedLine]
      );

      return NextResponse.json({
        success: true,
        segment: {
          id: insertRes?.insertId || Date.now(),
          speaker_name: speakerName,
          speaker_user_id: speakerUserId || null,
          text,
          spoken_at: new Date().toISOString(),
        },
      });
    }

    // 3. Generate structured AI Notes from saved transcript (+ optional manual notes)
    if (action === "generate") {
      const title = String(body.title || "Wetroo Meeting").trim();
      const manualNotes = String(body.manual_notes || "").trim();

      const [transcriptRows]: any = await db.execute(
        `SELECT speaker_name, text, spoken_at
         FROM meeting_transcripts
         WHERE meeting_id = ?
         ORDER BY id ASC
         LIMIT 500`,
        [mid]
      );

      const segments = Array.isArray(transcriptRows) ? transcriptRows : [];
      const fullTranscript = segments
        .map((s: any) => {
          const ts = s.spoken_at
            ? new Date(s.spoken_at).toISOString().slice(11, 19)
            : "";
          return `${ts ? `[${ts}] ` : ""}${s.speaker_name}: ${s.text}`;
        })
        .join("\n");

      const openAiKey = await resolveOpenAiKey(authUser?.accountOwnerId || null);
      let structured: StructuredAiNotes | null = null;
      let provider: "openai" | "builtin" = "builtin";

      if (openAiKey && fullTranscript.trim()) {
        structured = await generateWithOpenAi(openAiKey, title, fullTranscript, manualNotes);
        if (structured) provider = "openai";
      }

      if (!structured) {
        structured = buildFallbackSummary(title, segments, manualNotes);
      }

      await db.execute(
        `INSERT INTO meeting_ai_notes
           (meeting_id, account_user_id, is_enabled, summary, key_points_json, action_items_json, full_transcript)
         VALUES (?, ?, 1, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           account_user_id = COALESCE(account_user_id, VALUES(account_user_id)),
           summary = VALUES(summary),
           key_points_json = VALUES(key_points_json),
           action_items_json = VALUES(action_items_json),
           full_transcript = VALUES(full_transcript)`,
        [
          mid,
          authUser?.id || null,
          structured.summary,
          JSON.stringify(structured.key_points),
          JSON.stringify(structured.action_items),
          fullTranscript,
        ]
      );

      // Also sync formatted summary into meeting_notes for backwards compatibility
      const formattedSummary = [
        `Summary:\n${structured.summary}`,
        structured.key_points.length
          ? `\nKey Points:\n- ${structured.key_points.join("\n- ")}`
          : "",
        structured.action_items.length
          ? `\nAction Items:\n- ${structured.action_items.join("\n- ")}`
          : "",
      ]
        .filter(Boolean)
        .join("\n");

      await db.execute(
        `INSERT INTO meeting_notes (meeting_id, notes, note_type, updated_by, updated_at)
         VALUES (?, ?, 'ai_summary', ?, NOW())
         ON DUPLICATE KEY UPDATE notes = VALUES(notes), updated_by = VALUES(updated_by), updated_at = NOW()`,
        [mid, formattedSummary, authUser?.fullname || "Wetroo AI"]
      );

      return NextResponse.json({
        success: true,
        provider,
        ai_notes: {
          ...structured,
          full_transcript: fullTranscript,
          updated_at: new Date().toISOString(),
        },
      });
    }

    return NextResponse.json({ success: false, error: `Unknown action: ${action}` }, { status: 400 });
  } catch (err: any) {
    console.error("AI Notes API error:", err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
