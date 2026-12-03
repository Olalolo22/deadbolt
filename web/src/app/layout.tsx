import type { Metadata, Viewport } from "next";
import { IM_Fell_English, Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { SkipLink } from "@/components/SkipLink";
import { Grain } from "@/components/Grain";
import { Flash } from "@/components/Flash";
import { TopBar } from "@/components/TopBar";
import { Toast } from "@/components/Toast";
import { DeadBoltProvider } from "@/lib/store/DeadBoltProvider";
import { PlatesCredit } from "@/components/PlatesCredit";
import { Raven } from "@/components/Raven";

const fell = IM_Fell_English({
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
  variable: "--font-fell",
  display: "swap",
});
const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});
const mono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "600"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "DeadBolt",
  description:
    "Zero-custody digital succession: 1979 cryptography, a Web2 heartbeat and an on-chain clock.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#07090a",
  colorScheme: "dark",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${fell.variable} ${inter.variable} ${mono.variable}`}>
      <body>
        <DeadBoltProvider>
        <SkipLink />
        <Grain />
        <Flash />
        <TopBar />
        <main id="app" tabIndex={-1}>
          {children}
        </main>
        <PlatesCredit />
        <Toast />
        <Raven />
        </DeadBoltProvider>
      </body>
    </html>
  );
}
