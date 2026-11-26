"use client";

import React from "react";

interface NotesTabProps {
  notes: string;
  onChangeNotes: (val: string) => void;
}

export function NotesTab({ notes, onChangeNotes }: NotesTabProps) {
  return (
    <div className="notes">
      <div className="notes-h">
        <b>Meeting Notes</b>
      </div>
      <div
        className="notes-ed scroll"
        id="notesEd"
        contentEditable
        suppressContentEditableWarning
        spellCheck
        data-placeholder="Take notes during the conference…"
        onBlur={(e) => onChangeNotes(e.currentTarget.innerHTML)}
        dangerouslySetInnerHTML={{ __html: notes }}
      />
    </div>
  );
}
