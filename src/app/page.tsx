"use client";

import React, { useState, useEffect, useCallback, Suspense } from "react";
import HomeHeader from "@/components/home/HomeHeader";
import HomeSidebar from "@/components/home/HomeSidebar";
import DateSliderBar from "@/components/home/DateSliderBar";
import CalendarPopover from "@/components/home/CalendarPopover";
import SafetyBanner from "@/components/home/SafetyBanner";
import MeetingCardList from "@/components/home/MeetingCardList";
import CreateLaterModal from "@/components/home/CreateLaterModal";
import InPersonNotesModal from "@/components/home/InPersonNotesModal";
import { MeetingRecord } from "@/types/meeting";

function HomePageContent() {
  const [selectedDate, setSelectedDate] = useState("2026-11-26");
  const [sliderCenterDate, setSliderCenterDate] = useState(() => new Date("2026-11-26T00:00:00"));
  const [meetings, setMeetings] = useState<MeetingRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const now = new Date();
    const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    setSelectedDate(todayIso);
    setSliderCenterDate(now);
  }, []);

  // Modals & Popovers
  const [showCalendarPopover, setShowCalendarPopover] = useState(false);
  const [showCreateLater, setShowCreateLater] = useState(false);
  const [showInPersonNotes, setShowInPersonNotes] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((current) => (current === msg ? null : current));
    }, 3000);
  }, []);

  // Fetch meetings for selected date
  const loadMeetings = useCallback(async (dateIso: string) => {
    setIsLoading(true);
    try {
      const res = await fetch(`/api/meetings?date=${encodeURIComponent(dateIso)}`);
      const data = await res.json();
      if (data.success && Array.isArray(data.meetings)) {
        setMeetings(data.meetings);
      } else {
        setMeetings([]);
      }
    } catch {
      setMeetings([]);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMeetings(selectedDate);
  }, [selectedDate, loadMeetings]);

  const handleSelectDate = (dateIso: string) => {
    setSelectedDate(dateIso);
    setSliderCenterDate(new Date(dateIso + "T00:00:00"));
  };

  const handleChangeSliderWindow = (daysOffset: number) => {
    setSliderCenterDate((prev) => {
      const next = new Date(prev);
      next.setDate(next.getDate() + daysOffset);
      return next;
    });
  };

  return (
    <div className="gmeet-body min-h-screen flex flex-col bg-white">
      {/* 1. Top Header */}
      <HomeHeader
        onOpenCreateLater={() => setShowCreateLater(true)}
        onOpenInPersonNotes={() => setShowInPersonNotes(true)}
      />

      {/* 2. Page Layout: Sidebar + Main Content */}
      <div className="gm-layout">
        <HomeSidebar />

        <main className="gm-main">
          {/* Top Date & Calendar Bar */}
          <DateSliderBar
            selectedDate={selectedDate}
            onSelectDate={handleSelectDate}
            sliderCenterDate={sliderCenterDate}
            onChangeSliderWindow={handleChangeSliderWindow}
            onToggleCalendarPopover={() => setShowCalendarPopover((prev) => !prev)}
          />

          {showCalendarPopover && (
            <CalendarPopover
              selectedDate={selectedDate}
              onSelectDate={handleSelectDate}
              onClose={() => setShowCalendarPopover(false)}
            />
          )}

          {/* Safety Information Banner */}
          <SafetyBanner />

          {/* Meetings Area */}
          <div className="gm-meetings-area">
            <MeetingCardList
              meetings={meetings}
              isLoading={isLoading}
              selectedDate={selectedDate}
              onOpenNewDropdown={() => setShowCreateLater(true)}
              onShowToast={showToast}
            />
          </div>
        </main>
      </div>

      {/* Modals */}
      <CreateLaterModal
        isOpen={showCreateLater}
        onClose={() => {
          setShowCreateLater(false);
          loadMeetings(selectedDate);
        }}
        onShowToast={showToast}
      />

      <InPersonNotesModal
        isOpen={showInPersonNotes}
        onClose={() => setShowInPersonNotes(false)}
        onShowToast={showToast}
      />

      {/* Toast Notification */}
      {toastMessage && (
        <div
          style={{
            position: "fixed",
            bottom: 24,
            left: "50%",
            transform: "translateX(-50%)",
            background: "#323232",
            color: "#fff",
            fontSize: "14px",
            padding: "10px 20px",
            borderRadius: "8px",
            zIndex: 9999,
            boxShadow: "0 4px 12px rgba(0,0,0,0.2)",
          }}
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
}

export default function HomePage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-gray-500">Loading Wetroo Meet…</div>}>
      <HomePageContent />
    </Suspense>
  );
}
