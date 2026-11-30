"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { copyToClipboard } from "@/lib/utils";
import type { AuthUser } from "@/lib/auth";

interface CreateLaterModalProps {
  isOpen: boolean;
  user: AuthUser | null;
  onClose: () => void;
  onShowToast: (msg: string) => void;
  onAuthRequired: () => void;
  onPaidRequired: (reason?: string) => void;
}

export default function CreateLaterModal({
  isOpen,
  user,
  onClose,
  onShowToast,
  onAuthRequired,
  onPaidRequired,
}: CreateLaterModalProps) {
  const [meetingLink, setMeetingLink] = useState("");
  const [meetingId, setMeetingId] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setIsLoading(true);
    setErrorMsg(null);
    setMeetingLink("Generating meeting link…");
    setMeetingId("");

    fetch("/api/meetings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "create_later",
        title: "Scheduled meeting",
        host_name: user?.fullname || "Host",
      }),
    })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (res.status === 401 || data.code === "AUTH_REQUIRED") {
          onClose();
          onAuthRequired();
          return;
        }
        if (res.status === 403 || data.code === "PAID_REQUIRED") {
          onClose();
          onPaidRequired(data.error);
          return;
        }
        if (data.success && data.meeting_id) {
          const origin = typeof window !== "undefined" ? window.location.origin : "";
          const link = `${origin}/${data.meeting_id}`;
          setMeetingId(data.meeting_id);
          setMeetingLink(link);
        } else {
          setErrorMsg(data.error || "Could not create meeting link.");
        }
      })
      .catch(() => {
        setErrorMsg("Network error while creating meeting.");
      })
      .finally(() => setIsLoading(false));
  }, [isOpen, user, onClose, onAuthRequired, onPaidRequired]);

  if (!isOpen) return null;

  const handleCopy = async () => {
    if (!meetingLink || isLoading || !meetingId) return;
    await copyToClipboard(meetingLink);
    onShowToast("Meeting link copied to clipboard");
  };

  return (
    <div className="gm-modal-overlay" onClick={onClose}>
      <div className="gm-modal-card" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="gm-modal-close" onClick={onClose} aria-label="Close modal">
          <svg width="20" height="20">
            <use href="#i-x" />
          </svg>
        </button>
        <h3 className="gm-modal-title">Here&apos;s the link to your meeting</h3>
        <p className="gm-modal-sub">
          Copy this link and send it to people you want to meet with. Be sure to save it so you can
          use it later, too.
        </p>

        {errorMsg ? (
          <div className="gm-auth-error">{errorMsg}</div>
        ) : (
          <div className="gm-copy-box">
            <span className="gm-copy-text">{meetingLink}</span>
            <button type="button" className="gm-copy-btn" onClick={handleCopy} title="Copy link">
              <svg width="18" height="18">
                <use href="#i-copy" />
              </svg>
            </button>
          </div>
        )}

        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          {meetingId && (
            <Link
              href={`/meeting/${meetingId}?role=host&title=Scheduled+meeting&name=${encodeURIComponent(user?.fullname || "Host")}`}
              className="gm-btn-join-card"
              style={{ padding: "9px 22px" }}
            >
              Join now as Host
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
