"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

interface HomeHeaderProps {
  onOpenCreateLater: () => void;
  onOpenInPersonNotes: () => void;
}

export default function HomeHeader({ onOpenCreateLater, onOpenInPersonNotes }: HomeHeaderProps) {
  const router = useRouter();
  const [codeInput, setCodeInput] = useState("");
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);

  // Validate code or meeting link
  const rawClean = codeInput.replace(/\D/g, "");
  const isLink =
    codeInput.includes("mid=") || codeInput.includes("/join") || codeInput.includes("/meeting");
  const isValid = rawClean.length >= 9 || isLink;

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValid) return;
    const match = codeInput.match(/mid=([0-9a-zA-Z]+)/);
    const mid = match ? match[1] : rawClean;
    if (mid) {
      router.push(`/join?mid=${encodeURIComponent(mid)}`);
    }
  };

  const handleStartInstant = () => {
    setIsDropdownOpen(false);
    const instantMid = String(Math.floor(1000000000 + Math.random() * 9000000000));
    const savedName =
      (typeof window !== "undefined" && localStorage.getItem("wetroo_name")) || "Host";
    // Immediately open live meeting room for instant meeting
    router.push(
      `/meeting/${instantMid}?name=${encodeURIComponent(savedName)}&role=host&title=Instant+meeting&instant=1`
    );
  };

  return (
    <header className="gm-header">
      <Link className="gm-brand" href="/">
        <div className="gm-brand-logo">
          <svg width="36" height="36">
            <use href="#i-meet-logo" />
          </svg>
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
          <button type="submit" className={`gm-btn-join ${isValid ? "active" : ""}`} disabled={!isValid}>
            Join
          </button>
        </form>

        {/* "+ New" Pill Button with Dropdown (Only 2 options, Google Calendar omitted) */}
        <div style={{ position: "relative" }}>
          <button
            type="button"
            className="gm-btn-new"
            onClick={() => setIsDropdownOpen((prev) => !prev)}
          >
            <svg>
              <use href="#i-video-plus" />
            </svg>
            <span>New</span>
          </button>

          {isDropdownOpen && (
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

              <button type="button" className="gm-dropdown-item" onClick={handleStartInstant}>
                <svg>
                  <use href="#i-plus" />
                </svg>
                <span>Start an instant meeting</span>
              </button>
            </div>
          )}
        </div>

        {/* "In-person notes" Pill Button */}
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
      </div>
    </header>
  );
}
