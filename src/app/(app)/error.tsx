"use client";
import { RotateCcw, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n/client";

export default function Error({ reset, error }: { error: Error & { digest?: string }; reset: () => void }) {
  const t = useT();
  return (
    <div className="mx-auto max-w-lg rounded-xl border border-destructive/30 bg-destructive/5 p-6 text-center">
      <TriangleAlert className="mx-auto size-6 text-destructive" />
      <h2 className="mt-3 font-semibold">{t.shell.error.title}</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        {t.shell.error.body}{error.digest ? t.shell.error.errorId(error.digest) : ""}
      </p>
      <Button className="mt-5" variant="outline" onClick={reset}>
        <RotateCcw /> {t.common.retry}
      </Button>
    </div>
  );
}
