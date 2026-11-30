"use client";

import React from "react";
import type { AuthUser } from "@/lib/auth";

interface UpgradePlanModalProps {
  isOpen: boolean;
  user: AuthUser | null;
  reason?: string | null;
  onClose: () => void;
}

export default function UpgradePlanModal({
  isOpen,
  user,
  reason,
  onClose,
}: UpgradePlanModalProps) {
  if (!isOpen) return null;

  return (
    <div className="gm-modal-overlay" onClick={onClose}>
      <div className="gm-modal-card" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          className="gm-modal-close"
          onClick={onClose}
          aria-label="Close upgrade modal"
        >
          <svg width="18" height="18">
            <use href="#i-x" />
          </svg>
        </button>

        <div className="gm-auth-head" style={{ marginBottom: 14 }}>
          <div className="gm-safety-shield">
            <svg width="20" height="20">
              <use href="#i-shield-check" />
            </svg>
          </div>
          <div>
            <h3 className="gm-modal-title" style={{ margin: 0, paddingRight: 0 }}>
              Paid Plan Required
            </h3>
            <p className="gm-auth-tagline">
              Current plan: <b>{user?.plan || "Free"}</b>
            </p>
          </div>
        </div>

        <p className="gm-modal-sub" style={{ marginBottom: 18 }}>
          {reason ||
            user?.paidReason ||
            "Only paid Wetroo plan users can create and host new meetings. Upgrade your Wetroo account to unlock instant & scheduled meetings."}
        </p>

        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
          <button type="button" className="gm-safety-btn" onClick={onClose}>
            Close
          </button>
          <a
            href="https://app.wetroo.com/packages"
            target="_blank"
            rel="noopener noreferrer"
            className="gm-btn-join-card"
          >
            Upgrade on Wetroo
          </a>
        </div>
      </div>
    </div>
  );
}
