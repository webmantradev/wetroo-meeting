"use client";

import React, { useState } from "react";
import type { AuthUser } from "@/lib/auth";

interface LoginModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (user: AuthUser) => void;
  contextMessage?: string | null;
}

export default function LoginModal({
  isOpen,
  onClose,
  onSuccess,
  contextMessage,
}: LoginModalProps) {
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!identifier.trim() || !password) {
      setError("Please enter your Wetroo email or phone number and password.");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: identifier.trim(),
          password,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success || !data.user) {
        setError(data.error || "Invalid credentials. Please try again.");
        return;
      }

      if (typeof window !== "undefined") {
        localStorage.setItem("wetroo_name", data.user.fullname || "Host");
      }
      setIdentifier("");
      setPassword("");
      onSuccess(data.user);
    } catch {
      setError("Unable to connect to Wetroo authentication service.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="gm-modal-overlay" onClick={onClose}>
      <div
        className="gm-modal-card gm-auth-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          className="gm-modal-close"
          onClick={onClose}
          aria-label="Close login modal"
        >
          <svg width="18" height="18">
            <use href="#i-x" />
          </svg>
        </button>

        <div className="gm-auth-head">
          <img
            src="/img/wetroo-logo.png"
            alt="Wetroo"
            width={40}
            height={40}
            className="gm-auth-logo"
          />
          <div>
            <h3 className="gm-modal-title" style={{ margin: 0, paddingRight: 0 }}>
              Sign in with Wetroo
            </h3>
            <p className="gm-auth-tagline">
              Use your WetrooCRM account credentials
            </p>
          </div>
        </div>

        {contextMessage && (
          <div className="gm-auth-notice">
            <svg width="16" height="16" style={{ flexShrink: 0 }}>
              <use href="#i-shield-check" />
            </svg>
            <span>{contextMessage}</span>
          </div>
        )}

        {error && <div className="gm-auth-error">{error}</div>}

        <form onSubmit={handleSubmit} className="gm-auth-form">
          <div className="gm-auth-field">
            <label htmlFor="wetroo-login-id">Email or Phone Number</label>
            <input
              id="wetroo-login-id"
              type="text"
              className="gm-auth-input"
              placeholder="name@company.com or mobile number"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              autoFocus
              autoComplete="username"
              disabled={isSubmitting}
            />
          </div>

          <div className="gm-auth-field">
            <label htmlFor="wetroo-login-pass">Password</label>
            <div className="gm-auth-pass-wrap">
              <input
                id="wetroo-login-pass"
                type={showPassword ? "text" : "password"}
                className="gm-auth-input"
                placeholder="Enter your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                disabled={isSubmitting}
              />
              <button
                type="button"
                className="gm-auth-eye"
                onClick={() => setShowPassword((prev) => !prev)}
                tabIndex={-1}
              >
                {showPassword ? "Hide" : "Show"}
              </button>
            </div>
          </div>

          <button
            type="submit"
            className="gm-btn-new gm-auth-submit"
            disabled={isSubmitting}
          >
            {isSubmitting ? "Signing in…" : "Sign in to Wetroo Meet"}
          </button>
        </form>

        <p className="gm-auth-foot">
          Only active paid Wetroo plan accounts can host new meetings. Anyone with a meeting link can still join as a guest.
        </p>
      </div>
    </div>
  );
}
