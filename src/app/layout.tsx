import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import { Toaster } from "sonner";
import { ThemeProvider } from "@/components/theme";
import { TooltipProvider } from "@/components/ui/misc";
import "./globals.css";
import { headers } from "next/headers";
import { I18nProvider } from "@/lib/i18n/client";
import { getLocale } from "@/lib/i18n/server";

export const metadata: Metadata = {
  title: { default: process.env.APP_NAME || "Family Accounts", template: `%s · ${process.env.APP_NAME || "Family Accounts"}` },
  description: "Family account manager",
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
  const locale = await getLocale();
  return (
    <html lang={locale} suppressHydrationWarning className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <body className="min-h-dvh font-sans antialiased">
        <ThemeProvider nonce={nonce}>
          <I18nProvider locale={locale}>
          <TooltipProvider>
            {children}
            <Toaster position="bottom-right" theme="system" toastOptions={{ className: "!rounded-lg !border !bg-popover !text-popover-foreground" }} />
          </TooltipProvider>
          </I18nProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
