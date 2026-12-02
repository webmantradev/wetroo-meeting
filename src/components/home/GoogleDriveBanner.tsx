"use client";

import React, { useState, useEffect, useCallback } from "react";

interface GoogleDriveBannerProps {
  isAuthenticated: boolean;
  onShowToast: (msg: string) => void;
}

export default function GoogleDriveBanner({
  isAuthenticated,
  onShowToast,
}: GoogleDriveBannerProps) {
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
          payload.email
            ? `Google Drive connected (${payload.email})`
            : "Google Drive connected"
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
    if (!popup) {
      window.open(url, "_blank", "noopener,noreferrer");
    }
  };

  const handleDisconnect = async () => {
    setDisconnecting(true);
    try {
      const res = await fetch("/api/gdrive/disconnect", { method: "POST" });
      const data = await res.json();
      if (data.success) {
        setConnected(false);
        setEmail(null);
        onShowToast("Google Drive disconnected");
      }
    } catch {
      onShowToast("Could not disconnect Google Drive");
    } finally {
      setDisconnecting(false);
    }
  };

  return (
    <div
      className="gm-safety-banner"
      style={{
        background: "#FFFFFF",
        border: `1px solid ${connected ? "#BBF7D0" : "#E8E7EC"}`,
        marginBottom: 16,
      }}
    >
      <div className="gm-safety-left">
        <div
          className="gm-safety-shield"
          style={{
            background: connected
              ? "linear-gradient(135deg, #10B981 0%, #059669 100%)"
              : "linear-gradient(135deg, #7539FF 0%, #5B21B6 100%)",
          }}
        >
          <svg
            width="19"
            height="19"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M12 2L2 19h20L12 2z" />
            <path d="M7 19l5-8.5L17 19" />
          </svg>
        </div>

        <div className="gm-safety-text">
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <b style={{ display: "inline" }}>Google Drive Recordings</b>
            <span
              className={`gm-status-pill ${connected ? "gm-status-active" : "gm-status-waiting"}`}
            >
              {loading ? "Checking…" : connected ? "Connected" : "Not Connected"}
            </span>
          </div>
          <span>
            {connected
              ? `Connected to ${email || "your Google Drive"} — recordings save automatically to "Wetroo Meet Recordings".`
              : "Connect your Google Drive account to automatically save meeting recordings."}
          </span>
        </div>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
        <button
          type="button"
          className={connected ? "gm-safety-btn" : "gm-btn-join-card"}
          onClick={handleConnectOrChange}
          disabled={loading}
        >
          {connected ? "Change Account" : "Connect Google Drive"}
        </button>

        {connected && (
          <button
            type="button"
            className="gm-safety-btn"
            style={{
              color: "#DC2626",
              borderColor: "#FECACA",
              background: "#FEF2F2",
            }}
            onClick={handleDisconnect}
            disabled={disconnecting}
          >
            {disconnecting ? "Disconnecting…" : "Disconnect"}
          </button>
        )}
      </div>
    </div>
  );
}
