"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { normalizeMeetingId, getInitials } from "@/lib/utils";
import type { AuthUser } from "@/lib/auth";
import DriveMenuSection from "@/components/home/DriveMenuSection";

interface HomeHeaderProps {
  user: AuthUser | null;
  isAuthLoading: boolean;
  onOpenLogin: (contextMsg?: string) => void;
  onRequireUpgrade: (reason?: string) => void;
  onLogout: () => void;
  onOpenCreateLater: () => void;
  onStartInstant: () => void;
  onOpenInPersonNotes: () => void;
  onShowToast: (msg: string) => void;
}

export default function HomeHeader({
  user,
  isAuthLoading,
  onOpenLogin,
  onRequireUpgrade,
  onLogout,
  onOpenCreateLater,
  onStartInstant,
  onOpenInPersonNotes,
  onShowToast,
}: HomeHeaderProps) {
  const router = useRouter();
  const [codeInput, setCodeInput] = useState("");
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);

  // Validate code or meeting link (e.g. "rsa-vwjb-hce", "rsavwjbhce", or full link)
  const rawClean = codeInput.replace(/[^a-zA-Z0-9]/g, "");
  const isLink =
    codeInput.includes("mid=") ||
    codeInput.includes("/join") ||
    codeInput.includes("/meeting") ||
    codeInput.includes("meet.");
  const isValid =
    rawClean.length >= 9 || isLink || /^[a-z]{3}-[a-z]{4}-[a-z]{3}$/i.test(codeInput.trim());

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValid) return;
    const mid = normalizeMeetingId(codeInput);
    if (mid) {
      router.push(`/join?mid=${encodeURIComponent(mid)}`);
    }
  };

  const handleNewClick = () => {
    if (!user) {
      onOpenLogin("Sign in with your paid Wetroo account to create a new meeting.");
      return;
    }
    if (!user.isPaid) {
      onRequireUpgrade(user.paidReason || undefined);
      return;
    }
    setIsDropdownOpen((prev) => !prev);
  };

  return (
    <header className="gm-header">
      <Link className="gm-brand" href="/">
        <div className="gm-brand-logo">
          <img
            src="/img/wetroo-logo.png"
            alt="Wetroo Meet"
            width={36}
            height={36}
            style={{ objectFit: "contain", borderRadius: "8px" }}
          />
        </div>
        <span className="gm-brand-title">Wetroo Meet</span>
      </Link>

      <div className="gm-header-actions">
        {/* Code Input Box with Join Button */}
        <form onSubmit={handleJoin} className="gm-code-box">
          <svg className="gm-code-icon">
            <use href="#i-keyboard" />
          </svg>
          <input
            type="text"
            className="gm-code-input"
            placeholder="Enter a code or link"
            value={codeInput}
            onChange={(e) => setCodeInput(e.target.value)}
            autoComplete="off"
            spellCheck="false"
          />
          <button
            type="submit"
            className={`gm-btn-join ${isValid ? "active" : ""}`}
            disabled={!isValid}
          >
            Join
          </button>
        </form>

        {/* "+ New" Button with Auth & Paid Gate */}
        <div style={{ position: "relative" }}>
          <button type="button" className="gm-btn-new" onClick={handleNewClick}>
            <svg>
              <use href="#i-video-plus" />
            </svg>
            <span>New</span>
          </button>

          {isDropdownOpen && user?.isPaid && (
            <div className="gm-dropdown">
              <button
                type="button"
                className="gm-dropdown-item"
                onClick={() => {
                  setIsDropdownOpen(false);
                  onOpenCreateLater();
                }}
              >
                <svg>
                  <use href="#i-link" />
                </svg>
                <span>Create a meeting for later</span>
              </button>

              <button
                type="button"
                className="gm-dropdown-item"
                onClick={() => {
                  setIsDropdownOpen(false);
                  onStartInstant();
                }}
              >
                <svg>
                  <use href="#i-plus" />
                </svg>
                <span>Start an instant meeting</span>
              </button>
            </div>
          )}
        </div>

        {/* "In-person notes" Button */}
        <button type="button" className="gm-btn-notes" onClick={onOpenInPersonNotes}>
          <svg>
            <use href="#i-sparkle-mic" />
          </svg>
          <span>In-person notes</span>
        </button>

        {/* "API Docs" Swagger Button */}
        <Link
          href="/docs"
          className="gm-btn-notes"
          title="OpenAPI 3.0 & Swagger UI Documentation"
          style={{ textDecoration: "none" }}
        >
          <svg>
            <use href="#i-code" />
          </svg>
          <span>API Docs</span>
        </Link>

        {/* Wetroo Account / Sign In */}
        {!isAuthLoading && (
          <div style={{ position: "relative" }}>
            {user ? (
              <>
                <button
                  type="button"
                  className="gm-user-chip"
                  onClick={() => setIsUserMenuOpen((prev) => !prev)}
                  title={`${user.fullname} (${user.plan || "Free"})`}
                >
                  <span className="gm-user-avatar">{getInitials(user.fullname)}</span>
                  <span className="gm-user-name">{user.fullname}</span>
                  <span className={`gm-plan-badge ${user.isPaid ? "paid" : "free"}`}>
                    {user.isPaid ? user.plan || "Paid" : "Free"}
                  </span>
                </button>

                {isUserMenuOpen && (
                  <div className="gm-dropdown gm-user-dropdown">
                    <div className="gm-user-menu-head">
                      <b>{user.fullname}</b>
                      <span>{user.email || user.phone}</span>
                      <div className="gm-user-menu-plan">
                        Plan: <b>{user.plan || "Free"}</b>
                        {user.expiryDate ? ` · Valid till ${user.expiryDate}` : ""}
                      </div>
                    </div>
                    <DriveMenuSection isAuthenticated={Boolean(user)} onShowToast={onShowToast} />
                    {!user.isPaid && (
                      <button
                        type="button"
                        className="gm-dropdown-item"
                        onClick={() => {
                          setIsUserMenuOpen(false);
                          onRequireUpgrade(user.paidReason || undefined);
                        }}
                      >
                        <span>Upgrade to Paid Plan</span>
                      </button>
                    )}
                    <button
                      type="button"
                      className="gm-dropdown-item gm-dropdown-danger"
                      onClick={() => {
                        setIsUserMenuOpen(false);
                        onLogout();
                      }}
                    >
                      <span>Sign out</span>
                    </button>
                  </div>
                )}
              </>
            ) : (
              <button
                type="button"
                className="gm-btn-login"
                onClick={() => onOpenLogin()}
              >
                Sign in
              </button>
            )}
          </div>
        )}
      </div>
    </header>
  );
}
