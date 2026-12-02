import { NextRequest, NextResponse } from "next/server";
import { db, ensureDatabaseSchema } from "@/lib/db";
import { getAuthenticatedUser } from "@/lib/auth";
import { crmBridgeDeleteToken } from "@/lib/gdrive";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    await ensureDatabaseSchema();
    const authUser = await getAuthenticatedUser(req);
    if (!authUser) {
      return NextResponse.json({ success: false, error: "Not authenticated" }, { status: 401 });
    }

    await db.execute(`DELETE FROM meeting_gdrive_tokens WHERE account_user_id = ?`, [authUser.id]);
    // Shared connection: also disconnect Drive in Wetroo CRM (asset library)
    await crmBridgeDeleteToken(authUser.id);

    return NextResponse.json({ success: true, message: "Google Drive disconnected." });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
