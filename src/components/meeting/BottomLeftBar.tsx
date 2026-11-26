"use client";

import React, { useState, useEffect } from "react";

interface BottomLeftBarProps {
  formattedMid: string;
  onOpenCard: () => void;
}

export function BottomLeftBar({ formattedMid, onOpenCard }: BottomLeftBarProps) {
  const [timeStr, setTimeStr] = useState("");

  useEffect(() => {
    const updateTime = () => {
      const d = new Date();
      let h = d.getHours();
      const m = d.getMinutes();
      const ampm = h >= 12 ? "PM" : "AM";
      h = h % 12;
      h = h ? h : 12;
      setTimeStr(`${h}:${String(m).padStart(2, "0")} ${ampm}`);
    };
    updateTime();
    const interval = setInterval(updateTime, 10000);
    return () => clearInterval(interval);
  }, []);

  return (
    <div className="bottom-left-bar" id="bottomLeftBar">
      <span className="bl-time" id="blTime">
        {timeStr}
      </span>
      <span className="bl-sep">|</span>
      <button
        type="button"
        className="bl-code-btn"
        id="btnBottomLeftCopy"
        title="Click to copy meeting link"
        onClick={onOpenCard}
      >
        <span id="blCodeText">{formattedMid}</span>
        <svg className="ic ic-xs">
          <use href="#i-copy"></use>
        </svg>
      </button>
    </div>
  );
}
