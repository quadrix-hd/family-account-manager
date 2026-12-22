"use client";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { logoutOtherSessions } from "@/app/actions/auth";

export function SessionsActions({ others }: { others: number }) {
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
          toast.success(`${r.count} andere Sitzung(en) abgemeldet`);
          router.refresh();
        })
      }
    >
      <LogOut />Alle anderen abmelden
    </Button>
  );
}
