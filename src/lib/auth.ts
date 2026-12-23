import crypto from "crypto";
import { cookies } from "next/headers";
import { NextRequest } from "next/server";
import { db } from "@/lib/db";

export const SESSION_COOKIE_NAME = "wetroo_meet_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

export interface AuthUser {
  id: number;
  accountOwnerId: number;
  fullname: string;
  email: string;
  phone: string;
  plan: string;
  usertype: string;
  expiryDate: string | null;
  isPaid: boolean;
  paidReason: string | null;
  profilePicture: string | null;
}

function getSessionSecret(): string {
  return (
    process.env.AUTH_SECRET ||
    process.env.LIVEKIT_API_SECRET ||
    `wetroo-meet-secret-${process.env.DB_NAME || "wetroodb"}`
  );
}

export function signSessionToken(userId: number): string {
  const exp = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
  const payload = Buffer.from(JSON.stringify({ uid: userId, exp })).toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string | undefined | null): number | null {
  if (!token || !token.includes(".")) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;

  const expectedSig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(payload)
    .digest("base64url");

  try {
    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return null;
    }
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    const uid = Number(parsed?.uid);
    const exp = Number(parsed?.exp);
    if (!Number.isInteger(uid) || uid <= 0) return null;
    if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return null;
    return uid;
  } catch {
    return null;
  }
}

export function verifyWetrooPassword(plainPassword: string, storedHash: string | null | undefined): boolean {
  if (!storedHash) return false;
  const cleanStored = String(storedHash).trim();
  if (!cleanStored) return false;

  // WetrooCRM stores passwords as MD5 hex in user_register.password
  const md5Hash = crypto.createHash("md5").update(plainPassword).digest("hex");
  if (cleanStored.toLowerCase() === md5Hash.toLowerCase()) {
    return true;
  }

  // Fallback for plain text dev accounts if ever present
  if (cleanStored === plainPassword) {
    return true;
  }

  return false;
}

function parseDateYmd(value: string | null | undefined): Date | null {
  if (!value) return null;
  const trimmed = String(value).trim();
  if (!trimmed || trimmed === "0000-00-00") return null;
  const ts = Date.parse(trimmed);
  if (Number.isNaN(ts)) return null;
  return new Date(ts);
}

function evaluatePaidStatus(userRow: any, parentRow: any | null): {
  plan: string;
  usertype: string;
  expiryDate: string | null;
  isPaid: boolean;
  paidReason: string | null;
} {
  const effectiveRow = parentRow || userRow;
  const userId = Number(userRow.id || 0);
  const ownerId = Number(effectiveRow.id || userId);

  const rawPlan = String(effectiveRow.plan || userRow.plan || "").trim();
  const planLower = rawPlan.toLowerCase();
  const usertype = String(effectiveRow.usertype || userRow.usertype || "user").trim().toLowerCase();
  const rawExpiry = String(effectiveRow.expiry_date || userRow.expiry_date || "").trim();
  const expiryDate = rawExpiry && rawExpiry !== "0000-00-00" ? rawExpiry : null;
  const planAmount = Number(effectiveRow.plane_amount || userRow.plane_amount || 0);

  // Super-admin account (matches WetrooCRM dashboard-topbar.php)
  if (userId === 1 || ownerId === 1) {
    return {
      plan: rawPlan || "Enterprise",
      usertype,
      expiryDate,
      isPaid: true,
      paidReason: null,
    };
  }

  // Check expiration date first
  const expDateObj = parseDateYmd(expiryDate);
  if (expDateObj) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    if (expDateObj.getTime() < today.getTime()) {
      return {
        plan: rawPlan || "Expired",
        usertype,
        expiryDate,
        isPaid: false,
        paidReason: "Your Wetroo subscription has expired. Please renew your plan to create meetings.",
      };
    }
  }

  // Determine if user holds a paid plan (non-empty, not free/trial)
  const isFreeOrTrialPlan = !planLower || planLower === "free" || planLower === "trial";
  const isTrialTypeWithoutPaidPlan = usertype === "trial" && isFreeOrTrialPlan && planAmount <= 0;

  if (isFreeOrTrialPlan || isTrialTypeWithoutPaidPlan) {
    return {
      plan: rawPlan || (usertype === "trial" ? "Trial" : "Free"),
      usertype,
      expiryDate,
      isPaid: false,
      paidReason: "Only paid Wetroo plan users can create meetings. Please upgrade your Wetroo account.",
    };
  }

  return {
    plan: rawPlan,
    usertype,
    expiryDate,
    isPaid: true,
    paidReason: null,
  };
}

export async function fetchAuthUserById(userId: number): Promise<AuthUser | null> {
  const [rows]: any = await db.execute(
    `SELECT id, fullname, email, phone, plan, usertype, plane_amount, expiry_date, parentid, status, profile_picture
     FROM user_register
     WHERE id = ?
     LIMIT 1`,
    [userId]
  );

  const userRow = rows?.[0];
  if (!userRow) return null;

  let parentRow: any = null;
  const parentIdNum = Number(userRow.parentid || 0);
  if (parentIdNum > 0 && parentIdNum !== Number(userRow.id)) {
    const [pRows]: any = await db.execute(
      `SELECT id, fullname, email, phone, plan, usertype, plane_amount, expiry_date, status
       FROM user_register
       WHERE id = ?
       LIMIT 1`,
      [parentIdNum]
    );
    parentRow = pRows?.[0] || null;
  }

  const paidInfo = evaluatePaidStatus(userRow, parentRow);
  const fullname = String(userRow.fullname || userRow.email || "Wetroo User").trim();

  return {
    id: Number(userRow.id),
    accountOwnerId: parentRow ? Number(parentRow.id) : Number(userRow.id),
    fullname,
    email: String(userRow.email || "").trim(),
    phone: String(userRow.phone || "").trim(),
    plan: paidInfo.plan,
    usertype: paidInfo.usertype,
    expiryDate: paidInfo.expiryDate,
    isPaid: paidInfo.isPaid,
    paidReason: paidInfo.paidReason,
    profilePicture: userRow.profile_picture ? String(userRow.profile_picture).trim() : null,
  };
}

export async function getAuthenticatedUser(req?: NextRequest): Promise<AuthUser | null> {
  let token: string | undefined;
  if (req) {
    token = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  } else {
    const cookieStore = await cookies();
    token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  }
  const userId = verifySessionToken(token);
  if (!userId) return null;
  return fetchAuthUserById(userId);
}

export function getSessionCookieOptions() {
  return {
    name: SESSION_COOKIE_NAME,
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  };
}

/**
 * Determine server-side whether the caller is the Host for a given meeting record.
 * Prevents guests from spoofing ?role=host while allowing the authenticated creator
 * (or account owner) to join at any time without needing ?role=host in the URL.
 */
export function isUserHostForMeeting(
  meeting: { account_user_id?: any; host_user_id?: any } | null | undefined,
  authUser: AuthUser | null | undefined,
  roleParam?: string | null
): boolean {
  if (!meeting) {
    return ["true", "1", "host", "admin"].includes(String(roleParam || "").toLowerCase());
  }

  const accId = Number(meeting.account_user_id || 0);
  const hostUidStr = String(meeting.host_user_id || "").trim();

  // If the meeting belongs to a Wetroo account/user, verify against authenticated session
  if (accId > 0 || (hostUidStr !== "" && /^\d+$/.test(hostUidStr))) {
    if (!authUser) return false;
    if (accId > 0 && (authUser.id === accId || authUser.accountOwnerId === accId)) {
      return true;
    }
    if (hostUidStr !== "" && (String(authUser.id) === hostUidStr || String(authUser.accountOwnerId) === hostUidStr)) {
      return true;
    }
    return false;
  }

  // Legacy/unowned room fallback
  return ["true", "1", "host", "admin"].includes(String(roleParam || "").toLowerCase());
}

/**
 * Async server-side host check that also resolves Wetroo organization hierarchy
 * (so an account owner is always recognized as host for meetings created by their
 * team members, and legacy rows without account_user_id match by host_name).
 */
export async function resolveIsUserHostForMeeting(
  meeting: { account_user_id?: any; host_user_id?: any; host_name?: any } | null | undefined,
  authUser: AuthUser | null | undefined,
  roleParam?: string | null
): Promise<boolean> {
  if (isUserHostForMeeting(meeting, authUser, roleParam)) {
    return true;
  }
  if (!meeting || !authUser) {
    return false;
  }

  const accId = Number(meeting.account_user_id || 0);
  const hostUidNum = /^\d+$/.test(String(meeting.host_user_id || "").trim())
    ? Number(String(meeting.host_user_id).trim())
    : 0;
  const creatorId = accId > 0 ? accId : hostUidNum;

  // Check if the meeting creator belongs to the same Wetroo account/owner
  if (creatorId > 0) {
    try {
      const [rows]: any = await db.execute(
        "SELECT id, parentid FROM user_register WHERE id = ? LIMIT 1",
        [creatorId]
      );
      const creatorRow = Array.isArray(rows) ? rows[0] : null;
      if (creatorRow) {
        const creatorParentId = Number(creatorRow.parentid || 0);
        const creatorOwnerId = creatorParentId > 0 ? creatorParentId : Number(creatorRow.id);
        if (
          creatorOwnerId === authUser.id ||
          creatorOwnerId === authUser.accountOwnerId
        ) {
          return true;
        }
      }
    } catch {
      // Fall through safely
    }
  } else {
    // Legacy meeting row with no numeric owner/host ID: match authenticated user's name
    const mHostName = String(meeting.host_name || "").trim().toLowerCase();
    const uFullName = String(authUser.fullname || "").trim().toLowerCase();
    if (mHostName !== "" && uFullName !== "" && mHostName === uFullName) {
      return true;
    }
  }

  return false;
}

/**
 * Return all user IDs whose meetings should be visible to the signed-in user.
 * - Account owners see their own meetings plus all team members (parentid = owner.id).
 * - Team members see their own meetings.
 */
export async function getScopedAccountUserIds(authUser: AuthUser): Promise<number[]> {
  const ids = new Set<number>([authUser.id]);
  if (authUser.id === authUser.accountOwnerId) {
    try {
      const [rows]: any = await db.execute(
        "SELECT id FROM user_register WHERE parentid = ?",
        [authUser.id]
      );
      if (Array.isArray(rows)) {
        for (const row of rows) {
          const uid = Number(row?.id || 0);
          if (uid > 0) ids.add(uid);
        }
      }
    } catch {
      // Fall back to authenticated user ID only
    }
  }
  return Array.from(ids);
}

export function buildMeetingOwnerScopeSql(
  userIds: number[],
  alias = "m"
): { clause: string; params: Array<number | string> } {
  const safeIds = userIds.length > 0 ? userIds : [-1];
  const ph = safeIds.map(() => "?").join(",");
  const prefix = alias ? `${alias}.` : "";
  return {
    clause: `(${prefix}account_user_id IN (${ph}) OR ${prefix}host_user_id IN (${ph}))`,
    params: [...safeIds, ...safeIds.map(String)],
  };
}
