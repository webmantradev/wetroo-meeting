"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { copyToClipboard } from "@/lib/utils";

interface CreateLaterModalProps {
  isOpen: boolean;
  onClose: () => void;
  onShowToast: (msg: string) => void;
}

export default function CreateLaterModal({ isOpen, onClose, onShowToast }: CreateLaterModalProps) {
  const [meetingLink, setMeetingLink] = useState("");
  const [meetingId, setMeetingId] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setIsLoading(true);
    setMeetingLink("Generating meeting link…");

    fetch("/api/meetings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "create_later", title: "Scheduled meeting", host_name: "Host" }),
    })
      .then((res) => res.json())
      .then((res) => {
        if (res.success && res.meeting_id) {
          const origin = typeof window !== "undefined" ? window.location.origin : "";
          const link = `${origin}/join?mid=${res.meeting_id}`;
          setMeetingId(res.meeting_id);
          setMeetingLink(link);
        }
      })
      .catch(() => {
        const fallbackMid = String(Math.floor(1000000000 + Math.random() * 9000000000));
        const origin = typeof window !== "undefined" ? window.location.origin : "";
        setMeetingId(fallbackMid);
        setMeetingLink(`${origin}/join?mid=${fallbackMid}`);
      })
      .finally(() => setIsLoading(false));
  }, [isOpen]);

  if (!isOpen) return null;

  const handleCopy = async () => {
    if (!meetingLink || isLoading) return;
    await copyToClipboard(meetingLink);
    onShowToast("Meeting link copied to clipboard");
  };

  return (
    <div className="gm-modal-overlay">
      <div className="gm-modal-card">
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

        <div className="gm-copy-box">
          <span className="gm-copy-text">{meetingLink}</span>
          <button type="button" className="gm-copy-btn" onClick={handleCopy} title="Copy link">
            <svg width="18" height="18">
              <use href="#i-copy" />
            </svg>
          </button>
        </div>

        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <Link
            href={`/meeting/${meetingId}?role=host&title=Scheduled+meeting`}
            className="gm-btn-join-card"
            style={{ padding: "9px 22px" }}
          >
            Join now as Host
          </Link>
        </div>
      </div>
    </div>
  );
}
