import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "react-router";
import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "./index.css";
import { router } from "./router";
import { ThemeProvider } from "@/components/theme";
import { I18nProvider } from "@/lib/i18n/client";
import { SessionProvider, useSession } from "@/lib/session";
import { Toaster } from "sonner";
import { TooltipProvider } from "@/components/ui/misc";

function WithLocale() {
  const { config, loading } = useSession();
  if (loading) return null;
  return (
    <I18nProvider defaultLocale={config?.defaultLocale}>
      <TooltipProvider>
        <RouterProvider router={router} />
        <Toaster position="bottom-right" theme="system" toastOptions={{ className: "!rounded-lg !border !bg-popover !text-popover-foreground" }} />
      </TooltipProvider>
    </I18nProvider>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ThemeProvider>
      <SessionProvider>
        <WithLocale />
      </SessionProvider>
    </ThemeProvider>
  </StrictMode>,
);
