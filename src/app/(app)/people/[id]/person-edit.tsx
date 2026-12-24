"use client";
import { useState } from "react";
import { Pencil } from "lucide-react";
import Link from "next/link";
import { Plus } from "lucide-react";
import type { Person } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { PersonDialog } from "@/components/entity-dialogs";
import { useT } from "@/lib/i18n/client";

export function PersonEditButton({ person, avatar }: { person: Person; avatar: string | null }) {
  const [open, setOpen] = useState(false);
  const t = useT();
  return (
    <div className="flex gap-2">
      <Button asChild variant="outline"><Link href={`/accounts/new?person=${person.id}`}><Plus />{t.people.detail.newAccount}</Link></Button>
      <Button onClick={() => setOpen(true)}><Pencil />{t.common.edit}</Button>
      {open ? <PersonDialog person={person} avatarUrl={avatar} open={open} onOpenChange={setOpen} /> : null}
    </div>
  );
}
