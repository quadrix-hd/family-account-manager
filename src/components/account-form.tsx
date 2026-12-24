"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Loader2, Save, KeyRound, UserRound, ShieldCheck, LifeBuoy, StickyNote, Info, LockKeyhole } from "lucide-react";
import { saveAccount } from "@/app/actions/accounts";
import { saveAccountSecret } from "@/app/actions/vault";
import { SecretEditor, isSecretEmpty, useSecretEditor } from "./vault/secret-editor";
import { useVault } from "./vault/vault-provider";
import { isValidTotp } from "@/lib/crypto/totp";
import { ACCOUNT_STATUS, PASSWORD_STATUS, TWO_FACTOR_STATUS } from "@/lib/baserow/schema";
import type { Account, ActionResult } from "@/lib/types";
import type { LookupOptions } from "@/lib/domain/view-models";
import { Button } from "./ui/button";
import { Field, Input, NativeSelect, Textarea } from "./ui/input";
import { Card } from "./ui/card";

function Section({ icon: Icon, title, description, children }: { icon: React.ElementType; title: string; description: string; children: React.ReactNode }) {
  return (
    <Card className="grid gap-5 p-5 md:grid-cols-[220px_1fr] md:gap-8">
      <div>
        <div className="flex items-center gap-2 text-sm font-semibold"><Icon className="size-4 text-primary" />{title}</div>
        <p className="mt-1 text-[13px] text-muted-foreground">{description}</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
    </Card>
  );
}

export function AccountForm({ account, lookups, defaults = {} }: { account?: Account; lookups: LookupOptions; defaults?: { person?: string } }) {
  const router = useRouter();
  const vault = useVault();
  const [state, setState] = useState<ActionResult<{ id: number }> | null>(null);
  const [pending, startTransition] = useTransition();
  const [providerId, setProviderId] = useState(account?.provider ? String(account.provider.id) : "");
  const [categoryId, setCategoryId] = useState(account?.category ? String(account.category.id) : "");
  const [name, setName] = useState(account?.name ?? "");
  const provider = lookups.providers.find((p) => String(p.id) === providerId);
  const err = state && !state.ok ? state.fieldErrors : undefined;
  const editor = useSecretEditor(account?.id ?? null, account?.secret || null);
  const busy = useRef(false);
  // Wurde ein neuer Account schon angelegt, das Secret aber nicht gespeichert, wird beim nächsten
  // Versuch DIESE Zeile aktualisiert statt eine zweite anzulegen.
  const savedId = useRef<number | null>(account?.id ?? null);

  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy.current) return; // Doppelklick / doppeltes Enter
    const fd = new FormData(e.currentTarget);
    const totp = editor.state.values.totp;
    if (editor.state.dirty && totp && !isValidTotp(totp)) {
      toast.error("Das 2FA-Secret ist ungültig – bitte korrigieren oder leeren.");
      return;
    }
    busy.current = true;
    try {
      await submit(fd);
    } finally {
      busy.current = false;
    }
  };

  const submit = async (fd: FormData) => {
    // Geänderte Zugangsdaten, aber Tresor inzwischen gesperrt (Auto-Lock)? Erst entsperren statt still zu verwerfen.
    // Bewusst VOR startTransition: Ein Dialog, der in einer Transition geöffnet wird, erscheint erst nach deren Ende.
    if (editor.state.dirty && !(await vault.ensureUnlocked())) {
      toast.error("Tresor ist gesperrt – bitte entsperren, sonst gehen die eingegebenen Zugangsdaten verloren.");
      return;
    }
    await new Promise<void>((done) => startTransition(async () => {
      try {
      const r = await saveAccount(savedId.current, null, fd);
      setState(r);
      if (!r.ok || !r.data) return void toast.error(r.ok ? "Fehler" : r.error);
      const id = r.data.id;
      savedId.current = id;
      // Geheimnisse erst NACH dem Speichern verschlüsseln: die Zeilen-ID ist Teil der Verschlüsselung (AAD)
      if (editor.state.dirty) {
        try {
          const empty = isSecretEmpty(editor.state.values);
          const envelope = empty ? "" : await vault.encrypt(id, editor.state.values);
          const r2 = await saveAccountSecret(id, envelope, !!editor.state.values.password);
          if (!r2.ok) throw new Error(r2.error);
        } catch (x) {
          // Im Formular bleiben – eingegebene Zugangsdaten bleiben erhalten, erneutes Speichern aktualisiert denselben Account
          toast.error(`Account gespeichert, Zugangsdaten aber NICHT: ${(x as Error).message}. Bitte erneut speichern.`);
          return;
        }
      }
      toast.success(r.message ?? "Gespeichert");
      router.push(`/accounts/${id}`);
      router.refresh();
      } finally {
        done();
      }
    }));
  };

  const onProvider = (v: string) => {
    setProviderId(v);
    const p = lookups.providers.find((x) => String(x.id) === v);
    // Komfort: Kategorie & Name aus Anbieter übernehmen, wenn noch leer
    if (p?.categoryId && !categoryId) setCategoryId(String(p.categoryId));
    if (p && !name.trim()) setName(p.name);
  };

  return (
    <form onSubmit={onSubmit} className="grid gap-4" noValidate>
      <Section icon={KeyRound} title="Account" description="Um welchen Dienst geht es und wem gehört der Account?">
        <Field label="Account-Name *" htmlFor="name" error={err?.name} className="sm:col-span-2">
          <Input id="name" name="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="z. B. Amazon – Mama" required aria-invalid={!!err?.name} />
        </Field>
        <Field label="Anbieter" htmlFor="provider" hint={lookups.providers.length ? undefined : "Noch keine Anbieter – unter „Anbieter“ anlegen."}>
          <NativeSelect id="provider" name="provider" value={providerId} onChange={(e) => onProvider(e.target.value)}>
            <option value="">– kein Anbieter –</option>
            {lookups.providers.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </NativeSelect>
        </Field>
        <Field label="Kategorie" htmlFor="category">
          <NativeSelect id="category" name="category" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            <option value="">– keine –</option>
            {lookups.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </NativeSelect>
        </Field>
        <Field label="Zugehörige Person" htmlFor="person" error={err?.person}>
          <NativeSelect id="person" name="person" defaultValue={account?.person ? String(account.person.id) : defaults.person ?? ""}>
            <option value="">– unbekannt –</option>
            {lookups.persons.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </NativeSelect>
        </Field>
        <Field label="Accountstatus" htmlFor="accountStatus">
          <NativeSelect id="accountStatus" name="accountStatus" defaultValue={account?.accountStatus ?? "Aktiv"}>
            <option value="">– nicht gesetzt –</option>
            {ACCOUNT_STATUS.map((s) => <option key={s} value={s}>{s}</option>)}
          </NativeSelect>
        </Field>
      </Section>

      <Section icon={UserRound} title="Login-Daten" description="Womit meldet man sich an? Leer lassen, wenn unbekannt – die App markiert es.">
        <Field label="Login-E-Mail" htmlFor="loginEmail" error={err?.loginEmail}>
          <Input id="loginEmail" name="loginEmail" type="email" defaultValue={account?.loginEmail} placeholder="name@example.com" autoComplete="off" aria-invalid={!!err?.loginEmail} />
        </Field>
        <Field label="Benutzername" htmlFor="username" error={err?.username}>
          <Input id="username" name="username" defaultValue={account?.username} autoComplete="off" />
        </Field>
        <Field label="Login-URL" htmlFor="loginUrl" error={err?.loginUrl} hint={provider?.loginUrl ? `Leer = vom Anbieter: ${provider.loginUrl}` : undefined} className="sm:col-span-2">
          <Input id="loginUrl" name="loginUrl" defaultValue={account?.loginUrl} placeholder={provider?.loginUrl || "https://…"} aria-invalid={!!err?.loginUrl} />
        </Field>
        <Field label="Kunden- / Vertragsnummer" htmlFor="customerNumber" error={err?.customerNumber} className="sm:col-span-2">
          <Input id="customerNumber" name="customerNumber" defaultValue={account?.customerNumber} autoComplete="off" />
        </Field>
      </Section>

      <Section icon={LockKeyhole} title="Zugangsdaten (verschlüsselt)" description="Ende-zu-Ende verschlüsselt mit deinem Master-Passwort. Server und Baserow sehen nur Chiffretext.">
        <SecretEditor editor={editor} hadSecret={!!account?.hasSecret} />
      </Section>

      <Section icon={ShieldCheck} title="Sicherheit" description="Status und optional ein Verweis auf einen externen Passwortmanager.">
        <Field label="Passwortstatus" htmlFor="passwordStatus">
          <NativeSelect id="passwordStatus" name="passwordStatus" defaultValue={account?.passwordStatus ?? ""}>
            <option value="">– unbekannt –</option>
            {PASSWORD_STATUS.map((s) => <option key={s} value={s}>{s}</option>)}
          </NativeSelect>
        </Field>
        <Field label="2FA-Status" htmlFor="twoFactorStatus">
          <NativeSelect id="twoFactorStatus" name="twoFactorStatus" defaultValue={account?.twoFactorStatus ?? ""}>
            <option value="">– nicht gesetzt –</option>
            {TWO_FACTOR_STATUS.map((s) => <option key={s} value={s}>{s}</option>)}
          </NativeSelect>
        </Field>
        <Field label="Passwortmanager-Verweis" htmlFor="passwordManagerRef" error={err?.passwordManagerRef} className="sm:col-span-2" hint="Optional, z. B. Link auf einen Vaultwarden-Eintrag">
          <Input id="passwordManagerRef" name="passwordManagerRef" defaultValue={account?.passwordManagerRef} autoComplete="off" />
        </Field>
        <div className="flex items-start gap-2 rounded-lg border border-primary/20 bg-primary/5 p-3 text-xs text-muted-foreground sm:col-span-2">
          <Info className="mt-0.5 size-3.5 shrink-0 text-primary" />
          Ist ein Passwort im Tresor hinterlegt, setzt die App den Status automatisch auf „Im Tresor gespeichert“.
        </div>
      </Section>

      <Section icon={LifeBuoy} title="Recovery" description="Wie kommt man wieder rein, wenn das Passwort weg ist?">
        <Field label="Recovery-Methode / -Informationen" htmlFor="recovery" error={err?.recovery} className="sm:col-span-2" hint="z. B. Wiederherstellungs-E-Mail, Telefonnummer, wo die Backup-Codes liegen">
          <Textarea id="recovery" name="recovery" defaultValue={account?.recovery} rows={3} />
        </Field>
      </Section>

      <Section icon={StickyNote} title="Notizen" description="Alles Weitere, z. B. Kündigungsfristen oder Besonderheiten.">
        <Field label="Notizen" htmlFor="notes" error={err?.notes} className="sm:col-span-2">
          <Textarea id="notes" name="notes" defaultValue={account?.notes} rows={4} />
        </Field>
      </Section>

      <div className="sticky bottom-0 z-10 -mx-1 flex items-center justify-end gap-2 border-t bg-background/85 px-1 py-3 backdrop-blur">
        {state && !state.ok ? <p className="mr-auto text-sm text-destructive">{state.error}</p> : null}
        <Button asChild variant="ghost"><Link href={account ? `/accounts/${account.id}` : "/accounts"}>Abbrechen</Link></Button>
        <Button type="submit" disabled={pending}>
          {pending ? <Loader2 className="animate-spin" /> : <Save />}
          {account ? "Speichern" : "Account anlegen"}
        </Button>
      </div>
    </form>
  );
}
