"use client";

import React, { useState, useEffect, useCallback, Suspense } from "react";
import { useRouter } from "next/navigation";
import HomeHeader from "@/components/home/HomeHeader";
import HomeSidebar, { HomeTab } from "@/components/home/HomeSidebar";
import DateSliderBar from "@/components/home/DateSliderBar";
import SafetyBanner from "@/components/home/SafetyBanner";
import MeetingCardList from "@/components/home/MeetingCardList";
import CreateLaterModal from "@/components/home/CreateLaterModal";
import InPersonNotesModal from "@/components/home/InPersonNotesModal";
import LoginModal from "@/components/home/LoginModal";
import UpgradePlanModal from "@/components/home/UpgradePlanModal";
import MeetingNotesModal from "@/components/home/MeetingNotesModal";
import MeetingReviewsModal from "@/components/home/MeetingReviewsModal";
import ReviewsTabView from "@/components/home/ReviewsTabView";
import MeetingLogDashboard from "@/components/home/log/MeetingLogDashboard";
import { MeetingRecord } from "@/types/meeting";
import type { AuthUser } from "@/lib/auth";

function HomePageContent() {
  const router = useRouter();
  const [selectedDate, setSelectedDate] = useState("2026-11-26");
  const [sliderCenterDate, setSliderCenterDate] = useState(() => new Date("2026-11-26T00:00:00"));
  const [activeTab, setActiveTab] = useState<HomeTab>("meetings");
  const [meetings, setMeetings] = useState<MeetingRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Wetroo Auth State
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState(true);
  const [showLoginModal, setShowLoginModal] = useState(false);
  const [loginContextMsg, setLoginContextMsg] = useState<string | null>(null);
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  const [upgradeReason, setUpgradeReason] = useState<string | null>(null);

  // Modals & Popovers
  const [showCalendarPopover, setShowCalendarPopover] = useState(false);
  const [showCreateLater, setShowCreateLater] = useState(false);
  const [showInPersonNotes, setShowInPersonNotes] = useState(false);
  const [viewNotesMeeting, setViewNotesMeeting] = useState<MeetingRecord | null>(null);
  const [viewReviewsMeeting, setViewReviewsMeeting] = useState<{ meeting_id: string; title: string } | null>(null);
  const [previousFilter, setPreviousFilter] = useState<"all" | "reviewed">("all");
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  useEffect(() => {
    const now = new Date();
    const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    setSelectedDate(todayIso);
    setSliderCenterDate(now);
  }, []);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((current) => (current === msg ? null : current));
    }, 3200);
  }, []);

  // Load current Wetroo session
  const loadSession = useCallback(async () => {
    setIsAuthLoading(true);
    try {
      const res = await fetch("/api/auth/me", { cache: "no-store" });
      const data = await res.json();
      if (data.authenticated && data.user) {
        setUser(data.user);
      } else {
        setUser(null);
      }
    } catch {
      setUser(null);
    } finally {
      setIsAuthLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSession();
  }, [loadSession]);

  // Fetch account-scoped meetings (daily or previous)
  const loadMeetings = useCallback(async (dateIso: string, tab: HomeTab, currentUser: AuthUser | null) => {
    if (!currentUser) {
      setMeetings([]);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    try {
      const url =
        tab === "previous"
          ? "/api/meetings?scope=previous"
          : `/api/meetings?date=${encodeURIComponent(dateIso)}`;
      const res = await fetch(url, { cache: "no-store" });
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
    if (!isAuthLoading && activeTab !== "log" && activeTab !== "reviews") {
      loadMeetings(selectedDate, activeTab, user);
    }
  }, [selectedDate, activeTab, user, isAuthLoading, loadMeetings]);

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

  const openLogin = useCallback((msg?: string) => {
    setLoginContextMsg(msg || null);
    setShowLoginModal(true);
  }, []);

  const openUpgrade = useCallback((reason?: string) => {
    setUpgradeReason(reason || null);
    setShowUpgradeModal(true);
  }, []);

  const handleLoginSuccess = useCallback(
    (loggedInUser: AuthUser) => {
      setUser(loggedInUser);
      setShowLoginModal(false);
      setLoginContextMsg(null);
      showToast(`Signed in as ${loggedInUser.fullname}`);
    },
    [showToast]
  );

  const handleLogout = useCallback(async () => {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    setUser(null);
    setMeetings([]);
    showToast("Signed out of Wetroo Meet");
  }, [showToast]);

  const handleOpenCreateLater = useCallback(() => {
    if (!user) {
      openLogin("Sign in with your paid Wetroo account to create a meeting.");
      return;
    }
    if (!user.isPaid) {
      openUpgrade(user.paidReason || undefined);
      return;
    }
    setShowCreateLater(true);
  }, [user, openLogin, openUpgrade]);

  const handleStartInstant = useCallback(async () => {
    if (!user) {
      openLogin("Sign in with your paid Wetroo account to start an instant meeting.");
      return;
    }
    if (!user.isPaid) {
      openUpgrade(user.paidReason || undefined);
      return;
    }

    try {
      const res = await fetch("/api/meetings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create_instant",
          title: "Instant meeting",
          host_name: user.fullname,
        }),
      });
      const data = await res.json();
      if (res.status === 401 || data.code === "AUTH_REQUIRED") {
        openLogin("Please sign in to start an instant meeting.");
        return;
      }
      if (res.status === 403 || data.code === "PAID_REQUIRED") {
        openUpgrade(data.error);
        return;
      }
      if (data.success && data.meeting_id) {
        router.push(
          `/meeting/${data.meeting_id}?name=${encodeURIComponent(user.fullname)}&role=host&title=Instant+meeting&instant=1`
        );
      } else {
        showToast(data.error || "Unable to start meeting");
      }
    } catch {
      showToast("Network error starting meeting");
    }
  }, [user, openLogin, openUpgrade, router, showToast]);

  return (
    <div className="gmeet-body min-h-screen flex flex-col">
      {/* 1. Top Header */}
      <HomeHeader
        user={user}
        isAuthLoading={isAuthLoading}
        onOpenLogin={openLogin}
        onRequireUpgrade={openUpgrade}
        onLogout={handleLogout}
        onOpenCreateLater={handleOpenCreateLater}
        onStartInstant={handleStartInstant}
        onOpenInPersonNotes={() => setShowInPersonNotes(true)}
        onShowToast={showToast}
      />

      {/* 2. Page Layout: Sidebar + Main Content */}
      <div className="gm-layout">
        <HomeSidebar activeTab={activeTab} onSelectTab={setActiveTab} />

        <main className={`gm-main ${activeTab === "log" ? "gm-main-full" : ""}`}>
          {activeTab === "log" ? (
            <MeetingLogDashboard
              user={user}
              isAuthLoading={isAuthLoading}
              onOpenLogin={() => openLogin("Sign in with your Wetroo account to view meeting logs.")}
              onShowToast={showToast}
            />
          ) : activeTab === "reviews" ? (
            <ReviewsTabView
              user={user}
              isAuthLoading={isAuthLoading}
              onOpenLogin={() => openLogin("Sign in with your Wetroo account to view meeting reviews.")}
              onViewReviews={(meetingId, title) =>
                setViewReviewsMeeting({ meeting_id: meetingId, title })
              }
            />
          ) : (
            <>
              {/* Top Date & Calendar Bar (or Previous Meetings Heading) */}
              {activeTab === "meetings" ? (
                <DateSliderBar
                  selectedDate={selectedDate}
                  onSelectDate={handleSelectDate}
                  sliderCenterDate={sliderCenterDate}
                  onChangeSliderWindow={handleChangeSliderWindow}
                  showCalendarPopover={showCalendarPopover}
                  onToggleCalendarPopover={() => setShowCalendarPopover((prev) => !prev)}
                  onCloseCalendarPopover={() => setShowCalendarPopover(false)}
                />
              ) : (
                <div className="gm-date-bar">
                  <div className="gm-date-left" style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                    <span className="gm-date-title">Previous Meetings</span>
                    {user && (
                      <div className="gm-rev-filter-chips">
                        <button
                          type="button"
                          className={`gm-rev-filter-chip ${previousFilter === "all" ? "active" : ""}`}
                          onClick={() => setPreviousFilter("all")}
                        >
                          All ({meetings.length})
                        </button>
                        <button
                          type="button"
                          className={`gm-rev-filter-chip ${previousFilter === "reviewed" ? "active" : ""}`}
                          onClick={() => setPreviousFilter("reviewed")}
                        >
                          ★ With reviews ({meetings.filter((m) => Number(m.review_count || 0) > 0).length})
                        </button>
                      </div>
                    )}
                  </div>
                  {user && (
                    <span style={{ fontSize: 13, color: "#64748B" }}>
                      Account: <b style={{ color: "#0F172A" }}>{user.fullname}</b>
                    </span>
                  )}
                </div>
              )}

              {/* Safety Information Banner */}
              <SafetyBanner />

              {/* Meetings Area */}
              <div className="gm-meetings-area">
                <MeetingCardList
                  meetings={
                    activeTab === "previous" && previousFilter === "reviewed"
                      ? meetings.filter((m) => Number(m.review_count || 0) > 0)
                      : meetings
                  }
                  isLoading={isLoading || isAuthLoading}
                  selectedDate={selectedDate}
                  isAuthenticated={Boolean(user)}
                  isPreviousView={activeTab === "previous"}
                  userName={user?.fullname}
                  onOpenNewDropdown={handleOpenCreateLater}
                  onOpenLogin={() => openLogin("Sign in with your Wetroo account to view your meetings.")}
                  onViewAiNotes={(m) => setViewNotesMeeting(m)}
                  onViewReviews={(m) =>
                    setViewReviewsMeeting({ meeting_id: m.meeting_id, title: m.title })
                  }
                  onShowToast={showToast}
                />
              </div>
            </>
          )}
        </main>
      </div>

      {/* Modals */}
      <LoginModal
        isOpen={showLoginModal}
        onClose={() => setShowLoginModal(false)}
        onSuccess={handleLoginSuccess}
        contextMessage={loginContextMsg}
      />

      <UpgradePlanModal
        isOpen={showUpgradeModal}
        user={user}
        reason={upgradeReason}
        onClose={() => setShowUpgradeModal(false)}
      />

      <CreateLaterModal
        isOpen={showCreateLater}
        user={user}
        onClose={() => {
          setShowCreateLater(false);
          loadMeetings(selectedDate, activeTab, user);
        }}
        onShowToast={showToast}
        onAuthRequired={() => openLogin("Sign in with your paid Wetroo account to create a meeting.")}
        onPaidRequired={(reason) => openUpgrade(reason)}
      />

      <InPersonNotesModal
        isOpen={showInPersonNotes}
        onClose={() => setShowInPersonNotes(false)}
        onShowToast={showToast}
      />

      <MeetingNotesModal
        meetingId={viewNotesMeeting?.meeting_id || null}
        meetingTitle={viewNotesMeeting?.title || "Meeting"}
        onClose={() => setViewNotesMeeting(null)}
        onShowToast={showToast}
      />

      <MeetingReviewsModal
        meetingId={viewReviewsMeeting?.meeting_id || null}
        meetingTitle={viewReviewsMeeting?.title || "Meeting"}
        onClose={() => setViewReviewsMeeting(null)}
      />

      {/* Toast Notification */}
      {toastMessage && (
        <div
          style={{
            position: "fixed",
            bottom: 24,
            left: "50%",
            transform: "translateX(-50%)",
            background: "#090127",
            color: "#fff",
            fontSize: "13.5px",
            fontWeight: 500,
            padding: "10px 20px",
            borderRadius: "10px",
            zIndex: 9999,
            boxShadow: "0 10px 24px rgba(9,1,39,0.28)",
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
