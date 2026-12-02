import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth";
import { loadGDriveTokens } from "@/lib/gdrive";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const authUser = await getAuthenticatedUser(req);
    if (!authUser) {
      return NextResponse.json(
        {
          success: true,
          authenticated: false,
          connected: false,
          email: null,
          name: null,
        },
        { headers: { "Cache-Control": "no-store, max-age=0" } }
      );
    }

    const tokenRecord = await loadGDriveTokens(authUser.id);
    const connected = Boolean(
      tokenRecord && (tokenRecord.access_token || tokenRecord.refresh_token)
    );

    return NextResponse.json(
      {
        success: true,
        authenticated: true,
        connected,
        email: tokenRecord?.google_email || null,
        name: tokenRecord?.google_name || null,
      },
      { headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  } catch (err: any) {
    return NextResponse.json(
      { success: false, authenticated: false, connected: false, error: err.message },
      { status: 500 }
    );
  }
}
