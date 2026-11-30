"use client";

import React, { useState, useEffect } from "react";
import { copyToClipboard } from "@/lib/utils";

interface InPersonNotesModalProps {
  isOpen: boolean;
  onClose: () => void;
  onShowToast: (msg: string) => void;
}

export default function InPersonNotesModal({ isOpen, onClose, onShowToast }: InPersonNotesModalProps) {
  const [notes, setNotes] = useState("");

  useEffect(() => {
    if (isOpen && typeof window !== "undefined") {
      const saved = localStorage.getItem("wetroo_in_person_notes") || "";
      setNotes(saved);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSave = () => {
    if (typeof window !== "undefined") {
      localStorage.setItem("wetroo_in_person_notes", notes);
    }
    onShowToast("Notes saved successfully");
    onClose();
  };

  const handleCopy = async () => {
    await copyToClipboard(notes);
    onShowToast("Notes copied to clipboard");
  };

  return (
    <div className="gm-modal-overlay">
      <div className="gm-modal-card" style={{ maxWidth: "520px" }}>
        <button type="button" className="gm-modal-close" onClick={onClose} aria-label="Close modal">
          <svg width="20" height="20">
            <use href="#i-x" />
          </svg>
        </button>
        <h3 className="gm-modal-title">In-person meeting notes</h3>
        <p className="gm-modal-sub">
          Take quick notes, action items, and agenda items during in-person conferences.
        </p>

        <div style={{ marginBottom: "20px" }}>
          <textarea
            rows={6}
            style={{
              width: "100%",
              border: "1px solid #CBD5E1",
              borderRadius: "10px",
              padding: "12px",
              fontFamily: "inherit",
              fontSize: "13.5px",
              color: "#0F172A",
              outline: "none",
            }}
            placeholder="Start typing notes here…"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <button
            type="button"
            className="gm-btn-copy-card"
            onClick={handleCopy}
            title="Copy notes to clipboard"
            style={{ borderRadius: "8px", width: "auto", padding: "0 12px", display: "inline-flex", gap: "6px" }}
          >
            <svg width="16" height="16">
              <use href="#i-copy" />
            </svg>
            <span style={{ fontSize: "13px" }}>Copy notes</span>
          </button>
          <button
            type="button"
            className="gm-btn-join-card"
            style={{ padding: "9px 22px" }}
            onClick={handleSave}
          >
            Save
          </button>
        </div>
      </div>
    </div>
  );
}
