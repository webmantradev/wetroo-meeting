import type { Metadata } from "next";
import "@/styles/wetroo.css";
import "@/styles/gmeet.css";
import "@/styles/meeting.css";
import "@/styles/whiteboard.css";
import "@/styles/join.css";
import "./globals.css";
import SvgSymbols from "@/components/common/SvgSymbols";

export const metadata: Metadata = {
  title: "Wetroo Meet",
  description: "Real-time Video Meetings & Interactive Vector Whiteboard",
  icons: {
    icon: "/img/wetroo-logo.png",
    shortcut: "/img/wetroo-logo.png",
    apple: "/img/wetroo-logo.png",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <head>
        <link rel="icon" href="/img/wetroo-logo.png" type="image/png" />
        <link rel="apple-touch-icon" href="/img/wetroo-logo.png" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="antialiased">
        <SvgSymbols />
        {children}
      </body>
    </html>
  );
}
