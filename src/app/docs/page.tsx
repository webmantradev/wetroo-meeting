"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import Script from "next/script";

export default function SwaggerDocsPage() {
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    // When SwaggerUIBundle is ready on window, initialize it
    const initSwagger = () => {
      const win = window as any;
      if (win.SwaggerUIBundle) {
        win.ui = win.SwaggerUIBundle({
          url: "/api/docs",
          dom_id: "#swagger-ui",
          deepLinking: true,
          presets: [
            win.SwaggerUIBundle.presets.apis,
            win.SwaggerUIStandalonePreset || win.SwaggerUIBundle.SwaggerUIStandalonePreset,
          ],
          layout: "BaseLayout",
          docExpansion: "list",
          defaultModelsExpandDepth: 1,
          filter: true,
        });
        setIsReady(true);
      }
    };

    if ((window as any).SwaggerUIBundle) {
      initSwagger();
    } else {
      const interval = setInterval(() => {
        if ((window as any).SwaggerUIBundle) {
          clearInterval(interval);
          initSwagger();
        }
      }, 100);
      return () => clearInterval(interval);
    }
  }, []);

  return (
    <div style={{ minHeight: "100vh", background: "#f8fafc", color: "#0f172a" }}>
      {/* Swagger UI styles */}
      <link rel="stylesheet" href="/swagger-ui/swagger-ui.css" />

      {/* Header bar */}
      <header
        style={{
          background: "#071428",
          color: "#fff",
          padding: "14px 24px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          boxShadow: "0 2px 10px rgba(0,0,0,0.15)",
          position: "sticky",
          top: 0,
          zIndex: 100,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
          <Link
            href="/"
            style={{
              display: "flex",
              alignItems: "center",
              gap: "8px",
              color: "#fff",
              textDecoration: "none",
              fontWeight: 700,
              fontSize: "18px",
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/img/wetroo-logo.png"
              alt="Wetroo Meet"
              width="32"
              height="32"
              style={{ objectFit: "contain", borderRadius: "6px" }}
            />
            <span>wetroo meet</span>
          </Link>
          <span
            style={{
              background: "#2563eb",
              color: "#fff",
              fontSize: "11px",
              fontWeight: 700,
              padding: "2px 8px",
              borderRadius: "99px",
              letterSpacing: "0.05em",
              textTransform: "uppercase",
            }}
          >
            API Docs
          </span>
          <span
            style={{
              color: "#94a3b8",
              fontSize: "13px",
              marginLeft: "8px",
            }}
          >
            OpenAPI 3.0.3 &middot; LiveKit SFU &middot; MySQL
          </span>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
          <a
            href="/api/docs"
            target="_blank"
            rel="noreferrer"
            style={{
              color: "#cbd5e1",
              fontSize: "13px",
              textDecoration: "none",
              background: "rgba(255,255,255,0.08)",
              padding: "6px 12px",
              borderRadius: "8px",
              border: "1px solid rgba(255,255,255,0.12)",
              transition: "background 0.2s",
            }}
          >
            Raw JSON Spec
          </a>
          <Link
            href="/"
            style={{
              background: "#2563eb",
              color: "#fff",
              fontSize: "13px",
              fontWeight: 600,
              textDecoration: "none",
              padding: "6px 14px",
              borderRadius: "8px",
              transition: "background 0.2s",
            }}
          >
            &larr; Back to Wetroo Meet
          </Link>
        </div>
      </header>

      {/* Main Swagger UI Container */}
      <main style={{ maxWidth: "1280px", margin: "0 auto", padding: "20px" }}>
        {!isReady && (
          <div
            style={{
              textAlign: "center",
              padding: "60px 0",
              color: "#64748b",
              fontSize: "15px",
            }}
          >
            Loading Wetroo Meet API Documentation...
          </div>
        )}
        <div id="swagger-ui" />
      </main>

      {/* Scripts from local public distribution */}
      <Script
        src="/swagger-ui/swagger-ui-bundle.js"
        strategy="afterInteractive"
        onLoad={() => {
          const win = window as any;
          if (win.SwaggerUIBundle) {
            win.ui = win.SwaggerUIBundle({
              url: "/api/docs",
              dom_id: "#swagger-ui",
              deepLinking: true,
              presets: [
                win.SwaggerUIBundle.presets.apis,
                win.SwaggerUIStandalonePreset || win.SwaggerUIBundle.SwaggerUIStandalonePreset,
              ],
              layout: "BaseLayout",
              docExpansion: "list",
              defaultModelsExpandDepth: 1,
              filter: true,
            });
            setIsReady(true);
          }
        }}
      />
      <Script
        src="/swagger-ui/swagger-ui-standalone-preset.js"
        strategy="afterInteractive"
      />
    </div>
  );
}
