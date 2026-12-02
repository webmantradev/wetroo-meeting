import crypto from "crypto";
import net from "net";
import tls from "tls";
import { db, ensureDatabaseSchema } from "@/lib/db";
import { normalizeMeetingId } from "@/lib/utils";

const DEFAULT_SMTP_HOST = "wetroo.com";
const DEFAULT_SMTP_PORT = 465;
const DEFAULT_SMTP_USER = "onboard@wetroo.com";
const DEFAULT_SMTP_PASS = "5H!,Jhef]-f,iVaI";
const DEFAULT_FROM_NAME = "Wetroo Meet";
const DEFAULT_FROM_EMAIL = "onboard@wetroo.com";

export function getSmtpConfig() {
  const host = (process.env.SMTP_HOST || DEFAULT_SMTP_HOST).trim();
  const port = Number(process.env.SMTP_PORT || DEFAULT_SMTP_PORT) || 465;
  const user = (process.env.SMTP_USER || DEFAULT_SMTP_USER).trim();
  const pass = process.env.SMTP_PASS ?? DEFAULT_SMTP_PASS;
  const fromName = (process.env.SMTP_FROM_NAME || DEFAULT_FROM_NAME).trim();
  const fromEmail = (process.env.SMTP_FROM_EMAIL || DEFAULT_FROM_EMAIL).trim();
  const secure = process.env.SMTP_SECURE
    ? process.env.SMTP_SECURE === "true"
    : port === 465;

  return { host, port, secure, user, pass, fromName, fromEmail };
}

interface SmtpAttachment {
  filename: string;
  content: string;
  contentType: string;
}

/**
 * Zero-dependency SMTP client using Node built-in `tls` / `net`.
 * Supports SMTPS (port 465) and STARTTLS (port 587) with AUTH LOGIN.
 */
async function sendSmtpMail(params: {
  to: string;
  subject: string;
  html: string;
  attachments?: SmtpAttachment[];
}): Promise<void> {
  const cfg = getSmtpConfig();

  const openSocket = (): Promise<net.Socket | tls.TLSSocket> =>
    new Promise((resolve, reject) => {
      const sock = cfg.secure
        ? tls.connect({
            host: cfg.host,
            port: cfg.port,
            servername: cfg.host,
            rejectUnauthorized: false,
          })
        : net.connect({ host: cfg.host, port: cfg.port });
      sock.setTimeout(25000, () => {
        sock.destroy(new Error("SMTP connection timed out"));
      });
      sock.once("error", reject);
      sock.once(cfg.secure ? "secureConnect" : "connect", () => {
        sock.removeListener("error", reject);
        resolve(sock);
      });
    });

  let socket = await openSocket();

  const readResponse = (s: net.Socket | tls.TLSSocket): Promise<{ code: number; text: string }> =>
    new Promise((resolve, reject) => {
      let buf = "";
      const onData = (chunk: Buffer) => {
        buf += chunk.toString("utf8");
        const lines = buf.split(/\r?\n/).filter(Boolean);
        const last = lines[lines.length - 1] || "";
        // Final SMTP response line has a space after the 3-digit code (e.g. "250 OK")
        if (/^\d{3} /.test(last)) {
          cleanup();
          resolve({ code: Number(last.slice(0, 3)), text: buf.trim() });
        }
      };
      const onErr = (err: Error) => {
        cleanup();
        reject(err);
      };
      const onClose = () => {
        cleanup();
        reject(new Error("SMTP connection closed unexpectedly"));
      };
      const cleanup = () => {
        s.removeListener("data", onData);
        s.removeListener("error", onErr);
        s.removeListener("close", onClose);
      };
      s.on("data", onData);
      s.once("error", onErr);
      s.once("close", onClose);
    });

  const cmd = async (line: string, expectedCodes: number[]) => {
    socket.write(`${line}\r\n`);
    const res = await readResponse(socket);
    if (!expectedCodes.includes(res.code)) {
      throw new Error(`SMTP error (${res.code}): ${res.text}`);
    }
    return res;
  };

  try {
    const greeting = await readResponse(socket);
    if (greeting.code !== 220) {
      throw new Error(`SMTP greeting error (${greeting.code}): ${greeting.text}`);
    }

    await cmd(`EHLO meet.wetroo.com`, [250]);

    if (!cfg.secure) {
      // Upgrade to STARTTLS on port 587
      await cmd(`STARTTLS`, [220]);
      socket = await new Promise<tls.TLSSocket>((resolve, reject) => {
        const tlsSock = tls.connect({
          socket,
          servername: cfg.host,
          rejectUnauthorized: false,
        });
        tlsSock.once("error", reject);
        tlsSock.once("secureConnect", () => {
          tlsSock.removeListener("error", reject);
          resolve(tlsSock);
        });
      });
      await cmd(`EHLO meet.wetroo.com`, [250]);
    }

    // AUTH LOGIN
    await cmd(`AUTH LOGIN`, [334]);
    await cmd(Buffer.from(cfg.user, "utf8").toString("base64"), [334]);
    await cmd(Buffer.from(cfg.pass, "utf8").toString("base64"), [235]);

    await cmd(`MAIL FROM:<${cfg.fromEmail}>`, [250]);
    await cmd(`RCPT TO:<${params.to}>`, [250, 251]);
    await cmd(`DATA`, [354]);

    // Build MIME message
    const boundary = `wetroo_mix_${crypto.randomBytes(10).toString("hex")}`;
    const encodedSubject = `=?UTF-8?B?${Buffer.from(params.subject, "utf8").toString("base64")}?=`;
    const dateHdr = new Date().toUTCString();
    const msgId = `<${crypto.randomBytes(12).toString("hex")}@meet.wetroo.com>`;
    const hasAttachments = Boolean(params.attachments && params.attachments.length > 0);

    const wrapBase64 = (b64: string) => b64.replace(/.{1,76}/g, "$&\r\n").trimEnd();
    const htmlB64 = wrapBase64(Buffer.from(params.html, "utf8").toString("base64"));

    const headers = [
      `From: "${cfg.fromName.replace(/"/g, "")}" <${cfg.fromEmail}>`,
      `To: <${params.to}>`,
      `Subject: ${encodedSubject}`,
      `Date: ${dateHdr}`,
      `Message-ID: ${msgId}`,
      `MIME-Version: 1.0`,
    ];

    let rawMessage = "";
    if (!hasAttachments) {
      headers.push(`Content-Type: text/html; charset="UTF-8"`);
      headers.push(`Content-Transfer-Encoding: base64`);
      rawMessage = `${headers.join("\r\n")}\r\n\r\n${htmlB64}`;
    } else {
      headers.push(`Content-Type: multipart/mixed; boundary="${boundary}"`);
      const parts: string[] = [
        `--${boundary}\r\nContent-Type: text/html; charset="UTF-8"\r\nContent-Transfer-Encoding: base64\r\n\r\n${htmlB64}`,
      ];
      for (const att of params.attachments || []) {
        const attB64 = wrapBase64(Buffer.from(att.content, "utf8").toString("base64"));
        const safeName = att.filename.replace(/["\r\n]/g, "");
        parts.push(
          `--${boundary}\r\nContent-Type: ${att.contentType}; name="${safeName}"\r\nContent-Disposition: attachment; filename="${safeName}"\r\nContent-Transfer-Encoding: base64\r\n\r\n${attB64}`
        );
      }
      rawMessage = `${headers.join("\r\n")}\r\n\r\n${parts.join("\r\n")}\r\n--${boundary}--`;
    }

    // Dot-stuff lines starting with "." per RFC 5321
    const stuffed = rawMessage.replace(/^\./gm, "..");
    socket.write(`${stuffed}\r\n.\r\n`);
    const dataRes = await readResponse(socket);
    if (dataRes.code !== 250) {
      throw new Error(`SMTP DATA rejected (${dataRes.code}): ${dataRes.text}`);
    }

    try {
      await cmd(`QUIT`, [221]);
    } catch {}
  } finally {
    try {
      socket.end();
      socket.destroy();
    } catch {}
  }
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function isValidEmail(email: string | null | undefined): email is string {
  if (!email) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

function formatDuration(secs: number): string {
  const total = Math.max(0, Math.round(secs || 0));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}h ${m}m ${s}s`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "";
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export interface RecapRecording {
  file_name: string;
  file_size: number;
  duration_seconds: number;
  gdrive_web_view_link: string | null;
  created_at?: string;
}

export interface RecapTranscriptLine {
  speaker_name: string;
  text: string;
  created_at?: string;
}

export interface RecapEmailData {
  recipientName: string;
  meetingId: string;
  meetingTitle: string;
  hostName: string;
  meetingDateLabel: string;
  participantNames: string[];
  recordings: RecapRecording[];
  aiSummary: string | null;
  keyPoints: string[];
  actionItems: string[];
  transcriptLines: RecapTranscriptLine[];
  fallbackTranscriptText: string | null;
}

export function buildMeetingRecapEmailHtml(data: RecapEmailData): string {
  const safeRecipient = escapeHtml(data.recipientName || "there");
  const safeTitle = escapeHtml(data.meetingTitle || "Wetroo Meeting");
  const safeHost = escapeHtml(data.hostName || "Host");
  const safeDate = escapeHtml(data.meetingDateLabel);
  const safeMid = escapeHtml(data.meetingId);
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL || "https://meet.wetroo.com").replace(/\/$/, "");

  const participantsBadges = data.participantNames
    .slice(0, 12)
    .map(
      (n) =>
        `<span style="display:inline-block;background:#F1F5F9;color:#334155;font-size:12px;font-weight:500;padding:4px 10px;border-radius:999px;margin:0 6px 6px 0;border:1px solid #E2E8F0;">${escapeHtml(n)}</span>`
    )
    .join("");

  // 1. Recording Cards
  const recordingsHtml =
    data.recordings.length > 0
      ? data.recordings
          .map((rec) => {
            const metaParts = [
              rec.duration_seconds ? `Duration: ${formatDuration(rec.duration_seconds)}` : "",
              rec.file_size ? formatBytes(rec.file_size) : "",
            ].filter(Boolean);
            const link = rec.gdrive_web_view_link || "";
            return `
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:12px;margin-bottom:12px;">
                <tr>
                  <td style="padding:16px 18px;">
                    <div style="font-size:14px;font-weight:600;color:#0F172A;word-break:break-word;">
                      &#127909;&nbsp; ${escapeHtml(rec.file_name)}
                    </div>
                    ${
                      metaParts.length > 0
                        ? `<div style="font-size:12px;color:#64748B;margin-top:4px;">${escapeHtml(metaParts.join(" · "))}</div>`
                        : ""
                    }
                    ${
                      link
                        ? `<div style="margin-top:14px;">
                            <a href="${escapeHtml(link)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;background:#6C2BD9;color:#FFFFFF;text-decoration:none;font-size:13px;font-weight:600;padding:10px 18px;border-radius:8px;">
                              Open Recording in Google Drive &rarr;
                            </a>
                          </div>`
                        : ""
                    }
                  </td>
                </tr>
              </table>`;
          })
          .join("")
      : `<div style="background:#F8FAFC;border:1px dashed #CBD5E1;border-radius:10px;padding:14px 16px;font-size:13px;color:#64748B;">
          No video/audio recording was saved for this meeting.
        </div>`;

  // 2. AI Summary / Key Points / Action Items
  const aiSummaryHtml =
    data.aiSummary || data.keyPoints.length > 0 || data.actionItems.length > 0
      ? `
        <tr>
          <td style="padding:0 28px 22px;">
            <div style="font-size:12px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#6C2BD9;margin-bottom:10px;">
              AI Meeting Summary
            </div>
            ${
              data.aiSummary
                ? `<div style="background:#FAF5FF;border:1px solid #E9D5FF;border-radius:12px;padding:16px 18px;font-size:13.5px;line-height:1.65;color:#1E293B;margin-bottom:14px;">
                    ${escapeHtml(data.aiSummary).replace(/\n/g, "<br/>")}
                  </div>`
                : ""
            }
            ${
              data.keyPoints.length > 0
                ? `<div style="margin-bottom:14px;">
                    <div style="font-size:13px;font-weight:600;color:#0F172A;margin-bottom:8px;">Key Takeaways</div>
                    <ul style="margin:0;padding-left:18px;color:#334155;font-size:13px;line-height:1.6;">
                      ${data.keyPoints
                        .map((pt) => `<li style="margin-bottom:4px;">${escapeHtml(pt)}</li>`)
                        .join("")}
                    </ul>
                  </div>`
                : ""
            }
            ${
              data.actionItems.length > 0
                ? `<div>
                    <div style="font-size:13px;font-weight:600;color:#0F172A;margin-bottom:8px;">Action Items</div>
                    <ul style="margin:0;padding-left:18px;color:#334155;font-size:13px;line-height:1.6;">
                      ${data.actionItems
                        .map((item) => `<li style="margin-bottom:4px;">&#9745;&nbsp;${escapeHtml(item)}</li>`)
                        .join("")}
                    </ul>
                  </div>`
                : ""
            }
          </td>
        </tr>`
      : "";

  // 3. Transcript Section
  const maxHtmlLines = 80;
  let transcriptHtml = "";
  if (data.transcriptLines.length > 0) {
    const shown = data.transcriptLines.slice(0, maxHtmlLines);
    const remaining = data.transcriptLines.length - shown.length;
    transcriptHtml = `
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:12px;">
        ${shown
          .map((line, idx) => {
            const borderTop = idx === 0 ? "" : "border-top:1px solid #E2E8F0;";
            return `
              <tr>
                <td style="padding:10px 16px;${borderTop}">
                  <div style="font-size:12px;font-weight:700;color:#4F46E5;margin-bottom:2px;">
                    ${escapeHtml(line.speaker_name || "Speaker")}
                  </div>
                  <div style="font-size:13px;line-height:1.55;color:#1E293B;">
                    ${escapeHtml(line.text)}
                  </div>
                </td>
              </tr>`;
          })
          .join("")}
        ${
          remaining > 0
            ? `<tr>
                <td style="padding:10px 16px;border-top:1px solid #E2E8F0;font-size:12px;color:#64748B;font-style:italic;">
                  + ${remaining} more lines — see the attached transcript .txt file for the complete conversation.
                </td>
              </tr>`
            : ""
        }
      </table>`;
  } else if (data.fallbackTranscriptText && data.fallbackTranscriptText.trim()) {
    const trimmed = data.fallbackTranscriptText.trim().slice(0, 6000);
    transcriptHtml = `
      <div style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:12px;padding:14px 16px;font-size:13px;line-height:1.6;color:#1E293B;white-space:pre-wrap;">${escapeHtml(trimmed)}</div>`;
  } else {
    transcriptHtml = `
      <div style="background:#F8FAFC;border:1px dashed #CBD5E1;border-radius:10px;padding:14px 16px;font-size:13px;color:#64748B;">
        No spoken transcript was recorded for this meeting. Turn on <b>AI Note Taker</b> during a meeting to include a full transcript automatically.
      </div>`;
  }

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Meeting Recap — ${safeTitle}</title>
</head>
<body style="margin:0;padding:0;background-color:#F1F5F9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0F172A;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#F1F5F9;padding:28px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="620" cellspacing="0" cellpadding="0" style="max-width:620px;width:100%;background:#FFFFFF;border-radius:16px;overflow:hidden;box-shadow:0 8px 30px rgba(15,23,42,0.08);border:1px solid #E2E8F0;">
          <!-- Header Banner -->
          <tr>
            <td style="background:linear-gradient(135deg,#4F46E5 0%,#7C3AED 100%);padding:28px 28px 26px;color:#FFFFFF;">
              <div style="display:inline-block;background:rgba(255,255,255,0.18);color:#FFFFFF;font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;padding:4px 10px;border-radius:999px;margin-bottom:12px;">
                Wetroo Meet &middot; Meeting Recap
              </div>
              <h1 style="margin:0 0 8px;font-size:22px;line-height:1.3;font-weight:700;color:#FFFFFF;">
                ${safeTitle}
              </h1>
              <div style="font-size:13px;color:rgba(255,255,255,0.88);line-height:1.5;">
                ${safeDate} &nbsp;&bull;&nbsp; Hosted by <b>${safeHost}</b> &nbsp;&bull;&nbsp; ID: ${safeMid}
              </div>
            </td>
          </tr>

          <!-- Greeting -->
          <tr>
            <td style="padding:24px 28px 16px;">
              <p style="margin:0 0 12px;font-size:14.5px;line-height:1.6;color:#1E293B;">
                Hi <b>${safeRecipient}</b>,
              </p>
              <p style="margin:0;font-size:14px;line-height:1.6;color:#475569;">
                Your meeting has ended. Here is your complete recap with the saved Google Drive recording and meeting transcript.
              </p>
            </td>
          </tr>

          ${
            participantsBadges
              ? `<tr>
                  <td style="padding:0 28px 20px;">
                    <div style="font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#64748B;margin-bottom:8px;">
                      Participants (${data.participantNames.length})
                    </div>
                    <div>${participantsBadges}</div>
                  </td>
                </tr>`
              : ""
          }

          <!-- Recording Section -->
          <tr>
            <td style="padding:0 28px 22px;">
              <div style="font-size:12px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#6C2BD9;margin-bottom:10px;">
                Meeting Recording
              </div>
              ${recordingsHtml}
            </td>
          </tr>

          ${aiSummaryHtml}

          <!-- Transcript Section -->
          <tr>
            <td style="padding:0 28px 26px;">
              <div style="font-size:12px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#6C2BD9;margin-bottom:10px;">
                Meeting Transcript
              </div>
              ${transcriptHtml}
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="background:#F8FAFC;border-top:1px solid #E2E8F0;padding:18px 28px;text-align:center;">
              <div style="font-size:12px;color:#64748B;line-height:1.5;">
                Sent automatically by <a href="${escapeHtml(appUrl)}" style="color:#6C2BD9;text-decoration:none;font-weight:600;">Wetroo Meet</a>
              </div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export async function sendMeetingRecapEmails(
  rawMeetingId: string,
  options?: { force?: boolean; extraEmails?: Array<{ email: string; name?: string }> }
): Promise<{
  success: boolean;
  meetingId: string;
  sentCount: number;
  skippedCount: number;
  failedCount: number;
  recipients: Array<{ email: string; status: string; error?: string }>;
}> {
  await ensureDatabaseSchema();
  const mid = normalizeMeetingId(rawMeetingId);
  if (!mid) {
    return {
      success: false,
      meetingId: "",
      sentCount: 0,
      skippedCount: 0,
      failedCount: 0,
      recipients: [],
    };
  }

  // 1. Load meeting details
  const [meetingRows]: any = await db.execute(
    `SELECT meeting_id, title, host_name, account_user_id, created_at
     FROM meetings
     WHERE meeting_id = ? OR REPLACE(meeting_id, '-', '') = REPLACE(?, '-', '')
     LIMIT 1`,
    [mid, mid]
  );
  const meeting = meetingRows?.[0] || null;
  const meetingTitle = String(meeting?.title || "Wetroo Meeting").trim();
  const hostName = String(meeting?.host_name || "Host").trim();

  // 2. Load recordings
  const [recRows]: any = await db.execute(
    `SELECT file_name, file_size, duration_seconds, gdrive_web_view_link, google_email, created_at
     FROM meeting_recordings
     WHERE meeting_id = ? OR REPLACE(meeting_id, '-', '') = REPLACE(?, '-', '')
     ORDER BY id DESC
     LIMIT 10`,
    [mid, mid]
  );
  const recordings: RecapRecording[] = (recRows || []).map((r: any) => ({
    file_name: String(r.file_name || "Recording.webm"),
    file_size: Number(r.file_size || 0),
    duration_seconds: Number(r.duration_seconds || 0),
    gdrive_web_view_link: r.gdrive_web_view_link ? String(r.gdrive_web_view_link) : null,
    created_at: r.created_at ? String(r.created_at) : undefined,
  }));

  // 3. Load AI notes & transcript segments
  const [aiRows]: any = await db.execute(
    `SELECT summary, key_points_json, action_items_json, full_transcript
     FROM meeting_ai_notes
     WHERE meeting_id = ? OR REPLACE(meeting_id, '-', '') = REPLACE(?, '-', '')
     ORDER BY id DESC
     LIMIT 1`,
    [mid, mid]
  );
  const aiRow = aiRows?.[0] || null;
  let keyPoints: string[] = [];
  let actionItems: string[] = [];
  try {
    if (aiRow?.key_points_json) keyPoints = JSON.parse(aiRow.key_points_json);
  } catch {}
  try {
    if (aiRow?.action_items_json) actionItems = JSON.parse(aiRow.action_items_json);
  } catch {}

  const [txRows]: any = await db.execute(
    `SELECT speaker_name, text, created_at
     FROM meeting_transcripts
     WHERE meeting_id = ? OR REPLACE(meeting_id, '-', '') = REPLACE(?, '-', '')
     ORDER BY id ASC
     LIMIT 500`,
    [mid, mid]
  );
  const transcriptLines: RecapTranscriptLine[] = (txRows || [])
    .map((t: any) => ({
      speaker_name: String(t.speaker_name || "Speaker").trim(),
      text: String(t.text || "").trim(),
      created_at: t.created_at ? String(t.created_at) : undefined,
    }))
    .filter((t: RecapTranscriptLine) => t.text.length > 0);

  // 4. Collect all participants & their emails
  const [partRows]: any = await db.execute(
    `SELECT name, email, role
     FROM participants
     WHERE meeting_id = ? OR REPLACE(meeting_id, '-', '') = REPLACE(?, '-', '')
     ORDER BY (role = 'host') DESC, joined_at ASC`,
    [mid, mid]
  );

  const participantNamesSet = new Set<string>();
  const recipientMap = new Map<string, string>(); // normalized email -> display name

  for (const p of partRows || []) {
    const pName = String(p.name || "").trim();
    if (pName) participantNamesSet.add(pName);
    if (isValidEmail(p.email)) {
      const key = p.email.trim().toLowerCase();
      if (!recipientMap.has(key)) recipientMap.set(key, pName || "Participant");
    }
  }

  // Also include the meeting host's Wetroo account email
  if (meeting?.account_user_id) {
    try {
      const [uRows]: any = await db.execute(
        `SELECT fullname, email FROM users WHERE id = ? LIMIT 1`,
        [meeting.account_user_id]
      );
      const u = uRows?.[0];
      if (u && isValidEmail(u.email)) {
        const key = String(u.email).trim().toLowerCase();
        if (!recipientMap.has(key)) {
          recipientMap.set(key, String(u.fullname || hostName || "Host").trim());
        }
        if (u.fullname) participantNamesSet.add(String(u.fullname).trim());
      }
    } catch {}
  }

  // Include any extra emails explicitly supplied
  for (const extra of options?.extraEmails || []) {
    if (isValidEmail(extra.email)) {
      const key = extra.email.trim().toLowerCase();
      if (!recipientMap.has(key)) recipientMap.set(key, extra.name?.trim() || "Participant");
    }
  }

  // Fallback: if still no recipients, use google_email on the recording if present
  if (recipientMap.size === 0) {
    for (const r of recRows || []) {
      if (isValidEmail(r.google_email)) {
        recipientMap.set(String(r.google_email).trim().toLowerCase(), hostName || "Host");
        break;
      }
    }
  }

  if (recipientMap.size === 0) {
    return {
      success: true,
      meetingId: mid,
      sentCount: 0,
      skippedCount: 0,
      failedCount: 0,
      recipients: [],
    };
  }

  // Check already-sent recipients for deduplication
  const alreadySent = new Set<string>();
  if (!options?.force) {
    const [sentRows]: any = await db.execute(
      `SELECT recipient_email FROM meeting_recap_emails WHERE meeting_id = ? AND status = 'sent'`,
      [mid]
    );
    for (const s of sentRows || []) {
      if (s.recipient_email) alreadySent.add(String(s.recipient_email).trim().toLowerCase());
    }
  }

  const meetingDateLabel = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(meeting?.created_at ? new Date(meeting.created_at) : new Date());

  // Build plain-text transcript attachment if transcript exists
  const fullTranscriptPlain =
    transcriptLines.length > 0
      ? transcriptLines.map((l) => `${l.speaker_name}: ${l.text}`).join("\n")
      : String(aiRow?.full_transcript || "").trim();

  const attachments = fullTranscriptPlain
    ? [
        {
          filename: `transcript_${mid}.txt`,
          content: `Meeting: ${meetingTitle}\nDate: ${meetingDateLabel}\nMeeting ID: ${mid}\n\n${fullTranscriptPlain}\n`,
          contentType: "text/plain; charset=utf-8",
        },
      ]
    : [];

  const participantNames = Array.from(participantNamesSet);

  let sentCount = 0;
  let skippedCount = 0;
  let failedCount = 0;
  const recipients: Array<{ email: string; status: string; error?: string }> = [];

  for (const [email, name] of recipientMap.entries()) {
    if (alreadySent.has(email)) {
      skippedCount++;
      recipients.push({ email, status: "skipped" });
      continue;
    }

    const html = buildMeetingRecapEmailHtml({
      recipientName: name,
      meetingId: mid,
      meetingTitle,
      hostName,
      meetingDateLabel,
      participantNames,
      recordings,
      aiSummary: aiRow?.summary ? String(aiRow.summary) : null,
      keyPoints: Array.isArray(keyPoints) ? keyPoints : [],
      actionItems: Array.isArray(actionItems) ? actionItems : [],
      transcriptLines,
      fallbackTranscriptText: aiRow?.full_transcript ? String(aiRow.full_transcript) : null,
    });

    try {
      await sendSmtpMail({
        to: email,
        subject: `Meeting Recap: ${meetingTitle}`,
        html,
        attachments,
      });

      await db.execute(
        `INSERT INTO meeting_recap_emails (meeting_id, recipient_email, recipient_name, status, error_message, sent_at)
         VALUES (?, ?, ?, 'sent', NULL, NOW())
         ON DUPLICATE KEY UPDATE status = 'sent', error_message = NULL, sent_at = NOW()`,
        [mid, email, name]
      );

      sentCount++;
      recipients.push({ email, status: "sent" });
    } catch (err: any) {
      const errMsg = err?.message || "SMTP send failed";
      console.error(`Recap email failed for ${email}:`, errMsg);
      await db.execute(
        `INSERT INTO meeting_recap_emails (meeting_id, recipient_email, recipient_name, status, error_message, sent_at)
         VALUES (?, ?, ?, 'failed', ?, NOW())
         ON DUPLICATE KEY UPDATE status = 'failed', error_message = VALUES(error_message), sent_at = NOW()`,
        [mid, email, name, errMsg]
      );
      failedCount++;
      recipients.push({ email, status: "failed", error: errMsg });
    }
  }

  return {
    success: failedCount === 0,
    meetingId: mid,
    sentCount,
    skippedCount,
    failedCount,
    recipients,
  };
}
