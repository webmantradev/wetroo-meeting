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
    icon: "/img/wetroo-mark.svg",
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
        <link rel="icon" href="/img/wetroo-mark.svg" type="image/svg+xml" />
      </head>
      <body className="antialiased">
        <SvgSymbols />
        {children}
      </body>
    </html>
  );
}
