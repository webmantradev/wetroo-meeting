"use client";
import { formatMeetingId, copyToClipboard, getInitials, normalizeMeetingId, generateMeetingId } from "@/lib/utils";

import React, { useState, useEffect, useRef, Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";

function JoinLobbyContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const rawMid = searchParams.get("mid") || "";
  const roleParam = searchParams.get("role") || "";
  const [isHost, setIsHost] = useState(roleParam === "host" || roleParam === "admin");
  const [hostJoined, setHostJoined] = useState(false);
  const [isCheckingMeeting, setIsCheckingMeeting] = useState(true);
  const [mid] = useState(() => normalizeMeetingId(rawMid) || generateMeetingId());

  // Waiting room state for guests
  const [waitingStatus, setWaitingStatus] = useState<"idle" | "requesting" | "waiting" | "denied" | "error">("idle");
  const [waitingError, setWaitingError] = useState<string | null>(null);
  const [joinRequestId, setJoinRequestId] = useState<string | null>(null);
  const pendingWithVideoRef = useRef(true);

  const [title, setTitle] = useState("Sales meeting");
  const [hostName, setHostName] = useState("Meeting Host");
  const [displayName, setDisplayName] = useState("");
  const [nameError, setNameError] = useState(false);
  const [participantEmail, setParticipantEmail] = useState("");

  // Hardware states
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [optMute, setOptMute] = useState(false);
  const [optCam, setOptCam] = useState(false);

  // Device lists
  const [audioInputs, setAudioInputs] = useState<MediaDeviceInfo[]>([]);
  const [audioOutputs, setAudioOutputs] = useState<MediaDeviceInfo[]>([]);
  const [videoInputs, setVideoInputs] = useState<MediaDeviceInfo[]>([]);
  const [selectedMic, setSelectedMic] = useState("");
  const [selectedSpk, setSelectedSpk] = useState("");
  const [selectedCam, setSelectedCam] = useState("");

  const [cameraStatus, setCameraStatus] = useState("Checking…");
  const [micStatus, setMicStatus] = useState("Checking…");

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // Fetch meeting details & prefill email from saved localStorage or Wetroo session
  useEffect(() => {
    if (typeof window !== "undefined") {
      const savedEmail = localStorage.getItem("wetroo_email");
      if (savedEmail) setParticipantEmail(savedEmail);
    }
    fetch("/api/auth/me", { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => {
        if (data?.authenticated && data?.user) {
          if (data.user.email) {
            setParticipantEmail((prev) => prev || String(data.user.email));
          }
          if (data.user.fullname) {
            setDisplayName((prev) => prev || String(data.user.fullname));
          }
        }
      })
      .catch(() => {});
  }, []);

  // Fetch meeting details + server-verified host status
  useEffect(() => {
    if (!mid) return;
    setIsCheckingMeeting(true);
    const q = new URLSearchParams({ mid });
    if (roleParam) q.set("role", roleParam);
    fetch(`/api/meetings?${q.toString()}`, { cache: "no-store" })
      .then((res) => res.json())
      .then((res) => {
        if (res.success && res.meeting) {
          setTitle(res.meeting.title || "Sales meeting");
          setHostName(res.meeting.host_name || "Meeting Host");
          if (typeof res.is_host === "boolean") {
            setIsHost(res.is_host);
          }
          if (typeof res.host_joined === "boolean") {
            setHostJoined(res.host_joined);
          }
        }
      })
      .catch(() => {})
      .finally(() => setIsCheckingMeeting(false));
  }, [mid, roleParam]);

  // Load saved name
  useEffect(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("wetroo_name") || "";
      if (saved) setDisplayName(saved);
    }
  }, []);

  // Request preview camera & microphone
  useEffect(() => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraStatus("Needs HTTPS/localhost");
      setMicStatus("Needs HTTPS/localhost");
      return;
    }

    let isCancelled = false;

    navigator.mediaDevices
      .getUserMedia({ video: { width: 1280, height: 720 }, audio: true })
      .then((stream) => {
        if (isCancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
        setCameraStatus("Connected");
        setMicStatus("Connected");

        // Enumerate devices
        navigator.mediaDevices.enumerateDevices().then((devices) => {
          setAudioInputs(devices.filter((d) => d.kind === "audioinput"));
          setAudioOutputs(devices.filter((d) => d.kind === "audiooutput"));
          setVideoInputs(devices.filter((d) => d.kind === "videoinput"));
        });
      })
      .catch((err) => {
        console.warn("Lobby device access error:", err);
        setCameraStatus("Unavailable");
        setMicStatus("Unavailable");
        setCamOn(false);
      });

    return () => {
      isCancelled = true;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, []);

  // Mic toggle
  const toggleMic = () => {
    const next = !micOn;
    setMicOn(next);
    if (streamRef.current) {
      streamRef.current.getAudioTracks().forEach((t) => {
        t.enabled = next;
      });
    }
  };

  // Cam toggle
  const toggleCam = () => {
    const next = !camOn;
    setCamOn(next);
    if (streamRef.current) {
      streamRef.current.getVideoTracks().forEach((t) => {
        t.enabled = next;
      });
    }
  };

  // Test speaker sound (520Hz WebAudio chime)
  const testSpeaker = () => {
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = 520;
      o.connect(g);
      g.connect(ctx.destination);
      o.start();
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.6);
      o.stop(ctx.currentTime + 0.6);
    } catch (e) {
      console.warn("Speaker test error:", e);
    }
  };

  // Join meeting handler
  const handleJoin = (withVideo: boolean) => {
    const name = displayName.trim();
    if (name.length < 2) {
      setNameError(true);
      return;
    }
    setNameError(false);

    const enterMeetingRoom = (withVideoFlag: boolean, approvedRequestId?: string) => {
      const trimmedEmail = participantEmail.trim();
      if (typeof window !== "undefined") {
        localStorage.setItem("wetroo_name", name);
        if (trimmedEmail) localStorage.setItem("wetroo_email", trimmedEmail);
        sessionStorage.removeItem(`wetroo_left_${mid}`);
      }

      // Stop preview stream before opening LiveKit room
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }

      const q = new URLSearchParams({
        name,
        title,
        role: isHost ? "host" : "guest",
        mic: micOn && !optMute ? "1" : "0",
        cam: withVideoFlag && camOn && !optCam ? "1" : "0",
        ...(trimmedEmail ? { email: trimmedEmail } : {}),
        ...(approvedRequestId ? { requestId: approvedRequestId } : {}),
      });

      router.push(`/meeting/${mid}?${q.toString()}`);
    };

    // Host can join at any time immediately
    if (isHost) {
      enterMeetingRoom(withVideo);
      return;
    }

    // Guest must request approval & wait until host joins and admits them
    pendingWithVideoRef.current = withVideo;
    setWaitingError(null);
    setWaitingStatus("requesting");

    const email = participantEmail.trim();
    if (typeof window !== "undefined") {
      localStorage.setItem("wetroo_name", name);
      if (email) localStorage.setItem("wetroo_email", email);
    }

    const storedReqKey = `wetroo_req_${mid}`;
    const existingReqId =
      joinRequestId || (typeof window !== "undefined" ? sessionStorage.getItem(storedReqKey) : null) || undefined;

    fetch("/api/waiting-room", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "request",
        mid,
        name,
        email,
        requestId: existingReqId,
      }),
    })
      .then((res) => res.json().then((body) => ({ ok: res.ok, body })))
      .then(({ ok, body }) => {
        if (!ok || !body?.success) {
          setWaitingStatus("error");
          setWaitingError(body?.error || "Unable to send join request. Please try again.");
          return;
        }
        const reqId = String(body.requestId || "");
        setJoinRequestId(reqId);
        if (typeof window !== "undefined" && reqId) {
          sessionStorage.setItem(storedReqKey, reqId);
        }
        if (typeof body.hostJoined === "boolean") {
          setHostJoined(body.hostJoined);
        }
        if (body.status === "approved") {
          enterMeetingRoom(withVideo, reqId);
        } else {
          setWaitingStatus("waiting");
        }
      })
      .catch(() => {
        setWaitingStatus("error");
        setWaitingError("Network error while asking to join. Please try again.");
      });
  };

  // Poll waiting-room status while guest is waiting for host approval
  useEffect(() => {
    if (waitingStatus !== "waiting" || !joinRequestId || isHost) return;
    let cancelled = false;

    const poll = () => {
      fetch(
        `/api/waiting-room?mid=${encodeURIComponent(mid)}&requestId=${encodeURIComponent(joinRequestId)}`,
        { cache: "no-store" }
      )
        .then((res) => res.json())
        .then((data) => {
          if (cancelled || !data?.success) return;
          if (typeof data.hostJoined === "boolean") {
            setHostJoined(data.hostJoined);
          }
          if (data.status === "approved") {
            // Stop preview stream before opening LiveKit room
            if (streamRef.current) {
              streamRef.current.getTracks().forEach((t) => t.stop());
              streamRef.current = null;
            }
            const name = displayName.trim();
            const email = participantEmail.trim();
            if (typeof window !== "undefined") {
              sessionStorage.removeItem(`wetroo_left_${mid}`);
            }
            const q = new URLSearchParams({
              name,
              title,
              role: "guest",
              mic: micOn && !optMute ? "1" : "0",
              cam: pendingWithVideoRef.current && camOn && !optCam ? "1" : "0",
              requestId: joinRequestId,
              ...(email ? { email } : {}),
            });
            router.push(`/meeting/${mid}?${q.toString()}`);
          } else if (data.status === "denied") {
            setWaitingStatus("denied");
          }
        })
        .catch(() => {});
    };

    const interval = setInterval(poll, 2500);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [waitingStatus, joinRequestId, isHost, mid, displayName, participantEmail, title, micOn, optMute, camOn, optCam, router]);

  const fMid = formatMeetingId(mid);
  const initials = getInitials(displayName || "You");

  return (
    <div className="preview-page">
      {/* Top Header */}
      <header className="p-head">
        <Link className="brand sm light" href="/">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/img/wetroo-logo.png"
            alt="Wetroo"
            width={30}
            height={30}
            style={{ objectFit: "contain", borderRadius: "6px" }}
          />
          <span>wetroo</span>
        </Link>
        <span className="tb-div" />
        <div className="p-title">
          <b>{title}</b>
          <span className="p-id">ID {fMid}</span>
        </div>
        <div className="p-right">
          <span className="p-chip">
            <svg className="ic ic-xs">
              <use href="#i-shield-check" />
            </svg>{" "}
            LiveKit SFU Encrypted
          </span>
        </div>
      </header>

      {/* Main Preview Area */}
      <main className="p-main">
        {/* Left: Camera preview */}
        <section className="p-stage">
          <div className={`pv ${camOn ? "live" : ""}`} id="pv" style={{ width: "100%" }}>
            <video ref={videoRef} autoPlay muted playsInline id="pvVideo" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
            <div className="pv-off" id="pvOff" style={{ display: camOn ? "none" : "flex" }}>
              <div className="pv-avatar">{initials}</div>
              <span>{cameraStatus === "Connected" ? "Camera is off" : "Camera unavailable"}</span>
            </div>
            <div className="pv-name">{displayName || "You"}</div>

            {/* In-preview quick controls */}
            <div className="pv-ctrls">
              <div className="pv-group">
                <button
                  type="button"
                  className={`pv-btn ${micOn ? "on" : "off"}`}
                  id="tMic"
                  onClick={toggleMic}
                  title={micOn ? "Mute microphone" : "Unmute microphone"}
                >
                  <svg className="ic">
                    <use href={`#i-${micOn ? "mic" : "mic-off"}`} />
                  </svg>
                </button>
              </div>
              <div className="pv-group">
                <button
                  type="button"
                  className={`pv-btn ${camOn ? "on" : "off"}`}
                  id="tCam"
                  onClick={toggleCam}
                  title={camOn ? "Turn off camera" : "Turn on camera"}
                >
                  <svg className="ic">
                    <use href={`#i-${camOn ? "video" : "video-off"}`} />
                  </svg>
                </button>
              </div>
            </div>
          </div>

          <ul className="checks" id="checks">
            <li className={cameraStatus === "Connected" ? "ok" : "bad"}>
              <span className="dot" />
              <svg className="ic ic-sm">
                <use href="#i-video" />
              </svg>{" "}
              Camera <em>{cameraStatus}</em>
            </li>
            <li className={micStatus === "Connected" ? "ok" : "bad"}>
              <span className="dot" />
              <svg className="ic ic-sm">
                <use href="#i-mic" />
              </svg>{" "}
              Microphone <em>{micStatus}</em>
            </li>
            <li className="ok">
              <span className="dot" />
              <svg className="ic ic-sm">
                <use href="#i-volume" />
              </svg>{" "}
              Speaker <em>Working</em>
            </li>
            <li className="ok">
              <span className="dot" />
              <svg className="ic ic-sm">
                <use href="#i-wifi" />
              </svg>{" "}
              Network <em>Excellent</em>
            </li>
          </ul>
        </section>

        {/* Right: Join Card */}
        <aside className="p-card" id="pCard">
          <div className="p-step">
            <h1>{isHost ? "Start your meeting" : "Ready to join?"}</h1>
            <p className="hosted">
              Hosted by <b>{hostName}</b> &bull; ID: {fMid}
            </p>

            <div className={`field ${nameError ? "has-error" : ""}`}>
              <label htmlFor="pName">Your display name</label>
              <input
                id="pName"
                className="input"
                maxLength={40}
                placeholder="e.g. Sarah Jenkins"
                value={displayName}
                onChange={(e) => {
                  setDisplayName(e.target.value);
                  if (e.target.value.trim().length >= 2) setNameError(false);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleJoin(true);
                }}
                autoComplete="name"
              />
              {nameError && <div className="err">Please enter your name (min 2 characters).</div>}
            </div>

            <div className="field" style={{ marginTop: 10 }}>
              <label htmlFor="pEmail">Your email (for recording &amp; transcript)</label>
              <input
                id="pEmail"
                type="email"
                className="input"
                maxLength={120}
                placeholder="you@example.com"
                value={participantEmail}
                onChange={(e) => setParticipantEmail(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleJoin(true);
                }}
                autoComplete="email"
              />
            </div>

            {/* Device select boxes */}
            <div className="dev">
              <div className="dev-row">
                <svg className="ic ic-sm">
                  <use href="#i-mic" />
                </svg>
                <select
                  className="input"
                  value={selectedMic}
                  onChange={(e) => setSelectedMic(e.target.value)}
                  aria-label="Microphone"
                >
                  <option value="">Default microphone</option>
                  {audioInputs.map((d) => (
                    <option key={d.deviceId} value={d.deviceId}>
                      {d.label || `Microphone (${d.deviceId.slice(0, 5)})`}
                    </option>
                  ))}
                </select>
              </div>

              <div className="dev-row">
                <svg className="ic ic-sm">
                  <use href="#i-share" />
                </svg>
                <select
                  className="input"
                  value={selectedSpk}
                  onChange={(e) => setSelectedSpk(e.target.value)}
                  aria-label="Speaker"
                >
                  <option value="">Default speaker</option>
                  {audioOutputs.map((d) => (
                    <option key={d.deviceId} value={d.deviceId}>
                      {d.label || `Speaker (${d.deviceId.slice(0, 5)})`}
                    </option>
                  ))}
                </select>
                <button type="button" className="btn btn-ghost btn-sm" onClick={testSpeaker}>
                  Test
                </button>
              </div>

              <div className="dev-row">
                <svg className="ic ic-sm">
                  <use href="#i-video" />
                </svg>
                <select
                  className="input"
                  value={selectedCam}
                  onChange={(e) => setSelectedCam(e.target.value)}
                  aria-label="Camera"
                >
                  <option value="">Default camera</option>
                  {videoInputs.map((d) => (
                    <option key={d.deviceId} value={d.deviceId}>
                      {d.label || `Camera (${d.deviceId.slice(0, 5)})`}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="p-opts">
              <label className="check">
                <input
                  type="checkbox"
                  checked={optMute}
                  onChange={(e) => setOptMute(e.target.checked)}
                />{" "}
                Always mute my microphone when joining
              </label>
              <label className="check">
                <input
                  type="checkbox"
                  checked={optCam}
                  onChange={(e) => setOptCam(e.target.checked)}
                />{" "}
                Always turn off my video when joining
              </label>
            </div>

            {waitingStatus === "waiting" ? (
              <div
                style={{
                  background: "#f8fafd",
                  border: "1px solid #d3e3fd",
                  borderRadius: 20,
                  padding: "26px 20px 22px",
                  textAlign: "center",
                  marginTop: 10,
                  boxShadow: "0 4px 18px rgba(15, 23, 42, 0.06)",
                }}
              >
                <div
                  style={{
                    position: "relative",
                    width: 64,
                    height: 64,
                    margin: "0 auto 16px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <div
                    style={{
                      position: "absolute",
                      inset: 0,
                      borderRadius: "50%",
                      border: "3px solid #d3e3fd",
                      borderTopColor: "#1a73e8",
                      animation: "spin 1s linear infinite",
                    }}
                  />
                  <div
                    style={{
                      width: 48,
                      height: 48,
                      borderRadius: "50%",
                      background: "linear-gradient(135deg, #1a73e8, #4f46e5)",
                      color: "#ffffff",
                      fontSize: 17,
                      fontWeight: 600,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    {initials}
                  </div>
                </div>

                <div
                  style={{
                    fontSize: 18,
                    fontWeight: 600,
                    color: "#1f1f1f",
                    marginBottom: 8,
                    letterSpacing: "-0.01em",
                  }}
                >
                  {hostJoined ? "Asking to be let in…" : "Waiting for the host…"}
                </div>

                <p
                  style={{
                    fontSize: 13.5,
                    color: "#444746",
                    margin: "0 0 14px",
                    lineHeight: 1.5,
                  }}
                >
                  {hostJoined
                    ? "You'll join the call when the host lets you in."
                    : "The host hasn't joined yet. You'll be let in once the host starts the meeting and approves your request."}
                </p>

                <div
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 7,
                    background: hostJoined ? "#e6f4ea" : "#fef7e0",
                    border: `1px solid ${hostJoined ? "#ceead6" : "#fde293"}`,
                    color: hostJoined ? "#137333" : "#b06000",
                    fontSize: 12,
                    fontWeight: 600,
                    padding: "5px 12px",
                    borderRadius: 9999,
                    marginBottom: 18,
                  }}
                >
                  <span
                    style={{
                      width: 7,
                      height: 7,
                      borderRadius: "50%",
                      background: hostJoined ? "#1e8e3e" : "#f9ab00",
                      display: "inline-block",
                    }}
                  />
                  {hostJoined ? "Host is in the call" : "Host not in call yet"}
                </div>

                <button
                  type="button"
                  className="btn btn-ghost btn-block"
                  style={{
                    borderRadius: 9999,
                    height: 42,
                    fontWeight: 500,
                    background: "#ffffff",
                    color: "#1f1f1f",
                    border: "1px solid #dadce0",
                  }}
                  onClick={() => setWaitingStatus("idle")}
                >
                  Cancel
                </button>
              </div>
            ) : waitingStatus === "denied" ? (
              <div
                style={{
                  background: "#fef2f2",
                  border: "1px solid #fecaca",
                  borderRadius: 20,
                  padding: "24px 20px 20px",
                  textAlign: "center",
                  marginTop: 10,
                }}
              >
                <div
                  style={{
                    width: 48,
                    height: 48,
                    borderRadius: "50%",
                    background: "#fee2e2",
                    color: "#dc2626",
                    margin: "0 auto 12px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: 20,
                    fontWeight: 700,
                  }}
                >
                  ✕
                </div>
                <div style={{ fontSize: 17, fontWeight: 600, color: "#991b1b", marginBottom: 6 }}>
                  You can&apos;t join this video call
                </div>
                <p style={{ fontSize: 13, color: "#475569", margin: "0 0 18px", lineHeight: 1.5 }}>
                  The host denied your request to join this meeting.
                </p>
                <button
                  type="button"
                  className="btn btn-primary btn-block"
                  style={{ borderRadius: 9999, height: 42, fontWeight: 500, background: "#1a73e8", color: "#fff" }}
                  onClick={() => handleJoin(pendingWithVideoRef.current)}
                >
                  Ask to join again
                </button>
              </div>
            ) : (
              <>
                {waitingError && (
                  <div
                    style={{
                      background: "rgba(234, 67, 53, 0.14)",
                      border: "1px solid rgba(242, 139, 130, 0.4)",
                      color: "#f28b82",
                      borderRadius: 10,
                      padding: "9px 12px",
                      fontSize: 12.5,
                      marginBottom: 12,
                    }}
                  >
                    {waitingError}
                  </div>
                )}

                <button
                  type="button"
                  className="btn btn-primary btn-block btn-lg"
                  style={{
                    borderRadius: 9999,
                    background: "#1a73e8",
                    borderColor: "#1a73e8",
                    fontWeight: 500,
                    height: 46,
                    fontSize: 15,
                    boxShadow: "0 2px 10px rgba(26, 115, 232, 0.35)",
                  }}
                  disabled={isCheckingMeeting || waitingStatus === "requesting"}
                  onClick={() => handleJoin(true)}
                >
                  {waitingStatus === "requesting"
                    ? "Asking to join…"
                    : isHost
                    ? "Join now"
                    : "Ask to join"}
                </button>

                <button
                  type="button"
                  className="btn btn-ghost btn-block"
                  style={{ borderRadius: 9999, height: 42, fontWeight: 500 }}
                  disabled={isCheckingMeeting || waitingStatus === "requesting"}
                  onClick={() => handleJoin(false)}
                >
                  {isHost ? "Join without video" : "Ask to join without video"}
                </button>
              </>
            )}

            <Link className="p-back" href="/">
              <svg className="ic ic-xs">
                <use href="#i-chev-l" />
              </svg>{" "}
              Back to Home
            </Link>
          </div>
        </aside>
      </main>
    </div>
  );
}

export default function JoinLobbyPage() {
  return (
    <Suspense fallback={<div className="p-6 text-white text-center">Loading meeting preview…</div>}>
      <JoinLobbyContent />
    </Suspense>
  );
}
