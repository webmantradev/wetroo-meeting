"use client";

import React, { useState, useEffect, useRef } from "react";

interface CalendarPopoverProps {
  selectedDate: string;
  onSelectDate: (dateIso: string) => void;
  onClose: () => void;
}

export default function CalendarPopover({ selectedDate, onSelectDate, onClose }: CalendarPopoverProps) {
  const popoverRef = useRef<HTMLDivElement>(null);
  const initial = new Date(selectedDate + "T00:00:00");
  const [currentMonth, setCurrentMonth] = useState(new Date(initial.getFullYear(), initial.getMonth(), 1));

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const timer = setTimeout(() => document.addEventListener("mousedown", handleOutsideClick), 50);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("mousedown", handleOutsideClick);
    };
  }, [onClose]);

  const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const todayStr = new Date().toISOString().slice(0, 10);
  const firstDay = new Date(currentMonth.getFullYear(), currentMonth.getMonth(), 1).getDay();
  const daysInMonth = new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 0).getDate();

  const handlePrevMonth = (e: React.MouseEvent) => { e.stopPropagation(); setCurrentMonth(new Date(currentMonth.getFullYear(), currentMonth.getMonth() - 1, 1)); };
  const handleNextMonth = (e: React.MouseEvent) => { e.stopPropagation(); setCurrentMonth(new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 1)); };

  const dayHeaders = ["S", "M", "T", "W", "T", "F", "S"];
  const cells = [];
  for (let i = 0; i < firstDay; i++) cells.push(<div key={`empty-${i}`} className="gm-cal-cell empty" />);
  for (let d = 1; d <= daysInMonth; d++) {
    const curIso = `${currentMonth.getFullYear()}-${String(currentMonth.getMonth() + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    cells.push(
      <button key={curIso} type="button" className={`gm-cal-cell ${curIso === selectedDate ? "active" : ""} ${curIso === todayStr ? "today" : ""}`} onClick={() => { onSelectDate(curIso); onClose(); }}>
        {d}
      </button>
    );
  }

  return (
    <div ref={popoverRef} className="gm-cal-popover" style={{ position: "absolute", top: "calc(100% + 8px)", left: 0, zIndex: 500 }} onClick={(e) => e.stopPropagation()}>
      <div className="gm-cal-head">
        <button type="button" className="gm-icon-btn" style={{ width: 28, height: 28 }} onClick={handlePrevMonth}><svg width="16" height="16"><use href="#i-chev-l" /></svg></button>
        <b style={{ fontSize: 14 }}>{monthNames[currentMonth.getMonth()]} {currentMonth.getFullYear()}</b>
        <button type="button" className="gm-icon-btn" style={{ width: 28, height: 28 }} onClick={handleNextMonth}><svg width="16" height="16"><use href="#i-chev-r" /></svg></button>
      </div>
      <div className="gm-cal-grid">
        {dayHeaders.map((h, i) => <div key={`h-${i}`} className="gm-cal-day-header">{h}</div>)}
        {cells}
      </div>
    </div>
  );
}
