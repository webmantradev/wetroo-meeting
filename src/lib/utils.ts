export function generateMeetingId(): string {
  const chars = "abcdefghijklmnopqrstuvwxyz";
  const pick = (len: number) => {
    let s = "";
    for (let i = 0; i < len; i++) {
      s += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return s;
  };
  return `${pick(3)}-${pick(4)}-${pick(3)}`;
}

export function normalizeMeetingId(val?: string | null): string {
  if (!val) return "";
  const s = String(val).trim().toLowerCase();

  // If full URL (e.g. https://meet.google.com/rsa-vwjb-hce or https://meet.wetroo.com/meeting/rsa-vwjb-hce or /join?mid=rsa-vwjb-hce)
  const match = s.match(/(?:mid=|\/meeting\/|\/join\?mid=|\/)([a-z0-9-]+)(?:\?|$)/i);
  const raw = match ? match[1].toLowerCase() : s;

  // Clean characters: letters and digits only
  const clean = raw.replace(/[^a-z0-9]/g, "");

  // If 10 lowercase letters: format as Google Meet 3-4-3 (xxx-yyyy-zzz)
  if (clean.length === 10 && /^[a-z]+$/.test(clean)) {
    return `${clean.slice(0, 3)}-${clean.slice(3, 7)}-${clean.slice(7)}`;
  }

  // If already standard 3-4-3 (xxx-yyyy-zzz)
  if (/^[a-z]{3}-[a-z]{4}-[a-z]{3}$/.test(raw)) {
    return raw;
  }

  // If legacy 10-digit number
  if (clean.length === 10 && /^\d+$/.test(clean)) {
    return clean;
  }

  return raw || clean;
}

export function formatMeetingId(mid?: string | null): string {
  if (!mid) return "";
  const s = String(mid).trim().toLowerCase();

  // Standard 3-4-3 format (Google Meet style)
  if (/^[a-z]{3}-[a-z]{4}-[a-z]{3}$/.test(s)) {
    return s;
  }

  const clean = s.replace(/[^a-z0-9]/g, "");
  // 10 letters -> xxx-yyyy-zzz
  if (clean.length === 10 && /^[a-z]+$/.test(clean)) {
    return `${clean.slice(0, 3)}-${clean.slice(3, 7)}-${clean.slice(7)}`;
  }

  // Legacy 10 digits -> xxx xxx xxxx
  if (clean.length === 10 && /^\d+$/.test(clean)) {
    return `${clean.slice(0, 3)} ${clean.slice(3, 6)} ${clean.slice(6)}`;
  }

  return s;
}

export function getInitials(name: string): string {
  if (!name) return "?";
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
    const inp = document.createElement("input");
    inp.value = text;
    document.body.appendChild(inp);
    inp.select();
    document.execCommand("copy");
    document.body.removeChild(inp);
    return true;
  } catch {
    return false;
  }
}

function parseUtcToDate(val?: string | Date | null, dateVal?: string | null): Date {
  if (!val) return new Date();
  if (val instanceof Date) return val;
  const s = String(val).trim();

  // If already full ISO with Z or offset (e.g. 2026-11-27T07:42:40Z or +00:00)
  if (s.endsWith("Z") || s.includes("+") || (s.includes("-") && s.length > 19)) {
    return new Date(s);
  }

  // ISO with T (e.g. 2026-11-27T07:42:40) -> treat as UTC
  if (s.includes("T")) {
    return new Date(`${s}Z`);
  }

  // MySQL DATETIME string: "YYYY-MM-DD HH:MM:SS" -> treat as UTC
  if (s.includes(" ") && s.includes("-")) {
    return new Date(`${s.replace(" ", "T")}Z`);
  }

  // Time-only string: "HH:MM:SS" or "HH:MM" -> combine with dateVal or today's UTC date
  if (/^\d{2}:\d{2}(:\d{2})?$/.test(s)) {
    const cleanDate = (dateVal && dateVal.includes("-")) ? dateVal.slice(0, 10) : new Date().toISOString().slice(0, 10);
    return new Date(`${cleanDate}T${s}Z`);
  }

  return new Date(s);
}

export function formatTime(val?: string | Date | null, dateVal?: string | null): string {
  if (!val) return "10:00 AM";
  const d = parseUtcToDate(val, dateVal);
  if (isNaN(d.getTime())) return String(val);
  return d.toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

export function formatTimeAdd(val?: string | Date | null, mins = 45, dateVal?: string | null): string {
  const d = parseUtcToDate(val, dateVal);
  if (isNaN(d.getTime())) return "10:45 AM";
  d.setMinutes(d.getMinutes() + mins);
  return d.toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}
