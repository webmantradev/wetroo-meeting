import { NextRequest, NextResponse } from "next/server";
import { sendMeetingRecapEmails } from "@/lib/mailer";
import { getAuthenticatedUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const mid = String(body.mid || body.meeting_id || "").trim();
    const force = Boolean(body.force);

    if (!mid) {
      return NextResponse.json({ success: false, error: "Missing meeting ID" }, { status: 400 });
    }

    const extraEmails: Array<{ email: string; name?: string }> = [];
    const authUser = await getAuthenticatedUser(req).catch(() => null);
    if (authUser?.email) {
      extraEmails.push({ email: authUser.email, name: authUser.fullname });
    }
    if (body.email && typeof body.email === "string") {
      extraEmails.push({ email: body.email, name: body.name || undefined });
    }

    const result = await sendMeetingRecapEmails(mid, { force, extraEmails });
    return NextResponse.json(result);
  } catch (err: any) {
    console.error("Meeting recap email API error:", err);
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to send meeting recap emails" },
      { status: 500 }
    );
  }
}
