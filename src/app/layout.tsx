import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import { Toaster } from "sonner";
import { ThemeProvider } from "@/components/theme";
import { TooltipProvider } from "@/components/ui/misc";
import "./globals.css";
import { headers } from "next/headers";

export const metadata: Metadata = {
  title: { default: process.env.APP_NAME || "Family Accounts", template: `%s · ${process.env.APP_NAME || "Family Accounts"}` },
  description: "Zentrale Verwaltung der Familien-Accounts",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#0d0d12" },
    { media: "(prefers-color-scheme: light)", color: "#fafafb" },
  ],
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <html lang="de" suppressHydrationWarning className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <body className="min-h-dvh font-sans antialiased">
        <ThemeProvider nonce={nonce}>
          <TooltipProvider>
            {children}
            <Toaster position="bottom-right" theme="system" toastOptions={{ className: "!rounded-lg !border !bg-popover !text-popover-foreground" }} />
          </TooltipProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
