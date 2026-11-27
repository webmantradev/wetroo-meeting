"use client";

import React from "react";

interface FloatingReactionsProps {
  reactions: { id: string; emoji: string; left: number; sender?: string }[];
}

export function FloatingReactions({ reactions }: FloatingReactionsProps) {
  return (
    <div className="react-layer" id="reactLayer" aria-hidden="true">
      {reactions.map((r) => (
        <div
          key={r.id}
          className="floating-emoji"
          style={{
            left: `${Math.min(86, Math.max(14, r.left))}%`,
          }}
        >
          <span className="floating-emoji-glyph">{r.emoji}</span>
          {r.sender && <span className="floating-emoji-sender">{r.sender}</span>}
        </div>
      ))}
    </div>
  );
}
