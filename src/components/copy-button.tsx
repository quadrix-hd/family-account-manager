"use client";
import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

export function CopyButton({ value, label, className }: { value: string; label?: string; className?: string }) {
  const [done, setDone] = useState(false);
  if (!value) return null;
  return (
    <button
      type="button"
      aria-label={`${label ?? "Wert"} kopieren`}
      onClick={async (e) => {
        e.preventDefault();
        e.stopPropagation();
        try {
          await navigator.clipboard.writeText(value);
          setDone(true);
          toast.success(`${label ?? "Wert"} kopiert`);
          setTimeout(() => setDone(false), 1500);
        } catch {
          toast.error("Kopieren nicht möglich (nur über HTTPS/localhost)");
        }
      }}
      className={cn("inline-grid size-6 place-items-center rounded-md text-muted-foreground transition hover:bg-accent hover:text-foreground", className)}
    >
      {done ? <Check className="size-3.5 text-success" /> : <Copy className="size-3.5" />}
    </button>
  );
}
