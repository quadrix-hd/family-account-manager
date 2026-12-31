import { useEffect } from "react";
import { useSession } from "./session";

/** Sets the document title: "<page> · <app name>" (replaces Next.js page metadata). */
export function useTitle(title?: string | null) {
  const { config } = useSession();
  const app = config?.appName || "Family Accounts";
  useEffect(() => {
    document.title = title ? `${title} · ${app}` : app;
  }, [title, app]);
}
