"use client";
import * as React from "react";
import { Dialog as D } from "radix-ui";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/client";

export const Sheet = D.Root;
export const SheetTrigger = D.Trigger;
export const SheetClose = D.Close;

export function SheetContent({ className, children, ...props }: React.ComponentProps<typeof D.Content>) {
  const t = useT();
  return (
    <D.Portal>
      <D.Overlay className="fixed inset-0 z-50 bg-black/50 data-[state=open]:animate-fade-in" />
      <D.Content
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex h-full w-72 flex-col border-r bg-sidebar shadow-2xl transition-transform data-[state=closed]:-translate-x-full data-[state=open]:animate-[slide-in_0.25s_ease-out]",
          className,
        )}
        {...props}
      >
        <D.Title className="sr-only">{t.shell.navigation}</D.Title>
        {children}
      </D.Content>
    </D.Portal>
  );
}
