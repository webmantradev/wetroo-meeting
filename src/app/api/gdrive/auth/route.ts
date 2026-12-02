import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth";
import { buildGoogleDriveAuthUrl, getPublicOrigin } from "@/lib/gdrive";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const authUser = await getAuthenticatedUser(req);
  const popup = req.nextUrl.searchParams.get("popup") === "1";
  const returnTo = req.nextUrl.searchParams.get("returnTo") || "/";
  const requestOrigin = getPublicOrigin(req);

  if (!authUser) {
    if (popup) {
      return new NextResponse(
        `<!DOCTYPE html><html><body style="font-family:Poppins,sans-serif;padding:28px;text-align:center;color:#0F172A;">
          <h3 style="margin:0 0 8px;">Sign in to Wetroo first</h3>
          <p style="font-size:13px;color:#64748B;">Please sign in with your Wetroo account on the home page before connecting Google Drive.</p>
          <script>
            if (window.opener) {
              window.opener.postMessage({ type: "wetroo_gdrive_error", error: "Please sign in with your Wetroo account first." }, "*");
            }
          </script>
        </body></html>`,
        { status: 401, headers: { "Content-Type": "text/html; charset=utf-8" } }
      );
    }
    return NextResponse.redirect(`${requestOrigin}/?login=1`);
  }

  const authUrl = buildGoogleDriveAuthUrl({
    userId: authUser.id,
    returnTo,
    popup,
    requestOrigin,
  });

  return NextResponse.redirect(authUrl);
}
