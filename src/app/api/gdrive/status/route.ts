import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth";
import { crmBridgeGetToken, fetchDriveAccountEmail, loadGDriveTokens } from "@/lib/gdrive";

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
    let connected = Boolean(
      tokenRecord && (tokenRecord.access_token || tokenRecord.refresh_token)
    );
    let email = tokenRecord?.google_email || null;
    let name = tokenRecord?.google_name || null;
    let source: "meet" | "crm" | null = connected ? "meet" : null;

    // Fall back to the Drive connection made in Wetroo CRM (asset library)
    if (!connected) {
      const crm = await crmBridgeGetToken(authUser.id);
      if (crm.connected && crm.access_token) {
        connected = true;
        source = "crm";
        const profile = await fetchDriveAccountEmail(crm.access_token);
        email = profile.email;
        name = profile.name;
      }
    }

    return NextResponse.json(
      {
        success: true,
        authenticated: true,
        connected,
        source,
        email,
        name,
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
