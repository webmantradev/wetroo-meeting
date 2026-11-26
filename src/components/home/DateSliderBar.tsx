"use client";

import React from "react";

interface DateSliderBarProps {
  selectedDate: string;
  onSelectDate: (dateIso: string) => void;
  sliderCenterDate: Date;
  onChangeSliderWindow: (daysOffset: number) => void;
  onToggleCalendarPopover: () => void;
}

export default function DateSliderBar({
  selectedDate,
  onSelectDate,
  sliderCenterDate,
  onChangeSliderWindow,
  onToggleCalendarPopover,
}: DateSliderBarProps) {
  // Format Header Date Title: e.g. "Thu, Nov 26"
  const curObj = new Date(selectedDate + "T00:00:00");
  const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const monthNames = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun",
    "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"
  ];
  const titleStr = `${dayNames[curObj.getDay()]}, ${monthNames[curObj.getMonth()]} ${curObj.getDate()}`;

  // 7-day slider window
  const start = new Date(sliderCenterDate);
  start.setDate(start.getDate() - 3);

  const sliderDays = [];
  const shortDays = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];

  for (let i = 0; i < 7; i++) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    sliderDays.push({
      iso,
      dayName: shortDays[d.getDay()],
      dayNum: d.getDate(),
      isActive: iso === selectedDate,
    });
  }

  return (
    <div className="gm-date-bar">
      <div className="gm-date-left">
        <span className="gm-date-title">{titleStr}</span>
        <button
          type="button"
          className="gm-date-cal-btn"
          onClick={onToggleCalendarPopover}
          title="Open calendar"
        >
          <svg width="20" height="20">
            <use href="#i-calendar" />
          </svg>
        </button>
      </div>

      {/* Date Slider (Previous Days, Current, Next Days) */}
      <div className="gm-date-slider">
        <button
          type="button"
          className="gm-slider-btn"
          onClick={() => onChangeSliderWindow(-7)}
          title="Previous days"
        >
          <svg width="20" height="20">
            <use href="#i-chev-l" />
          </svg>
        </button>

        <div className="gm-days-list">
          {sliderDays.map((d) => (
            <button
              key={d.iso}
              type="button"
              className={`gm-day-item ${d.isActive ? "active" : ""}`}
              onClick={() => onSelectDate(d.iso)}
            >
              <span className="gm-day-name">{d.dayName}</span>
              <span className="gm-day-num">{d.dayNum}</span>
            </button>
          ))}
        </div>

        <button
          type="button"
          className="gm-slider-btn"
          onClick={() => onChangeSliderWindow(7)}
          title="Next days"
        >
          <svg width="20" height="20">
            <use href="#i-chev-r" />
          </svg>
        </button>
      </div>
    </div>
  );
}
