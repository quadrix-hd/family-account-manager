"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";
import { toast } from "sonner";
import { Loader2, Trash2, Upload } from "lucide-react";
import { saveCategory, savePerson, saveProvider, deleteCategory, deletePerson, deleteProvider } from "@/app/actions/entities";
import type { ActionResult, Category, Person, Provider } from "@/lib/types";
import { Button } from "./ui/button";
import { submitWithoutReset } from "@/lib/form";
import { ConfirmDialog, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "./ui/dialog";
import { Field, Input, NativeSelect, Textarea } from "./ui/input";
import { CATEGORY_COLORS, CATEGORY_ICONS, CategoryIcon } from "./category-icon";
import { EntityAvatar } from "./entity-avatar";
import { cn } from "@/lib/utils";
import { PROVIDER_CATALOG, findCatalogByName } from "@/lib/catalog/providers";

type SaveFn = (prev: unknown, fd: FormData) => Promise<ActionResult<{ id: number }>>;

function useSave(fn: SaveFn, onDone: (id?: number) => void) {
  const [state, action, pending] = useActionState<ActionResult<{ id: number }> | null, FormData>(fn, null);
  useEffect(() => {
    if (!state) return;
    if (state.ok) {
      toast.success(state.message ?? "Gespeichert");
      onDone(state.data?.id);
    } else toast.error(state.error);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);
  return { state, action, pending, err: state && !state.ok ? state.fieldErrors : undefined };
}

function DeleteButton({ label, description, onDelete, onDone }: { label: string; description: string; onDelete: () => Promise<ActionResult>; onDone: () => void }) {
  const router = useRouter();
  return (
    <ConfirmDialog
      trigger={<Button type="button" variant="ghost" className="mr-auto text-destructive"><Trash2 />Löschen</Button>}
      title={`${label} löschen?`}
      description={description}
      onConfirm={async () => {
        const r = await onDelete();
        if (r.ok) {
          toast.success(r.message);
          onDone();
          router.push(location.pathname.replace(/\/\d+$/, ""));
          router.refresh();
        } else toast.error(r.error);
      }}
    />
  );
}

function ImageInput({ name, current, label, fallbackName, shape }: { name: string; current?: string | null; label: string; fallbackName: string; shape: "circle" | "square" }) {
  const [preview, setPreview] = useState<string | null>(current ?? null);
  const [remove, setRemove] = useState(false);
  return (
    <div className="flex items-center gap-4">
      <EntityAvatar name={fallbackName || "?"} src={remove ? null : preview} size="lg" shape={shape} />
      <div className="grid gap-1.5">
        <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-primary hover:underline">
          <Upload className="size-4" />
          {label} hochladen
          <input
            type="file"
            name={name}
            accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) {
                setPreview(URL.createObjectURL(f));
                setRemove(false);
              }
            }}
          />
        </label>
        {preview && !remove ? (
          <button type="button" className="text-left text-xs text-muted-foreground hover:text-destructive" onClick={() => setRemove(true)}>Entfernen</button>
        ) : <span className="text-xs text-muted-foreground">PNG/JPG/WebP, max. 5 MB</span>}
        {remove ? <input type="hidden" name={`${name}__remove`} value="1" /> : null}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ Person
export function PersonDialog({ person, avatarUrl, open, onOpenChange }: { person?: Person; avatarUrl?: string | null; open: boolean; onOpenChange: (o: boolean) => void }) {
  const router = useRouter();
  const [name, setName] = useState(person?.name ?? "");
  const { action, pending, err } = useSave(savePerson.bind(null, person?.id ?? null), (id) => {
    onOpenChange(false);
    if (!person && id) router.push(`/people/${id}`);
    router.refresh();
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{person ? "Familienmitglied bearbeiten" : "Neues Familienmitglied"}</DialogTitle>
          <DialogDescription>Personen, denen Accounts zugeordnet werden.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submitWithoutReset(action)} className="grid gap-4">
          <ImageInput name="avatar" current={avatarUrl} label="Avatar" fallbackName={name} shape="circle" />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Name *" htmlFor="p-name" error={err?.name}>
              <Input id="p-name" name="name" value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
            </Field>
            <Field label="Beziehung" htmlFor="p-rel" hint="z. B. Mama, Papa, Oma">
              <Input id="p-rel" name="relation" defaultValue={person?.relation} />
            </Field>
          </div>
          <Field label="E-Mail-Adressen" htmlFor="p-mail" error={err?.emails} hint="Eine pro Zeile">
            <Textarea id="p-mail" name="emails" defaultValue={person?.emails.join("\n")} rows={3} />
          </Field>
          <Field label="Telefonnummer" htmlFor="p-phone" error={err?.phone}>
            <Input id="p-phone" name="phone" type="tel" defaultValue={person?.phone} />
          </Field>
          <Field label="Notizen" htmlFor="p-notes">
            <Textarea id="p-notes" name="notes" defaultValue={person?.notes} rows={3} />
          </Field>
          <DialogFooter>
            {person ? (
              <DeleteButton label="Person" description={`${person.name} wird gelöscht. Die ${person.accountIds.length} zugeordneten Accounts bleiben erhalten, sind dann aber ohne Inhaber.`} onDelete={() => deletePerson(person.id)} onDone={() => onOpenChange(false)} />
            ) : null}
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Abbrechen</Button>
            <Button type="submit" disabled={pending}>{pending ? <Loader2 className="animate-spin" /> : null}Speichern</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------- Kategorie
export function CategoryDialog({ category, open, onOpenChange }: { category?: Category; open: boolean; onOpenChange: (o: boolean) => void }) {
  const router = useRouter();
  const [icon, setIcon] = useState(category?.icon || "folder");
  const [color, setColor] = useState(category?.color || "blue");
  const { action, pending, err } = useSave(saveCategory.bind(null, category?.id ?? null), () => {
    onOpenChange(false);
    router.refresh();
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{category ? "Kategorie bearbeiten" : "Neue Kategorie"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={submitWithoutReset(action)} className="grid gap-4">
          <div className="flex items-end gap-3">
            <CategoryIcon icon={icon} color={color} size="lg" />
            <Field label="Name *" htmlFor="c-name" error={err?.name} className="flex-1">
              <Input id="c-name" name="name" defaultValue={category?.name} required autoFocus />
            </Field>
          </div>
          <Field label="Beschreibung" htmlFor="c-desc">
            <Textarea id="c-desc" name="description" defaultValue={category?.description} rows={2} />
          </Field>
          <input type="hidden" name="icon" value={icon} />
          <input type="hidden" name="color" value={color} />
          <div className="grid gap-1.5">
            <span className="text-[13px] font-medium">Icon</span>
            <div className="grid grid-cols-8 gap-1.5">
              {Object.entries(CATEGORY_ICONS).map(([k, I]) => (
                <button key={k} type="button" onClick={() => setIcon(k)} aria-label={k} className={cn("grid aspect-square place-items-center rounded-lg border text-muted-foreground transition hover:text-foreground", icon === k && "border-primary bg-primary/10 text-primary")}>
                  <I className="size-4" />
                </button>
              ))}
            </div>
          </div>
          <div className="grid gap-1.5">
            <span className="text-[13px] font-medium">Farbe</span>
            <div className="flex flex-wrap gap-2">
              {Object.entries(CATEGORY_COLORS).map(([k, c]) => (
                <button key={k} type="button" onClick={() => setColor(k)} aria-label={k} className={cn("size-7 rounded-full border-2 border-transparent transition", color === k && "border-foreground")} style={{ background: c }} />
              ))}
            </div>
          </div>
          <DialogFooter>
            {category ? <DeleteButton label="Kategorie" description="Accounts und Anbieter verlieren nur die Zuordnung." onDelete={() => deleteCategory(category.id)} onDone={() => onOpenChange(false)} /> : null}
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Abbrechen</Button>
            <Button type="submit" disabled={pending}>{pending ? <Loader2 className="animate-spin" /> : null}Speichern</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ----------------------------------------------------------------- Anbieter
export function ProviderDialog({
  provider, logoUrl, categories, open, onOpenChange,
}: { provider?: Provider; logoUrl?: string | null; categories: { id: number; name: string }[]; open: boolean; onOpenChange: (o: boolean) => void }) {
  const router = useRouter();
  const [name, setName] = useState(provider?.name ?? "");
  const [website, setWebsite] = useState(provider?.website ?? "");
  const [loginUrl, setLoginUrl] = useState(provider?.loginUrl ?? "");
  const [category, setCategory] = useState(provider?.category ? String(provider.category.id) : "");
  const onName = (v: string) => {
    setName(v);
    // Katalog: Website, Login-URL und Kategorie vorschlagen, solange die Felder leer sind
    const c = findCatalogByName(v);
    if (!c) return;
    if (!website) setWebsite(c.website);
    if (!loginUrl && c.loginUrl) setLoginUrl(c.loginUrl);
    const cat = categories.find((x) => x.name.toLowerCase() === c.category.toLowerCase());
    if (!category && cat) setCategory(String(cat.id));
  };
  const { action, pending, err } = useSave(saveProvider.bind(null, provider?.id ?? null), () => {
    onOpenChange(false);
    router.refresh();
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{provider ? "Anbieter bearbeiten" : "Neuer Anbieter"}</DialogTitle>
          <DialogDescription>Dienste wie Amazon, Telekom, Sparkasse …</DialogDescription>
        </DialogHeader>
        <form onSubmit={submitWithoutReset(action)} className="grid gap-4">
          <ImageInput name="logo" current={logoUrl} label="Logo" fallbackName={name} shape="square" />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Name *" htmlFor="v-name" error={err?.name}>
              <Input id="v-name" name="name" value={name} onChange={(e) => onName(e.target.value)} required autoFocus list="provider-catalog" autoComplete="off" />
              <datalist id="provider-catalog">
                {PROVIDER_CATALOG.map((c) => <option key={c.name} value={c.name} />)}
              </datalist>
            </Field>
            <Field label="Kategorie" htmlFor="v-cat">
              <NativeSelect id="v-cat" name="category" value={category} onChange={(e) => setCategory(e.target.value)}>
                <option value="">– keine –</option>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </NativeSelect>
            </Field>
            <Field label="Website" htmlFor="v-web" error={err?.website}>
              <Input id="v-web" name="website" value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="https://…" />
            </Field>
            <Field label="Login-URL" htmlFor="v-login" error={err?.loginUrl} hint="Standard für alle Accounts">
              <Input id="v-login" name="loginUrl" value={loginUrl} onChange={(e) => setLoginUrl(e.target.value)} placeholder="https://…/login" />
            </Field>
          </div>
          <Field label="Beschreibung" htmlFor="v-desc">
            <Textarea id="v-desc" name="description" defaultValue={provider?.description} rows={2} />
          </Field>
          <Field label="Notizen" htmlFor="v-notes" hint="z. B. Hotline, Kündigungsadresse">
            <Textarea id="v-notes" name="notes" defaultValue={provider?.notes} rows={2} />
          </Field>
          <DialogFooter>
            {provider ? <DeleteButton label="Anbieter" description={`${provider.accountIds.length} Accounts verlieren die Anbieter-Zuordnung.`} onDelete={() => deleteProvider(provider.id)} onDone={() => onOpenChange(false)} /> : null}
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Abbrechen</Button>
            <Button type="submit" disabled={pending}>{pending ? <Loader2 className="animate-spin" /> : null}Speichern</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
