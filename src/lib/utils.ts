export function formatMeetingId(mid: string): string {
  const clean = mid.replace(/\D/g, "");
  if (clean.length === 10) {
    return `${clean.slice(0, 3)} ${clean.slice(3, 6)} ${clean.slice(6)}`;
  }
  return mid;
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

export function formatTime(val?: string | null): string {
  if (!val) return "10:00 AM";
  const d = new Date(val.includes("T") || val.includes("-") ? val : `2000-01-01T${val}`);
  if (isNaN(d.getTime())) return val;
  let h = d.getHours();
  const m = d.getMinutes();
  const ampm = h >= 12 ? "PM" : "AM";
  h = h % 12;
  h = h ? h : 12;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")} ${ampm}`;
}

export function formatTimeAdd(val?: string | null, mins = 45): string {
  const d = new Date(val && (val.includes("T") || val.includes("-")) ? val : `2000-01-01T${val || "10:00:00"}`);
  if (isNaN(d.getTime())) return "10:45 AM";
  d.setMinutes(d.getMinutes() + mins);
  let h = d.getHours();
  const m = d.getMinutes();
  const ampm = h >= 12 ? "PM" : "AM";
  h = h % 12;
  h = h ? h : 12;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")} ${ampm}`;
}
