"use client";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { logoutOtherSessions } from "@/app/actions/auth";
import { useT } from "@/lib/i18n/client";

export function SessionsActions({ others }: { others: number }) {
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={pending || others === 0}
      onClick={() =>
        start(async () => {
          const r = await logoutOtherSessions();
          toast.success(t.settings.sessions.loggedOut(r.count));
          router.refresh();
        })
      }
    >
      <LogOut />{t.settings.sessions.logoutOthers}
    </Button>
  );
}
