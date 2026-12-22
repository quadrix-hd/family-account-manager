"use client";
import { useState } from "react";
import { Pencil } from "lucide-react";
import Link from "next/link";
import { Plus } from "lucide-react";
import type { Person } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { PersonDialog } from "@/components/entity-dialogs";

export function PersonEditButton({ person, avatar }: { person: Person; avatar: string | null }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex gap-2">
      <Button asChild variant="outline"><Link href={`/accounts/new?person=${person.id}`}><Plus />Account</Link></Button>
      <Button onClick={() => setOpen(true)}><Pencil />Bearbeiten</Button>
      {open ? <PersonDialog person={person} avatarUrl={avatar} open={open} onOpenChange={setOpen} /> : null}
    </div>
  );
}
