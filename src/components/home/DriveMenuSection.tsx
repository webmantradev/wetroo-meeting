"use client";

import React, { useState, useEffect, useCallback } from "react";

interface DriveMenuSectionProps {
  isAuthenticated: boolean;
  onShowToast: (msg: string) => void;
}

/**
 * Google Drive connection block shown inside the account dropdown.
 * - Connected (via Meet or Wetroo CRM asset library): email + Change / Disconnect
 * - Not connected: "Connect Google Drive"
 */
export default function DriveMenuSection({ isAuthenticated, onShowToast }: DriveMenuSectionProps) {
  const [loading, setLoading] = useState(true);
  const [connected, setConnected] = useState(false);
  const [email, setEmail] = useState<string | null>(null);
  const [disconnecting, setDisconnecting] = useState(false);

  const loadStatus = useCallback(async () => {
    if (!isAuthenticated) {
      setConnected(false);
      setEmail(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/gdrive/status", { cache: "no-store" });
      const data = await res.json();
      setConnected(Boolean(data.connected));
      setEmail(data.email || null);
    } catch {
      setConnected(false);
      setEmail(null);
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const handleMsg = (event: MessageEvent) => {
      const payload = event.data;
      if (!payload || typeof payload !== "object") return;
      if (payload.type === "wetroo_gdrive_connected") {
        loadStatus();
        onShowToast(
          payload.email ? `Google Drive connected (${payload.email})` : "Google Drive connected"
        );
      } else if (payload.type === "wetroo_gdrive_error") {
        onShowToast(payload.error || "Google Drive connection failed");
      }
    };
    window.addEventListener("message", handleMsg);
    return () => window.removeEventListener("message", handleMsg);
  }, [loadStatus, onShowToast]);

  if (!isAuthenticated) return null;

  const handleConnectOrChange = () => {
    if (typeof window === "undefined") return;
    const width = 520;
    const height = 640;
    const left = window.screenX + Math.max(0, (window.outerWidth - width) / 2);
    const top = window.screenY + Math.max(0, (window.outerHeight - height) / 2);
    const url = `/api/gdrive/auth?popup=1&returnTo=${encodeURIComponent("/")}`;
    const popup = window.open(
      url,
      "wetroo_gdrive_oauth",
      `width=${width},height=${height},left=${left},top=${top},resizable=yes,scrollbars=yes`
    );
    if (!popup) window.open(url, "_blank", "noopener,noreferrer");
  };

  const handleDisconnect = async () => {
    if (!window.confirm("Disconnect Google Drive? This also disconnects it in the Wetroo CRM Media Library.")) {
      return;
    }
    setDisconnecting(true);
    try {
      const res = await fetch("/api/gdrive/disconnect", { method: "POST" });
      const data = await res.json();
      if (data.success) {
        setConnected(false);
        setEmail(null);
        onShowToast("Google Drive disconnected");
      } else {
        onShowToast(data.error || "Could not disconnect Google Drive");
      }
    } catch {
      onShowToast("Could not disconnect Google Drive");
    } finally {
      setDisconnecting(false);
    }
  };

  return (
    <div className="gm-drive-section" onClick={(e) => e.stopPropagation()}>
      <div className="gm-drive-head">
        <svg viewBox="0 0 87.3 78" width="18" height="16" aria-hidden="true">
          <path d="m6.6 66.85 3.85 6.65c.8 1.4 1.95 2.5 3.3 3.3l13.75-23.8h-27.5c0 1.55.4 3.1 1.2 4.5z" fill="#0066da" />
          <path d="m43.65 25-13.75-23.8c-1.35.8-2.5 1.9-3.3 3.3l-25.4 44a9.06 9.06 0 0 0 -1.2 4.5h27.5z" fill="#00ac47" />
          <path d="m73.55 76.8c1.35-.8 2.5-1.9 3.3-3.3l1.6-2.75 7.65-13.25c.8-1.4 1.2-2.95 1.2-4.5h-27.502l5.852 11.5z" fill="#ea4335" />
          <path d="m43.65 25 13.75-23.8c-1.35-.8-2.9-1.2-4.5-1.2h-18.5c-1.6 0-3.15.45-4.5 1.2z" fill="#00832d" />
          <path d="m59.8 53h-32.3l-13.75 23.8c1.35.8 2.9 1.2 4.5 1.2h50.8c1.6 0 3.15-.45 4.5-1.2z" fill="#2684fc" />
          <path d="m73.4 26.5-12.7-22c-.8-1.4-1.95-2.5-3.3-3.3l-13.75 23.8 16.15 28h27.45c0-1.55-.4-3.1-1.2-4.5z" fill="#ffba00" />
        </svg>
        <span className="gm-drive-title">Google Drive</span>
        {!loading && (
          <span className={`gm-drive-pill ${connected ? "on" : "off"}`}>
            {connected ? "Connected" : "Not connected"}
          </span>
        )}
      </div>

      {loading ? (
        <div className="gm-drive-sub">Checking connection…</div>
      ) : connected ? (
        <>
          <div className="gm-drive-sub" title={email || undefined}>
            {email || "Connected Google account"}
          </div>
          <div className="gm-drive-hint">Recordings save to Wetroo Meet Recordings/YYYY-MM-DD</div>
          <div className="gm-drive-actions">
            <button type="button" className="gm-drive-btn" onClick={handleConnectOrChange}>
              Change account
            </button>
            <button
              type="button"
              className="gm-drive-btn danger"
              onClick={handleDisconnect}
              disabled={disconnecting}
            >
              {disconnecting ? "Disconnecting…" : "Disconnect"}
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="gm-drive-hint">Connect to auto-save meeting recordings, date-wise.</div>
          <div className="gm-drive-actions">
            <button type="button" className="gm-drive-btn primary" onClick={handleConnectOrChange}>
              Connect Google Drive
            </button>
          </div>
        </>
      )}
    </div>
  );
}
