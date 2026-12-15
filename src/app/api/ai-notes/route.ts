import { NextRequest, NextResponse } from "next/server";
import { db, ensureDatabaseSchema } from "@/lib/db";
import { getAuthenticatedUser } from "@/lib/auth";
import { normalizeMeetingId } from "@/lib/utils";
import {
  actionItemsToStrings,
  detectTranscriptTag,
  estimateFallbackSentiment,
  normalizeActionItems,
  normalizeSentiment,
  safeJsonParse,
  type SentimentBreakdown,
  type StructuredActionItem,
} from "@/lib/meetingLogUtils";

export const dynamic = "force-dynamic";

interface StructuredAiNotes {
  summary: string;
  key_points: string[];
  decisions: string[];
  action_items: StructuredActionItem[];
  topics: string[];
  sentiment: SentimentBreakdown | null;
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
      decisions: [],
      action_items: [],
      topics: [],
      sentiment: null,
    };
  }

  const speakers = Array.from(new Set(cleanedLines.map((s) => s.speaker)));
  const actionItems: StructuredActionItem[] = [];
  const decisions: string[] = [];
  const keyPoints: string[] = [];
  const seen = new Set<string>();

  for (const item of cleanedLines) {
    const normalized = item.text.toLowerCase();
    if (seen.has(normalized)) continue;
    seen.add(normalized);

    const tag = detectTranscriptTag(item.text);
    if (tag === "decision" && decisions.length < 6) {
      decisions.push(item.text);
    } else if (tag === "action" && actionItems.length < 8) {
      actionItems.push({ owner: item.speaker, text: item.text, done: false });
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
    decisions,
    action_items: actionItems,
    topics: [],
    sentiment: estimateFallbackSentiment(cleanedLines.map((l) => l.text)),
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
              "You are Wetroo AI Note Taker. Summarize the meeting transcript into strict JSON with keys: summary (string, 2-4 concise sentences), key_points (array of concise strings), decisions (array of concise decision strings made in the meeting), action_items (array of objects: { text: string, owner?: string, due?: string }), topics (array of 3-6 short topic labels), sentiment ({ pos: number, neu: number, neg: number } summing to 100).",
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
      decisions: Array.isArray(parsed.decisions)
        ? parsed.decisions.map((x: any) => String(x).trim()).filter(Boolean)
        : [],
      action_items: normalizeActionItems(parsed.action_items),
      topics: Array.isArray(parsed.topics)
        ? parsed.topics.map((x: any) => String(x).trim()).filter(Boolean).slice(0, 8)
        : [],
      sentiment: normalizeSentiment(parsed.sentiment),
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
      `SELECT meeting_id, is_enabled, summary, key_points_json, decisions_json,
              action_items_json, topics_json, sentiment_json, full_transcript, updated_at
       FROM meeting_ai_notes
       WHERE meeting_id = ?
       LIMIT 1`,
      [mid]
    );

    const [transcriptRows]: any = await db.execute(
      `SELECT id, speaker_name, speaker_user_id, text, tag, spoken_at
       FROM meeting_transcripts
       WHERE meeting_id = ?
       ORDER BY id ASC
       LIMIT 500`,
      [mid]
    );

    const row = noteRows?.[0];
    const keyPoints = safeJsonParse<string[]>(row?.key_points_json, []);
    const decisions = safeJsonParse<string[]>(row?.decisions_json, []);
    const actionItemsStructured = normalizeActionItems(row?.action_items_json);
    const topics = safeJsonParse<string[]>(row?.topics_json, []);
    const sentiment = normalizeSentiment(row?.sentiment_json);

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
              decisions,
              action_items: actionItemsToStrings(actionItemsStructured),
              action_items_structured: actionItemsStructured,
              topics,
              sentiment,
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

      const autoTag = detectTranscriptTag(text);
      const [insertRes]: any = await db.execute(
        `INSERT INTO meeting_transcripts (meeting_id, speaker_name, speaker_user_id, text, tag)
         VALUES (?, ?, ?, ?, ?)`,
        [mid, speakerName, speakerUserId || null, text, autoTag]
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
           (meeting_id, account_user_id, is_enabled, summary, key_points_json, decisions_json, action_items_json, topics_json, sentiment_json, full_transcript)
         VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           account_user_id = COALESCE(account_user_id, VALUES(account_user_id)),
           summary = VALUES(summary),
           key_points_json = VALUES(key_points_json),
           decisions_json = VALUES(decisions_json),
           action_items_json = VALUES(action_items_json),
           topics_json = VALUES(topics_json),
           sentiment_json = VALUES(sentiment_json),
           full_transcript = VALUES(full_transcript)`,
        [
          mid,
          authUser?.id || null,
          structured.summary,
          JSON.stringify(structured.key_points),
          JSON.stringify(structured.decisions),
          JSON.stringify(structured.action_items),
          JSON.stringify(structured.topics),
          structured.sentiment ? JSON.stringify(structured.sentiment) : null,
          fullTranscript,
        ]
      );

      // Also sync formatted summary into meeting_notes for backwards compatibility
      const actionStrings = actionItemsToStrings(structured.action_items);
      const formattedSummary = [
        `Summary:\n${structured.summary}`,
        structured.decisions.length
          ? `\nDecisions:\n- ${structured.decisions.join("\n- ")}`
          : "",
        structured.key_points.length
          ? `\nKey Points:\n- ${structured.key_points.join("\n- ")}`
          : "",
        actionStrings.length
          ? `\nAction Items:\n- ${actionStrings.join("\n- ")}`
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
          summary: structured.summary,
          key_points: structured.key_points,
          decisions: structured.decisions,
          action_items: actionStrings,
          action_items_structured: structured.action_items,
          topics: structured.topics,
          sentiment: structured.sentiment,
          full_transcript: fullTranscript,
          updated_at: new Date().toISOString(),
        },
      });
    }

    // 4. Toggle an action item's done state
    if (action === "toggle_action_item") {
      const idx = Number(body.index);
      const done = Boolean(body.done);
      if (!Number.isInteger(idx) || idx < 0) {
        return NextResponse.json({ success: false, error: "Invalid action item index" }, { status: 400 });
      }

      const [rows]: any = await db.execute(
        `SELECT action_items_json FROM meeting_ai_notes WHERE meeting_id = ? LIMIT 1`,
        [mid]
      );
      if (!Array.isArray(rows) || rows.length === 0) {
        return NextResponse.json({ success: false, error: "AI notes not found" }, { status: 404 });
      }

      const items = normalizeActionItems(rows[0].action_items_json);
      if (idx >= items.length) {
        return NextResponse.json({ success: false, error: "Action item out of range" }, { status: 400 });
      }

      items[idx] = { ...items[idx], done };
      await db.execute(
        `UPDATE meeting_ai_notes SET action_items_json = ? WHERE meeting_id = ?`,
        [JSON.stringify(items), mid]
      );

      return NextResponse.json({
        success: true,
        meeting_id: mid,
        action_items_structured: items,
      });
    }

    return NextResponse.json({ success: false, error: `Unknown action: ${action}` }, { status: 400 });
  } catch (err: any) {
    console.error("AI Notes API error:", err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
