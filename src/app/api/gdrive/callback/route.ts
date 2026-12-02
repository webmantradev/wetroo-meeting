import { NextRequest, NextResponse } from "next/server";
import {
  exchangeCodeForTokens,
  fetchGoogleUserProfile,
  getPublicOrigin,
  saveGDriveTokens,
  verifyOAuthState,
} from "@/lib/gdrive";

export const dynamic = "force-dynamic";

function renderPopupResultHtml(payload: {
  ok: boolean;
  email?: string | null;
  name?: string | null;
  error?: string;
}) {
  const safeJson = JSON.stringify(payload).replace(/</g, "\\u003c");
  return new NextResponse(
    `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Wetroo Meet — Google Drive</title>
</head>
<body style="font-family:Poppins,system-ui,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;background:#F7F8F9;color:#0F172A;">
  <div style="background:#fff;border:1px solid #E8E7EC;border-radius:14px;padding:28px 32px;max-width:380px;text-align:center;box-shadow:0 8px 24px rgba(9,1,39,0.08);">
    <div style="font-size:32px;margin-bottom:10px;">${payload.ok ? "✅" : "⚠️"}</div>
    <h3 style="margin:0 0 6px;font-size:17px;">${
      payload.ok ? "Google Drive Connected" : "Google Drive Connection Failed"
    }</h3>
    <p style="margin:0 0 14px;font-size:13px;color:#64748B;">
      ${
        payload.ok
          ? `Connected as <b>${payload.email || "your Google account"}</b>. Closing window…`
          : payload.error || "Please close this window and try again."
      }
    </p>
  </div>
  <script>
    (function() {
      var data = ${safeJson};
      if (window.opener) {
        window.opener.postMessage(
          data.ok
            ? { type: "wetroo_gdrive_connected", email: data.email || null, name: data.name || null }
            : { type: "wetroo_gdrive_error", error: data.error || "Google Drive connection failed" },
          "*"
        );
      }
      setTimeout(function() { window.close(); }, data.ok ? 900 : 2800);
    })();
  </script>
</body>
</html>`,
    { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } }
  );
}

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const error = sp.get("error");
  const code = sp.get("code");
  const stateParam = sp.get("state");

  const state = verifyOAuthState(stateParam);
  const isPopup = state ? state.popup : true;
  const publicOrigin = getPublicOrigin(req);

  if (error) {
    if (isPopup) {
      return renderPopupResultHtml({ ok: false, error: `Google OAuth denied: ${error}` });
    }
    return NextResponse.redirect(`${publicOrigin}/?gdrive_error=${encodeURIComponent(error)}`);
  }

  if (!code || !state) {
    if (isPopup) {
      return renderPopupResultHtml({ ok: false, error: "Invalid or expired OAuth state." });
    }
    return NextResponse.redirect(`${publicOrigin}/?gdrive_error=invalid_state`);
  }

  try {
    const tokens = await exchangeCodeForTokens(code, publicOrigin);
    const profile = await fetchGoogleUserProfile(tokens.access_token);

    await saveGDriveTokens({
      accountUserId: state.userId,
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token,
      expiryMs: tokens.expiry_ms,
      googleEmail: profile.email,
      googleName: profile.name,
    });

    if (isPopup) {
      return renderPopupResultHtml({
        ok: true,
        email: profile.email,
        name: profile.name,
      });
    }

    const safeReturn = state.returnTo.startsWith("/") ? state.returnTo : "/";
    const redirectUrl = new URL(safeReturn, publicOrigin);
    redirectUrl.searchParams.set("gdrive", "1");
    return NextResponse.redirect(redirectUrl);
  } catch (err: any) {
    console.error("Google Drive callback error:", err);
    if (isPopup) {
      return renderPopupResultHtml({ ok: false, error: err.message || "Connection failed" });
    }
    return NextResponse.redirect(
      `${publicOrigin}/?gdrive_error=${encodeURIComponent(err.message || "failed")}`
    );
  }
}
