"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { Archive, ArchiveRestore, Copy, ExternalLink, Pencil, Trash2, MoreHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { deleteAccounts, duplicateAccount, setArchived } from "@/app/actions/accounts";

export function AccountActions({ id, archived, loginUrl }: { id: number; archived: boolean; loginUrl: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-wrap gap-2">
      {loginUrl ? (
        <Button asChild variant="outline">
          <a href={loginUrl} target="_blank" rel="noopener noreferrer"><ExternalLink />Login öffnen</a>
        </Button>
      ) : null}
      <Button asChild><Link href={`/accounts/${id}/edit`}><Pencil />Bearbeiten</Link></Button>
      <Button
        variant="outline"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await setArchived([id], !archived);
            if (r.ok) toast.success(r.message);
            else toast.error(r.error);
            router.refresh();
          })
        }
      >
        {archived ? <><ArchiveRestore />Wiederherstellen</> : <><Archive />Archivieren</>}
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild><Button variant="outline" size="icon" aria-label="Weitere Aktionen"><MoreHorizontal /></Button></DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem
            onSelect={() =>
              start(async () => {
                const r = await duplicateAccount(id);
                if (r.ok && r.data) {
                  toast.success(r.message);
                  router.push(`/accounts/${r.data.id}/edit`);
                } else if (!r.ok) toast.error(r.error);
              })
            }
          >
            <Copy />Duplizieren
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <ConfirmDialog
        trigger={<Button variant="outline" size="icon" className="text-destructive" aria-label="Löschen"><Trash2 /></Button>}
        title="Account löschen?"
        description="Der Account wird in Baserow gelöscht (dort einige Tage im Papierkorb wiederherstellbar). Aktive Freigabe-Links dazu werden widerrufen. Tipp: Archivieren behält die Daten."
        onConfirm={() =>
          start(async () => {
            const r = await deleteAccounts([id]);
            if (r.ok) {
              toast.success(r.message);
              router.push("/accounts");
              router.refresh();
            } else toast.error(r.error);
          })
        }
      />
    </div>
  );
}
