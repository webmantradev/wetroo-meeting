"use client";

import React from "react";

interface FloatingReactionsProps {
  reactions: { id: string; emoji: string; left: number }[];
}

export function FloatingReactions({ reactions }: FloatingReactionsProps) {
  return (
    <div className="react-layer" id="reactLayer" aria-hidden="true">
      {reactions.map((r) => (
        <div
          key={r.id}
          className="floating-emoji"
          style={{
            left: `${r.left}%`,
            position: "absolute",
            bottom: "20px",
            fontSize: "36px",
            zIndex: 999,
            animation: "floatUp 2.4s ease-out forwards",
            pointerEvents: "none",
          }}
        >
          {r.emoji}
        </div>
      ))}
    </div>
  );
}
