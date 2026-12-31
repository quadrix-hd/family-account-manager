import { useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { toast } from "sonner";
import { Loader2, Trash2, Upload } from "lucide-react";
import type { Category, Person, Provider } from "@/lib/types";
import { api } from "@/lib/api";
import { useData } from "@/lib/data";
import { errorMessage, fieldErrors } from "@/lib/errors";
import { Button } from "./ui/button";
import { ConfirmDialog, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "./ui/dialog";
import { Field, Input, NativeSelect, Textarea } from "./ui/input";
import { CATEGORY_COLORS, CATEGORY_ICONS, CategoryIcon } from "./category-icon";
import { EntityAvatar } from "./entity-avatar";
import { cn } from "@/lib/utils";
import { PROVIDER_CATALOG, findCatalogByName, matchCategory } from "@/lib/catalog/providers";
import { useT } from "@/lib/i18n/client";
import type { Messages } from "@/lib/i18n/dictionary";

type FieldErrs = Record<string, string[]> | undefined;

const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];
const MAX_IMAGE = 5 * 1024 * 1024;

/** "emails.1" / "emails[1]" → "emails", so the error lands on the form field. */
function normalizeFields(f: FieldErrs): FieldErrs {
  if (!f) return f;
  const out: Record<string, string[]> = {};
  for (const [k, v] of Object.entries(f)) {
    const key = k.split(/[.[]/)[0];
    out[key] ??= v;
  }
  return out;
}

/** Shared submit logic: run → toast → refresh → done; field errors are shown inline. */
function useSubmit<T>(run: () => Promise<T>, success: (r: T) => string, onDone: (r: T) => void) {
  const t = useT();
  const { refresh } = useData();
  const [pending, setPending] = useState(false);
  const [err, setErr] = useState<FieldErrs>();
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPending(true);
    setErr(undefined);
    try {
      const r = await run();
      toast.success(success(r));
      await refresh();
      onDone(r);
    } catch (x) {
      setErr(normalizeFields(fieldErrors(t, x)));
      toast.error(errorMessage(t, x));
    } finally {
      setPending(false);
    }
  };
  return { submit, pending, err };
}

function DeleteButton({ label, description, onDelete, success, onDone }: { label: string; description: string; onDelete: () => Promise<unknown>; success: string; onDone: () => void }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { refresh } = useData();
  const t = useT();
  return (
    <ConfirmDialog
      trigger={<Button type="button" variant="ghost" className="mr-auto text-destructive"><Trash2 />{t.common.delete}</Button>}
      title={t.shell.dialogs.deleteTitle(label)}
      description={description}
      onConfirm={async () => {
        try {
          await onDelete();
          toast.success(success);
          onDone();
          // On a detail page (/people/12) go back to the list
          if (/\/\d+$/.test(pathname)) navigate(pathname.replace(/\/\d+$/, ""));
          await refresh();
        } catch (x) {
          toast.error(errorMessage(t, x));
        }
      }}
    />
  );
}

/** Image picker state: a new file, removal, or unchanged. Uploads on save via api.uploadMedia. */
type ImageState = { file: File | null; removed: boolean };

async function resolveImage(img: ImageState, currentId: string | undefined): Promise<string> {
  if (img.file) return (await api.uploadMedia(img.file)).id;
  if (img.removed) return "";
  return currentId ?? "";
}

function validateImage(t: Messages, f: File): string | null {
  if (!IMAGE_TYPES.includes(f.type)) return t.errors.image.wrongType;
  if (f.size > MAX_IMAGE) return t.errors.image.tooLarge;
  return null;
}

function ImageInput({
  current, label, fallbackName, shape, value, onChange,
}: { current?: string | null; label: string; fallbackName: string; shape: "circle" | "square"; value: ImageState; onChange: (v: ImageState) => void }) {
  const t = useT();
  const [preview, setPreview] = useState<string | null>(null);
  const shown = value.removed ? null : preview ?? current ?? null;
  return (
    <div className="flex items-center gap-4">
      <EntityAvatar name={fallbackName || "?"} src={shown} size="lg" shape={shape} />
      <div className="grid gap-1.5">
        <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-primary hover:underline">
          <Upload className="size-4" />
          {t.shell.dialogs.upload(label)}
          <input
            type="file"
            accept={IMAGE_TYPES.join(",")}
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              const problem = validateImage(t, f);
              if (problem) {
                toast.error(problem);
                return;
              }
              if (preview) URL.revokeObjectURL(preview);
              setPreview(URL.createObjectURL(f));
              onChange({ file: f, removed: false });
            }}
          />
        </label>
        {shown ? (
          <button
            type="button"
            className="text-left text-xs text-muted-foreground hover:text-destructive"
            onClick={() => {
              if (preview) URL.revokeObjectURL(preview);
              setPreview(null);
              onChange({ file: null, removed: true });
            }}
          >
            {t.shell.dialogs.remove}
          </button>
        ) : <span className="text-xs text-muted-foreground">{t.shell.dialogs.imageHint}</span>}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ Person
export function PersonDialog({ person, avatarUrl, open, onOpenChange }: { person?: Person; avatarUrl?: string | null; open: boolean; onOpenChange: (o: boolean) => void }) {
  const navigate = useNavigate();
  const t = useT();
  const d = t.people.dialog;
  const [name, setName] = useState(person?.name ?? "");
  const [relation, setRelation] = useState(person?.relation ?? "");
  const [emails, setEmails] = useState(person?.emails.join("\n") ?? "");
  const [phone, setPhone] = useState(person?.phone ?? "");
  const [notes, setNotes] = useState(person?.notes ?? "");
  const [img, setImg] = useState<ImageState>({ file: null, removed: false });
  const { submit, pending, err } = useSubmit(
    async () => {
      const input = {
        name: name.trim(),
        relation: relation.trim(),
        emails: emails.split(/[\n,;]+/).map((x) => x.trim()).filter(Boolean),
        phone: phone.trim(),
        notes,
        avatar: await resolveImage(img, person?.avatar?.id),
      };
      return person ? (await api.updatePerson(person.id, input)).person : (await api.createPerson(input)).person;
    },
    () => (person ? t.errors.actions.personSaved : t.errors.actions.personCreated),
    (p) => {
      onOpenChange(false);
      if (!person && p?.id) navigate(`/people/${p.id}`);
    },
  );
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{person ? d.editTitle : d.newTitle}</DialogTitle>
          <DialogDescription>{d.description}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-4">
          <ImageInput current={avatarUrl ?? person?.avatar?.url} label={d.avatar} fallbackName={name} shape="circle" value={img} onChange={setImg} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t.shell.dialogs.name} htmlFor="p-name" error={err?.name}>
              <Input id="p-name" value={name} onChange={(e) => setName(e.target.value)} required maxLength={200} autoFocus />
            </Field>
            <Field label={d.relation} htmlFor="p-rel" hint={d.relationHint} error={err?.relation}>
              <Input id="p-rel" value={relation} onChange={(e) => setRelation(e.target.value)} maxLength={100} />
            </Field>
          </div>
          <Field label={d.emails} htmlFor="p-mail" error={err?.emails} hint={d.emailsHint}>
            <Textarea id="p-mail" value={emails} onChange={(e) => setEmails(e.target.value)} rows={3} />
          </Field>
          <Field label={d.phone} htmlFor="p-phone" error={err?.phone}>
            <Input id="p-phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={50} />
          </Field>
          <Field label={t.shell.dialogs.notes} htmlFor="p-notes" error={err?.notes}>
            <Textarea id="p-notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} />
          </Field>
          <DialogFooter>
            {person ? (
              <DeleteButton
                label={d.deleteLabel}
                description={d.deleteDescription(person.name, person.accountIds.length)}
                onDelete={() => api.deletePerson(person.id)}
                success={t.errors.actions.personDeleted}
                onDone={() => onOpenChange(false)}
              />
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
  const t = useT();
  const d = t.categories.dialog;
  const [name, setName] = useState(category?.name ?? "");
  const [description, setDescription] = useState(category?.description ?? "");
  const [icon, setIcon] = useState(category?.icon || "folder");
  const [color, setColor] = useState(category?.color || "blue");
  const { submit, pending, err } = useSubmit(
    async () => {
      const input = { name: name.trim(), description, icon, color };
      return category ? api.updateCategory(category.id, input) : api.createCategory(input);
    },
    () => (category ? t.errors.actions.categorySaved : t.errors.actions.categoryCreated),
    () => onOpenChange(false),
  );
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{category ? d.editTitle : d.newTitle}</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-4">
          <div className="flex items-end gap-3">
            <CategoryIcon icon={icon} color={color} size="lg" />
            <Field label={t.shell.dialogs.name} htmlFor="c-name" error={err?.name} className="flex-1">
              <Input id="c-name" value={name} onChange={(e) => setName(e.target.value)} required maxLength={100} autoFocus />
            </Field>
          </div>
          <Field label={t.shell.dialogs.description} htmlFor="c-desc" error={err?.description}>
            <Textarea id="c-desc" value={description} onChange={(e) => setDescription(e.target.value)} rows={2} />
          </Field>
          <div className="grid gap-1.5">
            <span className="text-[13px] font-medium">{d.icon}</span>
            <div className="grid grid-cols-8 gap-1.5">
              {Object.entries(CATEGORY_ICONS).map(([k, I]) => (
                <button key={k} type="button" onClick={() => setIcon(k)} aria-label={k} aria-pressed={icon === k} className={cn("grid aspect-square place-items-center rounded-lg border text-muted-foreground transition hover:text-foreground", icon === k && "border-primary bg-primary/10 text-primary")}>
                  <I className="size-4" />
                </button>
              ))}
            </div>
          </div>
          <div className="grid gap-1.5">
            <span className="text-[13px] font-medium">{d.color}</span>
            <div className="flex flex-wrap gap-2">
              {Object.entries(CATEGORY_COLORS).map(([k, c]) => (
                <button key={k} type="button" onClick={() => setColor(k)} aria-label={k} aria-pressed={color === k} className={cn("size-7 rounded-full border-2 border-transparent transition", color === k && "border-foreground")} style={{ background: c }} />
              ))}
            </div>
          </div>
          <DialogFooter>
            {category ? (
              <DeleteButton
                label={d.deleteLabel}
                description={d.deleteDescription}
                onDelete={() => api.deleteCategory(category.id)}
                success={t.errors.actions.categoryDeleted}
                onDone={() => onOpenChange(false)}
              />
            ) : null}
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
  const t = useT();
  const d = t.providers.dialog;
  const [name, setName] = useState(provider?.name ?? "");
  const [website, setWebsite] = useState(provider?.website ?? "");
  const [loginUrl, setLoginUrl] = useState(provider?.loginUrl ?? "");
  const [category, setCategory] = useState(provider?.category ? String(provider.category.id) : "");
  const [description, setDescription] = useState(provider?.description ?? "");
  const [notes, setNotes] = useState(provider?.notes ?? "");
  const [img, setImg] = useState<ImageState>({ file: null, removed: false });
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
  const { submit, pending, err } = useSubmit(
    async () => {
      const input = {
        name: name.trim(),
        website: website.trim(),
        loginUrl: loginUrl.trim(),
        description,
        notes,
        categoryId: category ? Number(category) : null,
        logo: await resolveImage(img, provider?.logo?.id),
      };
      return provider ? api.updateProvider(provider.id, input) : api.createProvider(input);
    },
    () => (provider ? t.errors.actions.providerSaved : t.errors.actions.providerCreated),
    () => onOpenChange(false),
  );
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{provider ? d.editTitle : d.newTitle}</DialogTitle>
          <DialogDescription>{d.description}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-4">
          <ImageInput current={logoUrl ?? provider?.logo?.url} label={d.logo} fallbackName={name} shape="square" value={img} onChange={setImg} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t.shell.dialogs.name} htmlFor="v-name" error={err?.name}>
              <Input id="v-name" value={name} onChange={(e) => onName(e.target.value)} required maxLength={200} autoFocus list="provider-catalog" autoComplete="off" />
              <datalist id="provider-catalog">
                {PROVIDER_CATALOG.map((c) => <option key={c.name} value={c.name} />)}
              </datalist>
            </Field>
            <Field label={d.category} htmlFor="v-cat" error={err?.categoryId}>
              <NativeSelect id="v-cat" value={category} onChange={(e) => setCategory(e.target.value)}>
                <option value="">{d.noCategory}</option>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </NativeSelect>
            </Field>
            <Field label={d.website} htmlFor="v-web" error={err?.website}>
              <Input id="v-web" value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="https://…" inputMode="url" />
            </Field>
            <Field label={d.loginUrl} htmlFor="v-login" error={err?.loginUrl} hint={d.loginUrlHint}>
              <Input id="v-login" value={loginUrl} onChange={(e) => setLoginUrl(e.target.value)} placeholder="https://…/login" inputMode="url" />
            </Field>
          </div>
          <Field label={t.shell.dialogs.description} htmlFor="v-desc" error={err?.description}>
            <Textarea id="v-desc" value={description} onChange={(e) => setDescription(e.target.value)} rows={2} />
          </Field>
          <Field label={t.shell.dialogs.notes} htmlFor="v-notes" hint={d.notesHint} error={err?.notes}>
            <Textarea id="v-notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />
          </Field>
          <DialogFooter>
            {provider ? (
              <DeleteButton
                label={d.deleteLabel}
                description={d.deleteDescription(provider.accountIds.length)}
                onDelete={() => api.deleteProvider(provider.id)}
                success={t.errors.actions.providerDeleted}
                onDone={() => onOpenChange(false)}
              />
            ) : null}
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>{t.common.cancel}</Button>
            <Button type="submit" disabled={pending}>{pending ? <Loader2 className="animate-spin" /> : null}{t.common.save}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
