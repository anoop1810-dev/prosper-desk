import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import "@fontsource/instrument-serif/400.css";
import "./globals.css";
import { DataProvider } from "@/components/data";
import { Shell } from "@/components/shell";
import { Toaster } from "@/components/ui";

export const metadata: Metadata = {
  title: "Day Trader · Prosper AI",
  description: "AI-assisted day trading research and paper trading. Educational tool. Not financial advice.",
  icons: { icon: "/icon.svg" },
};
export const viewport: Viewport = { themeColor: "#0a0a0b", colorScheme: "dark" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <body>
        <DataProvider>
          <Shell>{children}</Shell>
          <Toaster />
        </DataProvider>
      </body>
    </html>
  );
}
