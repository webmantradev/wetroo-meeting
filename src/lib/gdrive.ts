import crypto from "crypto";
import type { NextRequest } from "next/server";
import { db, ensureDatabaseSchema } from "@/lib/db";

/**
 * Resolve the true public origin (e.g. https://meet.wetroo.com) behind Nginx/reverse proxies.
 * Next.js `req.nextUrl.origin` often resolves to the internal listen address (http://localhost:3005).
 */
export function getPublicOrigin(req: NextRequest): string {
  const fwdHost = req.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = fwdHost || req.headers.get("host")?.trim() || "";
  const fwdProto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();

  if (host && !host.startsWith("localhost") && !host.startsWith("127.0.0.1")) {
    const proto = fwdProto || "https";
    return `${proto}://${host}`.replace(/\/$/, "");
  }

  const configured = (process.env.NEXT_PUBLIC_APP_URL || "").trim();
  if (configured) return configured.replace(/\/$/, "");

  if (process.env.NODE_ENV === "production") {
    return "https://meet.wetroo.com";
  }

  return req.nextUrl.origin.replace(/\/$/, "");
}

const DEFAULT_GOOGLE_CLIENT_ID =
  "439050315677-ksin9porf0f39rmvqoipgbhlia24g0pr.apps.googleusercontent.com";
const DEFAULT_GOOGLE_CLIENT_SECRET =
  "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";

const GDRIVE_SCOPES = [
  "https://www.googleapis.com/auth/drive.file",
  "https://www.googleapis.com/auth/userinfo.email",
  "https://www.googleapis.com/auth/userinfo.profile",
].join(" ");

export interface GDriveTokenRecord {
  account_user_id: number;
  google_email: string | null;
  google_name: string | null;
  access_token: string;
  refresh_token: string | null;
  expiry_ms: number | null;
  folder_id: string | null;
}

export function getGoogleDriveCredentials(requestOrigin?: string) {
  const clientId = (process.env.GOOGLE_CLIENT_ID || DEFAULT_GOOGLE_CLIENT_ID).trim();
  const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || DEFAULT_GOOGLE_CLIENT_SECRET).trim();
  // Uses https://app.wetroo.com/authorize.php (already registered in wetroo-crm OAuth client),
  // which relays meet_gdrive:* callbacks back to meet.wetroo.com/api/gdrive/callback.
  const redirectUri = (
    process.env.GOOGLE_DRIVE_REDIRECT_URI || "https://app.wetroo.com/authorize.php"
  ).trim();

  return { clientId, clientSecret, redirectUri, requestOrigin };
}

function getStateSecret(): string {
  return (
    process.env.AUTH_SECRET ||
    process.env.LIVEKIT_API_SECRET ||
    `wetroo-gdrive-state-${process.env.DB_NAME || "wetroodb"}`
  );
}

export function signOAuthState(data: {
  userId: number;
  returnTo: string;
  popup: boolean;
  origin: string;
}): string {
  const payload = Buffer.from(
    JSON.stringify({ ...data, exp: Math.floor(Date.now() / 1000) + 900 })
  ).toString("base64url");
  const sig = crypto.createHmac("sha256", getStateSecret()).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function verifyOAuthState(
  state: string | null | undefined
): { userId: number; returnTo: string; popup: boolean } | null {
  if (!state) return null;
  const cleanState = state.startsWith("meet_gdrive:")
    ? state.slice("meet_gdrive:".length)
    : state;
  if (!cleanState.includes(".")) return null;
  const [payload, sig] = cleanState.split(".");
  if (!payload || !sig) return null;
  const expected = crypto.createHmac("sha256", getStateSecret()).update(payload).digest("base64url");
  try {
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!parsed?.userId || parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return {
      userId: Number(parsed.userId),
      returnTo: String(parsed.returnTo || "/"),
      popup: Boolean(parsed.popup),
    };
  } catch {
    return null;
  }
}

export function buildGoogleDriveAuthUrl(params: {
  userId: number;
  returnTo: string;
  popup: boolean;
  requestOrigin?: string;
}): string {
  const { clientId, redirectUri } = getGoogleDriveCredentials(params.requestOrigin);
  const origin = (
    params.requestOrigin ||
    process.env.NEXT_PUBLIC_APP_URL ||
    "https://meet.wetroo.com"
  ).replace(/\/$/, "");
  const signed = signOAuthState({
    userId: params.userId,
    returnTo: params.returnTo,
    popup: params.popup,
    origin,
  });
  const state = redirectUri.includes("authorize.php") ? `meet_gdrive:${signed}` : signed;

  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", GDRIVE_SCOPES);
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "select_account consent");
  url.searchParams.set("include_granted_scopes", "true");
  url.searchParams.set("state", state);
  return url.toString();
}

export async function exchangeCodeForTokens(code: string, requestOrigin?: string) {
  const { clientId, clientSecret, redirectUri } = getGoogleDriveCredentials(requestOrigin);
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    }),
  });
  const data = await res.json();
  if (!res.ok || !data.access_token) {
    throw new Error(data.error_description || data.error || "Google OAuth token exchange failed");
  }
  return {
    access_token: String(data.access_token),
    refresh_token: data.refresh_token ? String(data.refresh_token) : null,
    expiry_ms: Date.now() + Number(data.expires_in || 3500) * 1000,
  };
}

export async function fetchGoogleUserProfile(accessToken: string): Promise<{
  email: string | null;
  name: string | null;
}> {
  try {
    const res = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) return { email: null, name: null };
    const data = await res.json();
    return {
      email: data.email ? String(data.email) : null,
      name: data.name ? String(data.name) : null,
    };
  } catch {
    return { email: null, name: null };
  }
}

export async function saveGDriveTokens(params: {
  accountUserId: number;
  accessToken: string;
  refreshToken: string | null;
  expiryMs: number;
  googleEmail: string | null;
  googleName: string | null;
}) {
  await ensureDatabaseSchema();
  await db.execute(
    `INSERT INTO meeting_gdrive_tokens
       (account_user_id, google_email, google_name, access_token, refresh_token, expiry_ms, folder_id)
     VALUES (?, ?, ?, ?, ?, ?, NULL)
     ON DUPLICATE KEY UPDATE
       google_email = VALUES(google_email),
       google_name = VALUES(google_name),
       access_token = VALUES(access_token),
       refresh_token = COALESCE(VALUES(refresh_token), refresh_token),
       expiry_ms = VALUES(expiry_ms),
       folder_id = IF(google_email <=> VALUES(google_email), folder_id, NULL)`,
    [
      params.accountUserId,
      params.googleEmail,
      params.googleName,
      params.accessToken,
      params.refreshToken,
      params.expiryMs,
    ]
  );
}

/* ------------------------------------------------------------------ */
/* CRM bridge: reuse Drive connection made in app.wetroo.com           */
/* (asset-library.php → gdrive-token-store.php) via meet-gdrive-bridge */
/* ------------------------------------------------------------------ */

function getCrmBridgeConfig() {
  const url = (
    process.env.CRM_GDRIVE_BRIDGE_URL || "https://app.wetroo.com/meet-gdrive-bridge.php"
  ).trim();
  const secret = (process.env.MEET_BRIDGE_SECRET || "").trim();
  return { url, secret };
}

async function callCrmBridge(action: "get" | "delete", userId: number): Promise<any> {
  const { url, secret } = getCrmBridgeConfig();
  if (!secret) return { success: false, connected: false };
  const ts = Math.floor(Date.now() / 1000);
  const sig = crypto.createHmac("sha256", secret).update(`${action}|${userId}|${ts}`).digest("hex");
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ action, user_id: String(userId), ts: String(ts), sig }),
      cache: "no-store",
    });
    return await res.json();
  } catch (err) {
    console.error("CRM GDrive bridge error:", err);
    return { success: false, connected: false };
  }
}

export async function crmBridgeGetToken(userId: number): Promise<{
  connected: boolean;
  access_token?: string;
  expiry_ms?: number;
  error?: string;
}> {
  const data = await callCrmBridge("get", userId);
  return {
    connected: Boolean(data?.connected && data?.access_token),
    access_token: data?.access_token,
    expiry_ms: data?.expiry_ms ? Number(data.expiry_ms) : undefined,
    error: data?.error,
  };
}

export async function crmBridgeDeleteToken(userId: number): Promise<void> {
  await callCrmBridge("delete", userId);
}

/** Look up the Google account email for a Drive access token. */
export async function fetchDriveAccountEmail(
  accessToken: string
): Promise<{ email: string | null; name: string | null }> {
  try {
    const res = await fetch("https://www.googleapis.com/drive/v3/about?fields=user", {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) return { email: null, name: null };
    const data = await res.json();
    return {
      email: data?.user?.emailAddress || null,
      name: data?.user?.displayName || null,
    };
  } catch {
    return { email: null, name: null };
  }
}

export async function loadGDriveTokens(accountUserId: number): Promise<GDriveTokenRecord | null> {
  await ensureDatabaseSchema();
  const [rows]: any = await db.execute(
    `SELECT account_user_id, google_email, google_name, access_token, refresh_token, expiry_ms, folder_id
     FROM meeting_gdrive_tokens
     WHERE account_user_id = ?
     LIMIT 1`,
    [accountUserId]
  );
  const row = rows?.[0];
  if (!row) return null;
  return {
    account_user_id: Number(row.account_user_id),
    google_email: row.google_email || null,
    google_name: row.google_name || null,
    access_token: String(row.access_token || ""),
    refresh_token: row.refresh_token ? String(row.refresh_token) : null,
    expiry_ms: row.expiry_ms ? Number(row.expiry_ms) : null,
    folder_id: row.folder_id ? String(row.folder_id) : null,
  };
}

export async function getValidGDriveAccessToken(
  accountUserId: number,
  requestOrigin?: string
): Promise<{ accessToken: string; tokenRecord: GDriveTokenRecord }> {
  const record = await loadGDriveTokens(accountUserId);
  if (!record || (!record.access_token && !record.refresh_token)) {
    // Fall back to the Drive connection made in the CRM (asset-library.php)
    const crm = await crmBridgeGetToken(accountUserId);
    if (crm.connected && crm.access_token) {
      return {
        accessToken: crm.access_token,
        tokenRecord: {
          account_user_id: accountUserId,
          google_email: null,
          google_name: null,
          access_token: crm.access_token,
          refresh_token: null,
          expiry_ms: crm.expiry_ms || null,
          folder_id: null,
        },
      };
    }
    throw new Error(crm.error || "Google Drive is not connected for this account.");
  }

  const isExpiringSoon = !record.expiry_ms || record.expiry_ms < Date.now() + 60_000;
  if (!isExpiringSoon && record.access_token) {
    return { accessToken: record.access_token, tokenRecord: record };
  }

  if (!record.refresh_token) {
    return { accessToken: record.access_token, tokenRecord: record };
  }

  const { clientId, clientSecret } = getGoogleDriveCredentials(requestOrigin);
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: record.refresh_token,
      grant_type: "refresh_token",
    }),
  });
  const data = await res.json();
  if (!res.ok || !data.access_token) {
    throw new Error(
      data.error_description || "Google Drive session expired. Please reconnect your Google Drive."
    );
  }

  const newAccessToken = String(data.access_token);
  const newExpiryMs = Date.now() + Number(data.expires_in || 3500) * 1000;

  await db.execute(
    `UPDATE meeting_gdrive_tokens SET access_token = ?, expiry_ms = ? WHERE account_user_id = ?`,
    [newAccessToken, newExpiryMs, accountUserId]
  );

  return {
    accessToken: newAccessToken,
    tokenRecord: { ...record, access_token: newAccessToken, expiry_ms: newExpiryMs },
  };
}

export async function ensureWetrooRecordingsFolder(
  accessToken: string,
  tokenRecord: GDriveTokenRecord
): Promise<string> {
  if (tokenRecord.folder_id) {
    // Verify cached folder still exists and isn't trashed
    const chk = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(tokenRecord.folder_id)}?fields=id,trashed`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (chk.ok) {
      const info = await chk.json();
      if (info?.id && !info.trashed) return String(info.id);
    }
  }

  // Search for existing "Wetroo Meet Recordings" folder
  const q = encodeURIComponent(
    "name = 'Wetroo Meet Recordings' and mimeType = 'application/vnd.google-apps.folder' and trashed = false"
  );
  const listRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&pageSize=1`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (listRes.ok) {
    const listData = await listRes.json();
    const existingId = listData?.files?.[0]?.id;
    if (existingId) {
      await db.execute(
        `UPDATE meeting_gdrive_tokens SET folder_id = ? WHERE account_user_id = ?`,
        [existingId, tokenRecord.account_user_id]
      );
      return String(existingId);
    }
  }

  // Create new folder
  const createRes = await fetch("https://www.googleapis.com/drive/v3/files?fields=id", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      name: "Wetroo Meet Recordings",
      mimeType: "application/vnd.google-apps.folder",
    }),
  });
  const createData = await createRes.json();
  if (!createRes.ok || !createData.id) {
    throw new Error(createData?.error?.message || "Could not create Wetroo Meet Recordings folder");
  }

  const folderId = String(createData.id);
  await db.execute(
    `UPDATE meeting_gdrive_tokens SET folder_id = ? WHERE account_user_id = ?`,
    [folderId, tokenRecord.account_user_id]
  );
  return folderId;
}

/** Find (or create) a child folder by name under a parent folder. */
export async function ensureChildFolder(
  accessToken: string,
  parentId: string,
  name: string
): Promise<string> {
  const safeName = name.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  const q = encodeURIComponent(
    `name = '${safeName}' and '${parentId}' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false`
  );
  const listRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&pageSize=1`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (listRes.ok) {
    const listData = await listRes.json();
    const existingId = listData?.files?.[0]?.id;
    if (existingId) return String(existingId);
  }

  const createRes = await fetch("https://www.googleapis.com/drive/v3/files?fields=id", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      name,
      mimeType: "application/vnd.google-apps.folder",
      parents: [parentId],
    }),
  });
  const createData = await createRes.json();
  if (!createRes.ok || !createData.id) {
    throw new Error(createData?.error?.message || `Could not create folder "${name}"`);
  }
  return String(createData.id);
}

/** Returns a YYYY-MM-DD string (validated) or today's date in Asia/Kolkata. */
export function normalizeRecordingDate(input?: string | null): string {
  if (input && /^\d{4}-\d{2}-\d{2}$/.test(input)) return input;
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export async function uploadRecordingToGoogleDrive(params: {
  accountUserId: number;
  fileName: string;
  mimeType: string;
  buffer: Buffer;
  requestOrigin?: string;
  /** YYYY-MM-DD — recordings are stored in "Wetroo Meet Recordings/<date>/" */
  dateFolder?: string;
}): Promise<{
  id: string;
  name: string;
  webViewLink: string;
  googleEmail: string | null;
  folderPath: string;
}> {
  const { accessToken, tokenRecord } = await getValidGDriveAccessToken(
    params.accountUserId,
    params.requestOrigin
  );
  const rootFolderId = await ensureWetrooRecordingsFolder(accessToken, tokenRecord);
  const dateFolder = normalizeRecordingDate(params.dateFolder);
  const folderId = await ensureChildFolder(accessToken, rootFolderId, dateFolder);
  const folderPath = `Wetroo Meet Recordings/${dateFolder}`;

  const boundary = `wetroo_meet_${crypto.randomBytes(12).toString("hex")}`;
  const metadata = JSON.stringify({
    name: params.fileName,
    parents: [folderId],
    mimeType: params.mimeType,
  });

  const preamble = Buffer.from(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n--${boundary}\r\nContent-Type: ${params.mimeType}\r\n\r\n`,
    "utf8"
  );
  const epilogue = Buffer.from(`\r\n--${boundary}--`, "utf8");
  const bodyBuffer = Buffer.concat([preamble, params.buffer, epilogue]);

  const uploadRes = await fetch(
    "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink,size",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": `multipart/related; boundary=${boundary}`,
        "Content-Length": String(bodyBuffer.length),
      },
      body: bodyBuffer,
    }
  );

  const uploadData = await uploadRes.json();
  if (!uploadRes.ok || !uploadData.id) {
    throw new Error(uploadData?.error?.message || "Failed to upload recording to Google Drive");
  }

  return {
    id: String(uploadData.id),
    name: String(uploadData.name || params.fileName),
    webViewLink:
      uploadData.webViewLink || `https://drive.google.com/file/d/${uploadData.id}/view`,
    googleEmail: tokenRecord.google_email,
    folderPath,
  };
}

/**
 * Start a Google Drive Resumable Upload session so the browser can PUT the
 * recording blob directly to Google Drive (bypasses Nginx/Next.js body limits).
 */
export async function createResumableUploadSession(params: {
  accountUserId: number;
  fileName: string;
  mimeType: string;
  fileSize: number;
  requestOrigin: string;
  dateFolder?: string;
}): Promise<{
  uploadUrl: string;
  fileName: string;
  folderPath: string;
  googleEmail: string | null;
}> {
  const { accessToken, tokenRecord } = await getValidGDriveAccessToken(
    params.accountUserId,
    params.requestOrigin
  );
  const rootFolderId = await ensureWetrooRecordingsFolder(accessToken, tokenRecord);
  const dateFolder = normalizeRecordingDate(params.dateFolder);
  const folderId = await ensureChildFolder(accessToken, rootFolderId, dateFolder);
  const folderPath = `Wetroo Meet Recordings/${dateFolder}`;

  const initRes = await fetch(
    "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,webViewLink,size",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json; charset=UTF-8",
        "X-Upload-Content-Type": params.mimeType,
        ...(params.fileSize > 0 ? { "X-Upload-Content-Length": String(params.fileSize) } : {}),
        Origin: params.requestOrigin,
      },
      body: JSON.stringify({
        name: params.fileName,
        parents: [folderId],
        mimeType: params.mimeType,
      }),
    }
  );

  const uploadUrl = initRes.headers.get("location");
  if (!initRes.ok || !uploadUrl) {
    let errMsg = "Could not start Google Drive upload session";
    try {
      const errData = await initRes.json();
      errMsg = errData?.error?.message || errMsg;
    } catch {}
    throw new Error(errMsg);
  }

  return {
    uploadUrl,
    fileName: params.fileName,
    folderPath,
    googleEmail: tokenRecord.google_email,
  };
}
