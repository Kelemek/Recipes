import type { Metadata, Viewport } from "next";
import { Fraunces, Source_Sans_3 } from "next/font/google";
import { Header } from "@/components/header";
import { ThemeSync } from "@/components/theme-sync";
import { themeBootScript } from "@/domain/theme";
import { hasSession } from "@/server/session";
import "./globals.css";

const fraunces = Fraunces({
  subsets: ["latin"],
  variable: "--font-fraunces",
  display: "swap",
});

const sourceSans = Source_Sans_3({
  subsets: ["latin"],
  variable: "--font-source-sans",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Larson recipes",
  description: "Family recipe search, meal planner, grocery list, and restaurant orders.",
};

export const viewport: Viewport = {
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f6f1e7" },
    { media: "(prefers-color-scheme: dark)", color: "#1e1a15" },
  ],
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const signedIn = await hasSession();
  return (
    <html lang="en" className={`${fraunces.variable} ${sourceSans.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeBootScript() }} />
      </head>
      <body className="flex min-h-screen flex-col bg-paper font-sans text-ink antialiased">
        <ThemeSync />
        {signedIn ? <Header /> : null}
        <div
          className={`mx-auto flex w-full min-w-0 max-w-5xl flex-1 flex-col px-4 pt-[calc(1.5rem+env(safe-area-inset-top))] ${
            signedIn ? "pb-[calc(4.75rem+env(safe-area-inset-bottom))] md:pb-6" : "pb-6"
          }`}
        >
          {children}
        </div>
      </body>
    </html>
  );
}
