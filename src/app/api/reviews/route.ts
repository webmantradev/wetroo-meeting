import { NextRequest, NextResponse } from "next/server";
import { db, ensureDatabaseSchema } from "@/lib/db";
import {
  buildMeetingOwnerScopeSql,
  getAuthenticatedUser,
  getScopedAccountUserIds,
} from "@/lib/auth";
import { normalizeMeetingId } from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    await ensureDatabaseSchema();
    const scope = (req.nextUrl.searchParams.get("scope") || "").toLowerCase();

    // Account-wide reviewed meetings list (includes team members for account owners)
    if (scope === "all") {
      const authUser = await getAuthenticatedUser(req);
      if (!authUser) {
        return NextResponse.json(
          { success: true, authenticated: false, meetings: [], summary: { total_reviews: 0, total_meetings: 0, avg_rating: null } },
          { headers: { "Cache-Control": "no-store, max-age=0" } }
        );
      }

      const scopedIds = await getScopedAccountUserIds(authUser);
      const ownerScope = buildMeetingOwnerScopeSql(scopedIds, "m");

      const [rows]: any = await db.execute(
        `SELECT r.id, r.meeting_id, r.reviewer_name, r.rating, r.tags, r.comment, r.created_at,
                m.title AS meeting_title, m.host_name, m.status AS meeting_status,
                COALESCE(m.scheduled_date, DATE(m.created_at)) AS meeting_date,
                COALESCE(m.scheduled_time, TIME(m.created_at)) AS meeting_time
         FROM meeting_reviews r
         INNER JOIN meetings m ON REPLACE(m.meeting_id, '-', '') = REPLACE(r.meeting_id, '-', '')
         WHERE ${ownerScope.clause}
         ORDER BY r.id DESC
         LIMIT 200`,
        ownerScope.params
      );

      const list: Array<{
        id: number;
        meeting_id: string;
        reviewer_name: string | null;
        rating: number;
        tags: string | null;
        comment: string | null;
        created_at: string;
        meeting_title: string | null;
        host_name: string | null;
        meeting_status: string | null;
        meeting_date: string | null;
        meeting_time: string | null;
      }> = Array.isArray(rows) ? rows : [];

      // Group reviews by meeting (preserving newest-reviewed order)
      const byMeeting = new Map<
        string,
        {
          meeting_id: string;
          title: string;
          host_name: string;
          status: string;
          meeting_date: string;
          meeting_time: string;
          review_count: number;
          review_avg: number;
          latest_review_at: string;
          reviews: Array<{
            id: number;
            meeting_id: string;
            reviewer_name: string;
            rating: number;
            tags: string | null;
            comment: string | null;
            created_at: string;
          }>;
        }
      >();

      let totalRatingSum = 0;
      for (const r of list) {
        const key = String(r.meeting_id || "").replace(/-/g, "");
        const rt = Math.max(1, Math.min(5, Number(r.rating) || 0));
        totalRatingSum += rt;

        let entry = byMeeting.get(key);
        if (!entry) {
          entry = {
            meeting_id: r.meeting_id,
            title: r.meeting_title || "Untitled Meeting",
            host_name: r.host_name || "Host",
            status: r.meeting_status || "ended",
            meeting_date: r.meeting_date ? String(r.meeting_date).slice(0, 10) : "",
            meeting_time: r.meeting_time ? String(r.meeting_time).slice(0, 8) : "",
            review_count: 0,
            review_avg: 0,
            latest_review_at: r.created_at,
            reviews: [],
          };
          byMeeting.set(key, entry);
        }

        entry.reviews.push({
          id: Number(r.id),
          meeting_id: r.meeting_id,
          reviewer_name: String(r.reviewer_name || "Guest").trim() || "Guest",
          rating: rt,
          tags: r.tags || null,
          comment: r.comment || null,
          created_at: r.created_at,
        });
      }

      const meetings = Array.from(byMeeting.values()).map((entry) => {
        const count = entry.reviews.length;
        const sum = entry.reviews.reduce((acc, item) => acc + item.rating, 0);
        return {
          ...entry,
          review_count: count,
          review_avg: count > 0 ? Math.round((sum / count) * 10) / 10 : 0,
        };
      });

      const totalReviews = list.length;
      const overallAvg =
        totalReviews > 0 ? Math.round((totalRatingSum / totalReviews) * 10) / 10 : null;

      return NextResponse.json(
        {
          success: true,
          authenticated: true,
          summary: {
            total_reviews: totalReviews,
            total_meetings: meetings.length,
            avg_rating: overallAvg,
          },
          meetings,
        },
        { headers: { "Cache-Control": "no-store, max-age=0" } }
      );
    }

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
