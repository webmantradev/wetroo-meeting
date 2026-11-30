import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import {
  fetchAuthUserById,
  getSessionCookieOptions,
  signSessionToken,
  verifyWetrooPassword,
} from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const identifier = String(body.identifier || body.email || body.phone || "").trim();
    const password = String(body.password || "");

    if (!identifier || !password) {
      return NextResponse.json(
        { success: false, error: "Please enter your email/phone and password." },
        { status: 400 }
      );
    }

    const digitsOnly = identifier.replace(/\D/g, "");
    const [rows]: any = await db.execute(
      `SELECT id, email, phone, password, status
       FROM user_register
       WHERE LOWER(TRIM(email)) = LOWER(?)
          OR TRIM(phone) = ?
          OR (? <> '' AND REPLACE(REPLACE(REPLACE(TRIM(phone), ' ', ''), '-', ''), '+', '') = ?)
       ORDER BY id ASC
       LIMIT 5`,
      [identifier, identifier, digitsOnly, digitsOnly]
    );

    if (!Array.isArray(rows) || rows.length === 0) {
      return NextResponse.json(
        { success: false, error: "Invalid Wetroo email/phone or password." },
        { status: 401 }
      );
    }

    const matchedRow = rows.find((r: any) => verifyWetrooPassword(password, r.password));
    if (!matchedRow) {
      return NextResponse.json(
        { success: false, error: "Invalid Wetroo email/phone or password." },
        { status: 401 }
      );
    }

    if (String(matchedRow.status || "").toUpperCase() === "N") {
      return NextResponse.json(
        { success: false, error: "Your Wetroo account is currently inactive. Please contact support." },
        { status: 403 }
      );
    }

    const authUser = await fetchAuthUserById(Number(matchedRow.id));
    if (!authUser) {
      return NextResponse.json(
        { success: false, error: "Unable to load account details." },
        { status: 500 }
      );
    }

    const token = signSessionToken(authUser.id);
    const response = NextResponse.json({
      success: true,
      user: authUser,
    });
    response.cookies.set({
      ...getSessionCookieOptions(),
      value: token,
    });
    return response;
  } catch (err: any) {
    console.error("Login API error:", err);
    return NextResponse.json(
      { success: false, error: "Authentication failed. Please try again." },
      { status: 500 }
    );
  }
}
