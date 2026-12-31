import { Link, useNavigate } from "react-router";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Loader2, Save, KeyRound, UserRound, ShieldCheck, LifeBuoy, StickyNote, Info, LockKeyhole } from "lucide-react";
import { api, ApiError, type AccountInput } from "@/lib/api";
import { useData } from "@/lib/data";
import { errorMessage, fieldErrors } from "@/lib/errors";
import { SecretEditor, isSecretEmpty, useSecretEditor } from "./vault/secret-editor";
import { useVault } from "./vault/vault-provider";
import { isValidTotp } from "@/lib/crypto/totp";
import { ACCOUNT_STATUS, PASSWORD_STATUS, TWO_FACTOR_STATUS } from "@/lib/options";
import { useT } from "@/lib/i18n/client";
import { optionLabel } from "@/lib/i18n/dictionary";
import type { Account } from "@/lib/types";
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

/** Lenient URL like v1: "amazon.de/login" becomes "https://amazon.de/login". */
function normalizeUrl(v: string): string {
  const s = v.trim();
  return s && !/^https?:\/\//i.test(s) ? `https://${s}` : s;
}

const optId = (v: FormDataEntryValue | null) => (v ? Number(v) || null : null);
const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

/** Form values → API payload (field names of docs/dev/v2-design.md). */
function toInput(fd: FormData, archived: boolean): AccountInput {
  return {
    name: str(fd, "name"),
    providerId: optId(fd.get("provider")),
    personId: optId(fd.get("person")),
    categoryId: optId(fd.get("category")),
    loginUrl: normalizeUrl(str(fd, "loginUrl")),
    username: str(fd, "username"),
    loginEmail: str(fd, "loginEmail"),
    customerNumber: str(fd, "customerNumber"),
    passwordStatus: str(fd, "passwordStatus") || null,
    twoFactorStatus: str(fd, "twoFactorStatus") || null,
    accountStatus: str(fd, "accountStatus") || null,
    recovery: str(fd, "recovery"),
    passwordManagerRef: str(fd, "passwordManagerRef"),
    notes: str(fd, "notes"),
    archived,
  };
}

/** API field names → form field names */
const FIELD_ALIASES: Record<string, string> = { providerId: "provider", personId: "person", categoryId: "category" };

type FormError = { message: string; fields: Record<string, string[]> };

/**
 * `envelope`: the account's encrypted secret (GET /api/accounts/{id}); render the form only once it is loaded.
 */
export function AccountForm({
  account, envelope = null, lookups, defaults = {},
}: { account?: Account; envelope?: string | null; lookups: LookupOptions; defaults?: { person?: string } }) {
  const navigate = useNavigate();
  const { refresh } = useData();
  const t = useT();
  const L = t.accountForm;
  const vault = useVault();
  const [formError, setFormError] = useState<FormError | null>(null);
  const [pending, startTransition] = useTransition();
  const [providerId, setProviderId] = useState(account?.provider ? String(account.provider.id) : "");
  const [categoryId, setCategoryId] = useState(account?.category ? String(account.category.id) : "");
  const [name, setName] = useState(account?.name ?? "");
  const provider = lookups.providers.find((p) => String(p.id) === providerId);
  const err = formError?.fields;
  const editor = useSecretEditor(account?.id ?? null, envelope || null);
  const busy = useRef(false);
  // If a new account was already created but its secret was not saved, the next attempt
  // updates THIS row instead of creating a second one.
  const savedId = useRef<number | null>(account?.id ?? null);

  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy.current) return; // double click / double Enter
    const fd = new FormData(e.currentTarget);
    const totp = editor.state.values.totp;
    if (editor.state.dirty && totp && !isValidTotp(totp)) {
      toast.error(L.invalidTotp);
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
    // Credentials changed but the vault got locked in the meantime (auto-lock)? Unlock first instead of silently discarding.
    // Deliberately BEFORE startTransition: a dialog opened inside a transition only appears once it has finished.
    if (editor.state.dirty && !(await vault.ensureUnlocked())) {
      toast.error(L.vaultLocked);
      return;
    }
    await new Promise<void>((done) => startTransition(async () => {
      try {
        const input = toInput(fd, account?.archived ?? false);
        let id: number;
        try {
          const r = savedId.current
            ? await api.updateAccount(savedId.current, input)
            : await api.createAccount(input);
          id = r.account.id;
        } catch (x) {
          const fe = fieldErrors(t, x) ?? {};
          const fields: Record<string, string[]> = {};
          for (const [k, v] of Object.entries(fe)) fields[FIELD_ALIASES[k] ?? k] = v;
          const message = Object.keys(fields).length ? t.errors.checkMarkedFields : errorMessage(t, x);
          setFormError({ message, fields });
          toast.error(message);
          return;
        }
        const created = !savedId.current;
        savedId.current = id;
        setFormError(null);
        // Encrypt secrets only AFTER saving: the account ID is part of the encryption (AAD)
        if (editor.state.dirty) {
          try {
            const empty = isSecretEmpty(editor.state.values);
            const env = empty ? "" : await vault.encrypt(id, editor.state.values);
            const hasPassword = !!editor.state.values.password;
            // Same status rules as v1: a stored password means "vault" (unless a reset is pending)
            const current = input.passwordStatus;
            const status = hasPassword && env && current !== "reset" ? "vault" : (!hasPassword || !env) && current === "vault" ? "unknown" : undefined;
            await api.saveSecret(id, env, status);
          } catch (x) {
            // Stay in the form – entered credentials are kept, saving again updates the same account
            toast.error(L.secretNotSaved(x instanceof ApiError || !(x instanceof Error) ? errorMessage(t, x) : x.message));
            void refresh();
            return;
          }
        }
        toast.success(created ? t.errors.actions.accountCreated : t.errors.actions.accountSaved);
        await refresh();
        navigate(`/accounts/${id}`);
      } finally {
        done();
      }
    }));
  };

  const onProvider = (v: string) => {
    setProviderId(v);
    const p = lookups.providers.find((x) => String(x.id) === v);
    // Convenience: take category & name from the provider if still empty
    if (p?.categoryId && !categoryId) setCategoryId(String(p.categoryId));
    if (p && !name.trim()) setName(p.name);
  };

  return (
    <form onSubmit={onSubmit} className="grid gap-4" noValidate>
      <Section icon={KeyRound} title={L.sectionAccount} description={L.sectionAccountDescription}>
        <Field label={L.name} htmlFor="name" error={err?.name} className="sm:col-span-2">
          <Input id="name" name="name" value={name} onChange={(e) => setName(e.target.value)} placeholder={L.namePlaceholder} required aria-invalid={!!err?.name} />
        </Field>
        <Field label={L.provider} htmlFor="provider" hint={lookups.providers.length ? undefined : L.noProvidersHint}>
          <NativeSelect id="provider" name="provider" value={providerId} onChange={(e) => onProvider(e.target.value)}>
            <option value="">{L.noProvider}</option>
            {lookups.providers.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </NativeSelect>
        </Field>
        <Field label={L.category} htmlFor="category">
          <NativeSelect id="category" name="category" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            <option value="">{L.noCategory}</option>
            {lookups.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </NativeSelect>
        </Field>
        <Field label={L.person} htmlFor="person" error={err?.person}>
          <NativeSelect id="person" name="person" defaultValue={account?.person ? String(account.person.id) : defaults.person ?? ""}>
            <option value="">{L.unknownOption}</option>
            {lookups.persons.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </NativeSelect>
        </Field>
        <Field label={L.accountStatus} htmlFor="accountStatus">
          <NativeSelect id="accountStatus" name="accountStatus" defaultValue={account?.accountStatus ?? "active"}>
            <option value="">{L.notSet}</option>
            {ACCOUNT_STATUS.map((s) => <option key={s} value={s}>{optionLabel(t, "accountStatus", s)}</option>)}
          </NativeSelect>
        </Field>
      </Section>

      <Section icon={UserRound} title={L.sectionLogin} description={L.sectionLoginDescription}>
        <Field label={L.loginEmail} htmlFor="loginEmail" error={err?.loginEmail}>
          <Input id="loginEmail" name="loginEmail" type="email" defaultValue={account?.loginEmail} placeholder="name@example.com" autoComplete="off" aria-invalid={!!err?.loginEmail} />
        </Field>
        <Field label={L.username} htmlFor="username" error={err?.username}>
          <Input id="username" name="username" defaultValue={account?.username} autoComplete="off" />
        </Field>
        <Field label={L.loginUrl} htmlFor="loginUrl" error={err?.loginUrl} hint={provider?.loginUrl ? L.loginUrlFromProvider(provider.loginUrl) : undefined} className="sm:col-span-2">
          <Input id="loginUrl" name="loginUrl" defaultValue={account?.loginUrl} placeholder={provider?.loginUrl || "https://…"} aria-invalid={!!err?.loginUrl} />
        </Field>
        <Field label={L.customerNumber} htmlFor="customerNumber" error={err?.customerNumber} className="sm:col-span-2">
          <Input id="customerNumber" name="customerNumber" defaultValue={account?.customerNumber} autoComplete="off" />
        </Field>
      </Section>

      <Section icon={LockKeyhole} title={L.sectionSecrets} description={L.sectionSecretsDescription}>
        <SecretEditor editor={editor} hadSecret={!!account?.hasSecret} />
      </Section>

      <Section icon={ShieldCheck} title={L.sectionSecurity} description={L.sectionSecurityDescription}>
        <Field label={L.passwordStatus} htmlFor="passwordStatus">
          <NativeSelect id="passwordStatus" name="passwordStatus" defaultValue={account?.passwordStatus ?? ""}>
            <option value="">{L.unknownOption}</option>
            {PASSWORD_STATUS.map((s) => <option key={s} value={s}>{optionLabel(t, "passwordStatus", s)}</option>)}
          </NativeSelect>
        </Field>
        <Field label={L.twoFactorStatus} htmlFor="twoFactorStatus">
          <NativeSelect id="twoFactorStatus" name="twoFactorStatus" defaultValue={account?.twoFactorStatus ?? ""}>
            <option value="">{L.notSet}</option>
            {TWO_FACTOR_STATUS.map((s) => <option key={s} value={s}>{optionLabel(t, "twoFactorStatus", s)}</option>)}
          </NativeSelect>
        </Field>
        <Field label={L.passwordManagerRef} htmlFor="passwordManagerRef" error={err?.passwordManagerRef} className="sm:col-span-2" hint={L.passwordManagerRefHint}>
          <Input id="passwordManagerRef" name="passwordManagerRef" defaultValue={account?.passwordManagerRef} autoComplete="off" />
        </Field>
        <div className="flex items-start gap-2 rounded-lg border border-primary/20 bg-primary/5 p-3 text-xs text-muted-foreground sm:col-span-2">
          <Info className="mt-0.5 size-3.5 shrink-0 text-primary" />
          {L.vaultStatusInfo}
        </div>
      </Section>

      <Section icon={LifeBuoy} title={L.sectionRecovery} description={L.sectionRecoveryDescription}>
        <Field label={L.recovery} htmlFor="recovery" error={err?.recovery} className="sm:col-span-2" hint={L.recoveryHint}>
          <Textarea id="recovery" name="recovery" defaultValue={account?.recovery} rows={3} />
        </Field>
      </Section>

      <Section icon={StickyNote} title={L.sectionNotes} description={L.sectionNotesDescription}>
        <Field label={L.notes} htmlFor="notes" error={err?.notes} className="sm:col-span-2">
          <Textarea id="notes" name="notes" defaultValue={account?.notes} rows={4} />
        </Field>
      </Section>

      <div className="sticky bottom-0 z-10 -mx-1 flex items-center justify-end gap-2 border-t bg-background/85 px-1 py-3 backdrop-blur">
        {formError ? <p className="mr-auto text-sm text-destructive">{formError.message}</p> : null}
        <Button asChild variant="ghost"><Link to={account ? `/accounts/${account.id}` : "/accounts"}>{t.common.cancel}</Link></Button>
        <Button type="submit" disabled={pending}>
          {pending ? <Loader2 className="animate-spin" /> : <Save />}
          {account ? t.common.save : L.create}
        </Button>
      </div>
    </form>
  );
}
