"use client";
import { RotateCcw, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function Error({ reset, error }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="mx-auto max-w-lg rounded-xl border border-destructive/30 bg-destructive/5 p-6 text-center">
      <TriangleAlert className="mx-auto size-6 text-destructive" />
      <h2 className="mt-3 font-semibold">Da ist etwas schiefgelaufen</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Die Daten konnten nicht geladen werden. Ist Baserow erreichbar?{error.digest ? ` (Fehler-ID ${error.digest})` : ""}
      </p>
      <Button className="mt-5" variant="outline" onClick={reset}>
        <RotateCcw /> Erneut versuchen
      </Button>
    </div>
  );
}
