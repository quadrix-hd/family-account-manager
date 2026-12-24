"use client";
import { Lock, LockOpen, ShieldPlus } from "lucide-react";
import { cn } from "@/lib/utils";
import { Tooltip } from "@/components/ui/misc";
import { useVault } from "./vault-provider";

export function VaultIndicator({ collapsed }: { collapsed: boolean }) {
  const { status, lock, ensureUnlocked } = useVault();
  if (status === "loading" || status === "disabled") return null;
  if (status === "error")
    return (
      <button onClick={() => void ensureUnlocked()} className="flex h-9 w-full items-center gap-2 rounded-lg border border-warning/30 px-2.5 text-[12px] text-warning">
        <Lock className="size-4 shrink-0" />{!collapsed ? "Tresor nicht erreichbar – erneut" : null}
      </button>
    );
  const unlocked = status === "unlocked";
  const label = unlocked ? "Tresor entsperrt – klicken zum Sperren" : status === "uninitialized" ? "Tresor einrichten" : "Tresor gesperrt – klicken zum Entsperren";
  const Icon = unlocked ? LockOpen : status === "uninitialized" ? ShieldPlus : Lock;
  return (
    <Tooltip content={label} side="right">
      <button
        onClick={() => (unlocked ? lock() : void ensureUnlocked())}
        className={cn(
          "flex h-9 w-full items-center gap-3 rounded-lg border px-2.5 text-[13px] font-medium transition",
          unlocked ? "border-success/30 bg-success/10 text-success hover:bg-success/15" : "border-border bg-card/40 text-muted-foreground hover:text-foreground",
          collapsed && "w-9 justify-center px-0",
        )}
        aria-label={label}
      >
        <Icon className="size-4 shrink-0" />
        {!collapsed ? <span className="flex-1 truncate text-left">{unlocked ? "Tresor entsperrt" : status === "uninitialized" ? "Tresor einrichten" : "Tresor gesperrt"}</span> : null}
      </button>
    </Tooltip>
  );
}
