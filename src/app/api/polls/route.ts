import { NextRequest, NextResponse } from "next/server";
import { db, ensureDatabaseSchema } from "@/lib/db";
import { normalizeMeetingId } from "@/lib/utils";
import { RowDataPacket, ResultSetHeader } from "mysql2";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    await ensureDatabaseSchema();
    const { searchParams } = new URL(req.url);
    const rawMid = searchParams.get("mid");
    const mid = normalizeMeetingId(rawMid);
    const userId = searchParams.get("user_id") || searchParams.get("userId") || "";

    if (!mid) {
      return NextResponse.json({ error: "mid parameter is required" }, { status: 400 });
    }

    // Fetch polls for this meeting
    const [polls] = await db.execute<RowDataPacket[]>(
      `SELECT id, meeting_id, question, creator_id, creator_name, is_open, created_at 
       FROM polls WHERE meeting_id = ? OR REPLACE(meeting_id, '-', '') = REPLACE(?, '-', '') ORDER BY id DESC`,
      [mid, mid]
    );

    if (polls.length === 0) {
      return NextResponse.json(
        { polls: [] },
        { headers: { "Cache-Control": "no-store, max-age=0" } }
      );
    }

    const pollIds = polls.map((p) => p.id);
    const placeholders = pollIds.map(() => "?").join(",");

    // Fetch options for all polls
    const [options] = await db.execute<RowDataPacket[]>(
      `SELECT id, poll_id, opt_index, option_text 
       FROM poll_options WHERE poll_id IN (${placeholders}) ORDER BY opt_index ASC`,
      pollIds
    );

    // Fetch votes count grouped by poll_id and opt_index
    const [voteCounts] = await db.execute<RowDataPacket[]>(
      `SELECT poll_id, opt_index, COUNT(*) as count 
       FROM poll_votes WHERE poll_id IN (${placeholders}) GROUP BY poll_id, opt_index`,
      pollIds
    );

    // Fetch current user's votes
    let userVotes: RowDataPacket[] = [];
    if (userId) {
      const [uVotes] = await db.execute<RowDataPacket[]>(
        `SELECT poll_id, opt_index FROM poll_votes WHERE poll_id IN (${placeholders}) AND user_id = ?`,
        [...pollIds, userId]
      );
      userVotes = uVotes;
    }

    const votesMap = new Map<string, number>();
    for (const v of voteCounts) {
      votesMap.set(`${v.poll_id}_${v.opt_index}`, Number(v.count));
    }

    const userVoteMap = new Map<number, number>();
    for (const uv of userVotes) {
      userVoteMap.set(uv.poll_id, uv.opt_index);
    }

    const formattedPolls = polls.map((p) => {
      const pollOpts = options.filter((o) => o.poll_id === p.id);
      const opts: [string, number][] = pollOpts.map((o) => {
        const count = votesMap.get(`${p.id}_${o.opt_index}`) || 0;
        return [o.option_text, count];
      });

      const mine = userVoteMap.has(p.id) ? userVoteMap.get(p.id)! : null;
      const totalVotes = opts.reduce((sum, o) => sum + o[1], 0);

      return {
        id: p.id,
        q: p.question,
        by: p.creator_name,
        creator_id: p.creator_id,
        open: Boolean(p.is_open),
        opts,
        mine,
        totalVotes,
        created_at: p.created_at,
      };
    });

    return NextResponse.json(
      { polls: formattedPolls },
      { headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  } catch (error: any) {
    console.error("GET /api/polls error:", error);
    return NextResponse.json({ error: error.message || "Failed to fetch polls" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    await ensureDatabaseSchema();
    const body = await req.json();
    const { action = "create" } = body;

    if (action === "create") {
      const { mid: rawMid, question, options, creator_id = "user_me", creator_name = "You" } = body;
      const mid = normalizeMeetingId(rawMid);
      if (!mid || !question || !Array.isArray(options) || options.length < 2) {
        return NextResponse.json(
          { error: "mid, question, and at least 2 options are required" },
          { status: 400 }
        );
      }

      // Insert poll
      const [res] = await db.execute<ResultSetHeader>(
        `INSERT INTO polls (meeting_id, question, creator_id, creator_name, is_open) 
         VALUES (?, ?, ?, ?, 1)`,
        [mid, question.trim(), creator_id, creator_name]
      );
      const pollId = res.insertId;

      // Insert options
      for (let i = 0; i < options.length; i++) {
        const optText = String(options[i]).trim();
        if (optText) {
          await db.execute(
            `INSERT INTO poll_options (poll_id, opt_index, option_text) VALUES (?, ?, ?)`,
            [pollId, i, optText]
          );
        }
      }

      return NextResponse.json({
        success: true,
        pollId,
        message: "Poll created successfully",
      });
    }

    if (action === "vote") {
      const { poll_id, user_id, opt_index } = body;
      if (!poll_id || !user_id || opt_index === undefined) {
        return NextResponse.json(
          { error: "poll_id, user_id, and opt_index are required" },
          { status: 400 }
        );
      }

      // Check if poll is open
      const [pollCheck] = await db.execute<RowDataPacket[]>(
        `SELECT is_open FROM polls WHERE id = ?`,
        [poll_id]
      );
      if (pollCheck.length === 0 || !pollCheck[0].is_open) {
        return NextResponse.json({ error: "Poll is closed or does not exist" }, { status: 400 });
      }

      // Upsert vote
      await db.execute(
        `INSERT INTO poll_votes (poll_id, user_id, opt_index) VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE opt_index = VALUES(opt_index)`,
        [poll_id, user_id, opt_index]
      );

      return NextResponse.json({ success: true, message: "Vote recorded successfully" });
    }

    if (action === "end") {
      const { poll_id } = body;
      if (!poll_id) {
        return NextResponse.json({ error: "poll_id is required" }, { status: 400 });
      }

      await db.execute(`UPDATE polls SET is_open = 0 WHERE id = ?`, [poll_id]);
      return NextResponse.json({ success: true, message: "Poll ended successfully" });
    }

    return NextResponse.json({ error: `Unknown action '${action}'` }, { status: 400 });
  } catch (error: any) {
    console.error("POST /api/polls error:", error);
    return NextResponse.json({ error: error.message || "Failed to process poll action" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    await ensureDatabaseSchema();
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json({ error: "id parameter is required" }, { status: 400 });
    }

    await db.execute(`DELETE FROM poll_votes WHERE poll_id = ?`, [id]);
    await db.execute(`DELETE FROM poll_options WHERE poll_id = ?`, [id]);
    await db.execute(`DELETE FROM polls WHERE id = ?`, [id]);

    return NextResponse.json({ success: true, message: "Poll deleted successfully" });
  } catch (error: any) {
    console.error("DELETE /api/polls error:", error);
    return NextResponse.json({ error: error.message || "Failed to delete poll" }, { status: 500 });
  }
}
