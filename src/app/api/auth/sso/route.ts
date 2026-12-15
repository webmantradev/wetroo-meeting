import { NextRequest, NextResponse } from "next/server";
import { db, ensureDatabaseSchema } from "@/lib/db";
import {
  fetchAuthUserById,
  getSessionCookieOptions,
  signSessionToken,
} from "@/lib/auth";

export const dynamic = "force-dynamic";

function resolveRedirectOrigin(req: NextRequest): string {
  const configured = (process.env.NEXT_PUBLIC_APP_URL || "").trim();
  if (configured) {
    return configured.replace(/\/+$/, "");
  }
  const forwardedHost = req.headers.get("x-forwarded-host");
  if (forwardedHost) {
    const proto = req.headers.get("x-forwarded-proto") || "https";
    return `${proto}://${forwardedHost}`;
  }
  return req.nextUrl.origin;
}

function sanitizeNextPath(raw: string | null): string {
  const value = String(raw || "/").trim();
  if (!value || !value.startsWith("/") || value.startsWith("//")) {
    return "/";
  }
  return value;
}

export async function GET(req: NextRequest) {
  const origin = resolveRedirectOrigin(req);
  const nextPath = sanitizeNextPath(req.nextUrl.searchParams.get("next"));
  const redirectTarget = new URL(nextPath, origin);

  const fallbackRedirect = () => {
    const res = NextResponse.redirect(redirectTarget);
    res.headers.set("Cache-Control", "no-store, max-age=0");
    return res;
  };

  try {
    const token = String(req.nextUrl.searchParams.get("token") || "").trim();
    if (!token || token.length < 16 || token.length > 128) {
      return fallbackRedirect();
    }

    await ensureDatabaseSchema();

    const nowSec = Math.floor(Date.now() / 1000);
    const [rows]: any = await db.execute(
      `SELECT token, user_id, expires_at, used_at
       FROM wetroo_meet_sso_tokens
       WHERE token = ?
       LIMIT 1`,
      [token]
    );

    const row = Array.isArray(rows) ? rows[0] : null;
    if (!row || row.used_at !== null || Number(row.expires_at || 0) < nowSec) {
      return fallbackRedirect();
    }

    // Atomically consume the single-use token
    const [updateResult]: any = await db.execute(
      `UPDATE wetroo_meet_sso_tokens
       SET used_at = NOW()
       WHERE token = ? AND used_at IS NULL AND expires_at >= ?`,
      [token, nowSec]
    );

    if (!updateResult || Number(updateResult.affectedRows || 0) !== 1) {
      return fallbackRedirect();
    }

    const userId = Number(row.user_id || 0);
    if (!Number.isInteger(userId) || userId <= 0) {
      return fallbackRedirect();
    }

    // Verify account is active
    const [userRows]: any = await db.execute(
      `SELECT id, status FROM user_register WHERE id = ? LIMIT 1`,
      [userId]
    );
    const userRow = Array.isArray(userRows) ? userRows[0] : null;
    if (!userRow || String(userRow.status || "").toUpperCase() === "N") {
      return fallbackRedirect();
    }

    const authUser = await fetchAuthUserById(userId);
    if (!authUser) {
      return fallbackRedirect();
    }

    const sessionToken = signSessionToken(authUser.id);
    const response = NextResponse.redirect(redirectTarget);
    response.headers.set("Cache-Control", "no-store, max-age=0");
    response.cookies.set({
      ...getSessionCookieOptions(),
      value: sessionToken,
    });
    return response;
  } catch (err) {
    console.error("SSO login API error:", err);
    return fallbackRedirect();
  }
}
