export type TranscriptTag = "decision" | "action" | "question";

export interface StructuredActionItem {
  text: string;
  owner?: string;
  due?: string;
  done: boolean;
}

export interface SentimentBreakdown {
  pos: number;
  neu: number;
  neg: number;
}

export function safeJsonParse<T>(raw: unknown, fallback: T): T {
  if (raw == null) return fallback;
  if (typeof raw !== "string") return raw as T;
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    return fallback;
  }
}

export function normalizeActionItems(raw: unknown): StructuredActionItem[] {
  const parsed = safeJsonParse<unknown[]>(raw, []);
  if (!Array.isArray(parsed)) return [];
  const out: StructuredActionItem[] = [];
  for (const item of parsed) {
    if (typeof item === "string") {
      const clean = item.trim();
      if (!clean) continue;
      const colonIdx = clean.indexOf(":");
      if (colonIdx > 1 && colonIdx < 36) {
        out.push({
          owner: clean.slice(0, colonIdx).trim(),
          text: clean.slice(colonIdx + 1).trim() || clean,
          done: false,
        });
      } else {
        out.push({ text: clean, done: false });
      }
    } else if (item && typeof item === "object") {
      const obj = item as Record<string, unknown>;
      const text = String(obj.text || obj.task || obj.title || "").trim();
      if (!text) continue;
      out.push({
        text,
        owner: obj.owner ? String(obj.owner).trim() : undefined,
        due: obj.due ? String(obj.due).trim() : undefined,
        done: Boolean(obj.done),
      });
    }
  }
  return out;
}

export function actionItemsToStrings(items: StructuredActionItem[]): string[] {
  return items.map((it) => {
    const prefix = it.owner ? `${it.owner}: ` : "";
    const suffix = it.due ? ` (due ${it.due})` : "";
    return `${prefix}${it.text}${suffix}`;
  });
}

export function normalizeSentiment(raw: unknown): SentimentBreakdown | null {
  const obj = safeJsonParse<Record<string, unknown> | null>(raw, null);
  if (!obj || typeof obj !== "object") return null;
  const pos = Math.max(0, Math.round(Number(obj.pos ?? obj.positive ?? 0)));
  const neu = Math.max(0, Math.round(Number(obj.neu ?? obj.neutral ?? 0)));
  const neg = Math.max(0, Math.round(Number(obj.neg ?? obj.negative ?? obj.concern ?? 0)));
  const sum = pos + neu + neg;
  if (sum <= 0) return null;
  const p = Math.round((pos / sum) * 100);
  const n = Math.round((neg / sum) * 100);
  const u = Math.max(0, 100 - p - n);
  return { pos: p, neu: u, neg: n };
}

const QUESTION_RE = /(\?\s*$|^(what|when|where|who|why|how|can we|could we|should we|is it|are we|do we|does it|will we)\b)/i;
const DECISION_RE = /\b(decided|agreed|approved|confirmed|let'?s commit|let'?s move|let'?s make|let'?s keep|let'?s propose|finalized|locked|freeze on|we will go with|settled on)\b/i;
const ACTION_RE = /\b(i'?ll|we'?ll|will send|will share|will update|will ship|will own|will fix|will publish|will email|please own|can you|action item|follow[\s-]?up|by tomorrow|by friday|by monday|by \d{1,2}(st|nd|rd|th)?|deadline|todo|to-do)\b/i;

export function detectTranscriptTag(text: string): TranscriptTag | null {
  const s = String(text || "").trim();
  if (!s) return null;
  if (QUESTION_RE.test(s)) return "question";
  if (DECISION_RE.test(s)) return "decision";
  if (ACTION_RE.test(s)) return "action";
  return null;
}

export function normalizeTranscriptTag(raw: unknown, text?: string): TranscriptTag | null {
  const val = String(raw || "").trim().toLowerCase();
  if (val === "decision" || val === "action" || val === "question") return val;
  return text ? detectTranscriptTag(text) : null;
}

export function estimateFallbackSentiment(lines: string[]): SentimentBreakdown | null {
  if (!lines.length) return null;
  const posRe = /\b(great|good|perfect|thanks|thank you|sounds good|agreed|approved|works|like|happy|confirmed|yes)\b/i;
  const negRe = /\b(bug|issue|problem|blocked|worries|concern|slip|delay|failed|error|regretted|missing|late|risk)\b/i;
  let pos = 0;
  let neg = 0;
  let neu = 0;
  for (const line of lines) {
    const hasPos = posRe.test(line);
    const hasNeg = negRe.test(line);
    if (hasNeg && !hasPos) neg++;
    else if (hasPos && !hasNeg) pos++;
    else neu++;
  }
  return normalizeSentiment({ pos, neu, neg });
}

export function countWords(text: string): number {
  const trimmed = String(text || "").trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}
