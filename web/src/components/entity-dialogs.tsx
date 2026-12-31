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
import { PROVIDER_CATALOG, findCatalogByName, matchCategory } from "@/lib/catalog/providers";
import { useT } from "@/lib/i18n/client";

type SaveFn = (prev: unknown, fd: FormData) => Promise<ActionResult<{ id: number }>>;

function useSave(fn: SaveFn, onDone: (id?: number) => void) {
  const [state, action, pending] = useActionState<ActionResult<{ id: number }> | null, FormData>(fn, null);
  const t = useT();
  useEffect(() => {
    if (!state) return;
    if (state.ok) {
      toast.success(state.message ?? t.shell.dialogs.saved);
      onDone(state.data?.id);
    } else toast.error(state.error);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);
  return { state, action, pending, err: state && !state.ok ? state.fieldErrors : undefined };
}

function DeleteButton({ label, description, onDelete, onDone }: { label: string; description: string; onDelete: () => Promise<ActionResult>; onDone: () => void }) {
  const router = useRouter();
  const t = useT();
  return (
    <ConfirmDialog
      trigger={<Button type="button" variant="ghost" className="mr-auto text-destructive"><Trash2 />{t.common.delete}</Button>}
      title={t.shell.dialogs.deleteTitle(label)}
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
  const t = useT();
  return (
    <div className="flex items-center gap-4">
      <EntityAvatar name={fallbackName || "?"} src={remove ? null : preview} size="lg" shape={shape} />
      <div className="grid gap-1.5">
        <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-primary hover:underline">
          <Upload className="size-4" />
          {t.shell.dialogs.upload(label)}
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
          <button type="button" className="text-left text-xs text-muted-foreground hover:text-destructive" onClick={() => setRemove(true)}>{t.shell.dialogs.remove}</button>
        ) : <span className="text-xs text-muted-foreground">{t.shell.dialogs.imageHint}</span>}
        {remove ? <input type="hidden" name={`${name}__remove`} value="1" /> : null}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ Person
export function PersonDialog({ person, avatarUrl, open, onOpenChange }: { person?: Person; avatarUrl?: string | null; open: boolean; onOpenChange: (o: boolean) => void }) {
  const router = useRouter();
  const t = useT();
  const d = t.people.dialog;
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
          <DialogTitle>{person ? d.editTitle : d.newTitle}</DialogTitle>
          <DialogDescription>{d.description}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submitWithoutReset(action)} className="grid gap-4">
          <ImageInput name="avatar" current={avatarUrl} label={d.avatar} fallbackName={name} shape="circle" />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t.shell.dialogs.name} htmlFor="p-name" error={err?.name}>
              <Input id="p-name" name="name" value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
            </Field>
            <Field label={d.relation} htmlFor="p-rel" hint={d.relationHint}>
              <Input id="p-rel" name="relation" defaultValue={person?.relation} />
            </Field>
          </div>
          <Field label={d.emails} htmlFor="p-mail" error={err?.emails} hint={d.emailsHint}>
            <Textarea id="p-mail" name="emails" defaultValue={person?.emails.join("\n")} rows={3} />
          </Field>
          <Field label={d.phone} htmlFor="p-phone" error={err?.phone}>
            <Input id="p-phone" name="phone" type="tel" defaultValue={person?.phone} />
          </Field>
          <Field label={t.shell.dialogs.notes} htmlFor="p-notes">
            <Textarea id="p-notes" name="notes" defaultValue={person?.notes} rows={3} />
          </Field>
          <DialogFooter>
            {person ? (
              <DeleteButton label={d.deleteLabel} description={d.deleteDescription(person.name, person.accountIds.length)} onDelete={() => deletePerson(person.id)} onDone={() => onOpenChange(false)} />
            ) : null}
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>{t.common.cancel}</Button>
            <Button type="submit" disabled={pending}>{pending ? <Loader2 className="animate-spin" /> : null}{t.common.save}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ----------------------------------------------------------------- Category
export function CategoryDialog({ category, open, onOpenChange }: { category?: Category; open: boolean; onOpenChange: (o: boolean) => void }) {
  const router = useRouter();
  const t = useT();
  const d = t.categories.dialog;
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
          <DialogTitle>{category ? d.editTitle : d.newTitle}</DialogTitle>
        </DialogHeader>
        <form onSubmit={submitWithoutReset(action)} className="grid gap-4">
          <div className="flex items-end gap-3">
            <CategoryIcon icon={icon} color={color} size="lg" />
            <Field label={t.shell.dialogs.name} htmlFor="c-name" error={err?.name} className="flex-1">
              <Input id="c-name" name="name" defaultValue={category?.name} required autoFocus />
            </Field>
          </div>
          <Field label={t.shell.dialogs.description} htmlFor="c-desc">
            <Textarea id="c-desc" name="description" defaultValue={category?.description} rows={2} />
          </Field>
          <input type="hidden" name="icon" value={icon} />
          <input type="hidden" name="color" value={color} />
          <div className="grid gap-1.5">
            <span className="text-[13px] font-medium">{d.icon}</span>
            <div className="grid grid-cols-8 gap-1.5">
              {Object.entries(CATEGORY_ICONS).map(([k, I]) => (
                <button key={k} type="button" onClick={() => setIcon(k)} aria-label={k} className={cn("grid aspect-square place-items-center rounded-lg border text-muted-foreground transition hover:text-foreground", icon === k && "border-primary bg-primary/10 text-primary")}>
                  <I className="size-4" />
                </button>
              ))}
            </div>
          </div>
          <div className="grid gap-1.5">
            <span className="text-[13px] font-medium">{d.color}</span>
            <div className="flex flex-wrap gap-2">
              {Object.entries(CATEGORY_COLORS).map(([k, c]) => (
                <button key={k} type="button" onClick={() => setColor(k)} aria-label={k} className={cn("size-7 rounded-full border-2 border-transparent transition", color === k && "border-foreground")} style={{ background: c }} />
              ))}
            </div>
          </div>
          <DialogFooter>
            {category ? <DeleteButton label={d.deleteLabel} description={d.deleteDescription} onDelete={() => deleteCategory(category.id)} onDone={() => onOpenChange(false)} /> : null}
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>{t.common.cancel}</Button>
            <Button type="submit" disabled={pending}>{pending ? <Loader2 className="animate-spin" /> : null}{t.common.save}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ----------------------------------------------------------------- Provider
export function ProviderDialog({
  provider, logoUrl, categories, open, onOpenChange,
}: { provider?: Provider; logoUrl?: string | null; categories: { id: number; name: string }[]; open: boolean; onOpenChange: (o: boolean) => void }) {
  const router = useRouter();
  const t = useT();
  const d = t.providers.dialog;
  const [name, setName] = useState(provider?.name ?? "");
  const [website, setWebsite] = useState(provider?.website ?? "");
  const [loginUrl, setLoginUrl] = useState(provider?.loginUrl ?? "");
  const [category, setCategory] = useState(provider?.category ? String(provider.category.id) : "");
  const onName = (v: string) => {
    setName(v);
    // Catalogue: suggest website, login URL and category as long as the fields are empty
    const c = findCatalogByName(v);
    if (!c) return;
    if (!website) setWebsite(c.website);
    if (!loginUrl && c.loginUrl) setLoginUrl(c.loginUrl);
    const cat = matchCategory(categories, c.category);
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
          <DialogTitle>{provider ? d.editTitle : d.newTitle}</DialogTitle>
          <DialogDescription>{d.description}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submitWithoutReset(action)} className="grid gap-4">
          <ImageInput name="logo" current={logoUrl} label={d.logo} fallbackName={name} shape="square" />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t.shell.dialogs.name} htmlFor="v-name" error={err?.name}>
              <Input id="v-name" name="name" value={name} onChange={(e) => onName(e.target.value)} required autoFocus list="provider-catalog" autoComplete="off" />
              <datalist id="provider-catalog">
                {PROVIDER_CATALOG.map((c) => <option key={c.name} value={c.name} />)}
              </datalist>
            </Field>
            <Field label={d.category} htmlFor="v-cat">
              <NativeSelect id="v-cat" name="category" value={category} onChange={(e) => setCategory(e.target.value)}>
                <option value="">{d.noCategory}</option>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </NativeSelect>
            </Field>
            <Field label={d.website} htmlFor="v-web" error={err?.website}>
              <Input id="v-web" name="website" value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="https://…" />
            </Field>
            <Field label={d.loginUrl} htmlFor="v-login" error={err?.loginUrl} hint={d.loginUrlHint}>
              <Input id="v-login" name="loginUrl" value={loginUrl} onChange={(e) => setLoginUrl(e.target.value)} placeholder="https://…/login" />
            </Field>
          </div>
          <Field label={t.shell.dialogs.description} htmlFor="v-desc">
            <Textarea id="v-desc" name="description" defaultValue={provider?.description} rows={2} />
          </Field>
          <Field label={t.shell.dialogs.notes} htmlFor="v-notes" hint={d.notesHint}>
            <Textarea id="v-notes" name="notes" defaultValue={provider?.notes} rows={2} />
          </Field>
          <DialogFooter>
            {provider ? <DeleteButton label={d.deleteLabel} description={d.deleteDescription(provider.accountIds.length)} onDelete={() => deleteProvider(provider.id)} onDone={() => onOpenChange(false)} /> : null}
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>{t.common.cancel}</Button>
            <Button type="submit" disabled={pending}>{pending ? <Loader2 className="animate-spin" /> : null}{t.common.save}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
