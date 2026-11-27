import { redirect } from "next/navigation";
import { normalizeMeetingId } from "@/lib/utils";

export default async function DirectMeetingPage({
  params,
  searchParams,
}: {
  params: Promise<{ mid: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { mid: rawMid } = await params;
  if (!rawMid || rawMid.includes(".")) {
    return null;
  }

  const mid = normalizeMeetingId(rawMid);
  const sp = await searchParams;
  const q = new URLSearchParams();
  q.set("mid", mid);

  for (const [key, val] of Object.entries(sp)) {
    if (key !== "mid" && typeof val === "string") {
      q.set(key, val);
    }
  }

  // If role=host and instant=1, jump straight to the meeting room
  if (sp.role === "host" && sp.instant === "1") {
    redirect(`/meeting/${encodeURIComponent(mid)}?${q.toString()}`);
  }

  // Otherwise, open the Join Lobby (matching Google Meet behavior)
  redirect(`/join?${q.toString()}`);
}
