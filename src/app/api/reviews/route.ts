import { NextRequest, NextResponse } from "next/server";
import { db, ensureDatabaseSchema } from "@/lib/db";
import { getAuthenticatedUser } from "@/lib/auth";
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
      `SELECT id, meeting_id, reviewer_name, rating, tags, comment, created_at
       FROM meeting_reviews
       WHERE meeting_id = ? OR REPLACE(meeting_id, '-', '') = REPLACE(?, '-', '')
       ORDER BY id DESC
       LIMIT 50`,
      [mid, mid]
    );

    const reviews: Array<{ rating?: number | string }> = Array.isArray(rows) ? rows : [];
    const reviewCount = reviews.length;
    const avgRating =
      reviewCount > 0
        ? Math.round(
            (reviews.reduce((sum, r) => sum + Number(r.rating || 0), 0) / reviewCount) * 10
          ) / 10
        : null;

    return NextResponse.json(
      {
        success: true,
        review_count: reviewCount,
        avg_rating: avgRating,
        reviews,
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
    const mid = normalizeMeetingId(String(body.meeting_id || body.mid || ""));
    const rating = Number(body.rating);
    const comment = String(body.comment || "").trim().slice(0, 2000);
    const rawTags = Array.isArray(body.tags) ? body.tags : [];
    const tags = rawTags
      .map((t: any) => String(t || "").trim())
      .filter(Boolean)
      .slice(0, 8)
      .join(", ");

    if (!mid) {
      return NextResponse.json({ success: false, error: "Missing meeting ID" }, { status: 400 });
    }

    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      return NextResponse.json({ success: false, error: "Rating must be between 1 and 5" }, { status: 400 });
    }

    const authUser = await getAuthenticatedUser(req).catch(() => null);
    const reviewerName = String(body.reviewer_name || authUser?.fullname || "Guest").trim().slice(0, 120);

    await db.execute(
      `INSERT INTO meeting_reviews (meeting_id, user_id, reviewer_name, rating, tags, comment)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [mid, authUser?.id || null, reviewerName, rating, tags || null, comment || null]
    );

    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error("Review API error:", err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
