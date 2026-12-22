"use client";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { clearCache } from "@/app/actions/auth";

export function SettingsActions() {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <div className="mt-5 flex flex-wrap gap-2">
      <Button
        variant="outline"
        size="sm"
        disabled={pending}
        onClick={() =>
          start(async () => {
            await clearCache();
            router.refresh();
            toast.success("Daten neu aus Baserow geladen");
          })
        }
      >
        <RefreshCw className={pending ? "animate-spin" : ""} />
        Cache leeren &amp; neu laden
      </Button>
    </div>
  );
}
