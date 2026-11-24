import type { Metadata } from "next";
import { Chakra_Petch } from "next/font/google";

const chakraPetch = Chakra_Petch({
  subsets: ["latin"],
  weight: ["600", "700"],
  style: ["normal", "italic"],
  variable: "--font-chakra",
  display: "swap"
});
import { Suspense } from "react";
import { PlaytestFeedbackButton } from "@/components/PlaytestFeedbackButton";
import "./globals.css";

export const metadata: Metadata = {
  title: "AniMatch",
  description: "两两对决，排出你的番剧榜单。",
  icons: {
    icon: "/brand/animatch-logo-icon.png",
    apple: "/brand/animatch-logo-icon.png"
  }
};

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN" className={chakraPetch.variable}>
      <body>
        {children}
        <Suspense fallback={null}>
          <PlaytestFeedbackButton />
        </Suspense>
      </body>
    </html>
  );
}
