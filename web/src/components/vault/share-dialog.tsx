import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Check, Copy, Link2, Loader2, Share2, ShieldCheck, TriangleAlert } from "lucide-react";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/errors";
import { shareLink } from "@/lib/domain/share";
import { encryptShare, type AccountSecret, type SharePayload } from "@/lib/crypto/vault";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Field, Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/misc";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/client";

export type ShareSource = {
  accountId: number;
  title: string;
  provider?: string;
  loginUrl?: string;
  username?: string;
  email?: string;
};

type FieldKey = "loginUrl" | "username" | "email" | "password" | "totp" | "note";
const FIELD_KEYS: FieldKey[] = ["loginUrl", "username", "email", "password", "totp", "note"];

// Labels come from t.vault.expiry[`h${h}`]
const EXPIRY = [1, 24, 72, 168] as const;

export function ShareDialog({
  source, secret, publicUrl, open, onOpenChange, onCreated,
}: {
  source: ShareSource;
  secret: AccountSecret | null;
  publicUrl: string;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  /** called after a link was created (e.g. to refresh the active-share counter) */
  onCreated?: () => void;
}) {
  const t = useT();
  const V = t.vault;
  const expiryLabel = (h: number) => (V.expiry as Record<string, string>)[`h${h}`];
  const available: Record<FieldKey, string | undefined> = {
    loginUrl: source.loginUrl,
    username: source.username,
    email: source.email,
    password: secret?.password,
    totp: secret?.totp,
    note: secret?.note,
  };
  const [fields, setFields] = useState<Record<FieldKey, boolean>>({
    loginUrl: !!source.loginUrl, username: !!source.username, email: !!source.email, password: !!secret?.password, totp: false, note: false,
  });
  const [expiry, setExpiry] = useState(24);
  const [views, setViews] = useState("1");
  const [passphrase, setPassphrase] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reset dialog
      setLink("");
      setPassphrase("");
    }
  }, [open]);

  const selected = (Object.keys(fields) as FieldKey[]).filter((k) => fields[k] && available[k]);

  const create = async () => {
    setBusy(true);
    try {
      const payload: SharePayload = { title: source.title, provider: source.provider, message: message.trim() || undefined };
      for (const k of selected) payload[k] = available[k];
      const enc = await encryptShare(payload, passphrase || undefined);
      const r = await api.createShare({
        ciphertext: enc.ciphertext,
        passSalt: enc.passSalt,
        label: source.title,
        accountId: source.accountId,
        expiresAt: new Date(Date.now() + expiry * 3600_000).toISOString(),
        maxViews: views === "0" ? null : Number(views),
      });
      setLink(shareLink(publicUrl || window.location.origin, r.id, r.token, enc.fragment));
      onCreated?.();
    } catch (e) {
      toast.error(errorMessage(t, e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <div className="mb-2 grid size-10 place-items-center rounded-xl bg-primary/10 text-primary"><Link2 className="size-5" /></div>
          <DialogTitle>{V.shareTitle}</DialogTitle>
          <DialogDescription>{V.shareDescription}</DialogDescription>
        </DialogHeader>

        {!link ? (
          <div className="grid gap-4">
            <div className="grid gap-2 rounded-lg border bg-background/40 p-3">
              <span className="text-[13px] font-medium">{V.content}</span>
              {FIELD_KEYS.map((k) => (
                <label key={k} className={cn("flex items-center gap-2.5 text-sm", !available[k] && "opacity-40")}>
                  <Checkbox checked={fields[k] && !!available[k]} disabled={!available[k]} onCheckedChange={(c) => setFields((f) => ({ ...f, [k]: !!c }))} />
                  <span className="flex-1">{V.fields[k]}</span>
                  <span className="max-w-40 truncate font-mono text-xs text-muted-foreground">
                    {!available[k] ? V.notStored : k === "password" || k === "totp" || k === "note" ? "••••••" : available[k]}
                  </span>
                </label>
              ))}
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={V.validFor} htmlFor="share-expiry">
                <NativeSelect id="share-expiry" value={expiry} onChange={(e) => setExpiry(Number(e.target.value))}>
                  {EXPIRY.map((h) => <option key={h} value={h}>{expiryLabel(h)}</option>)}
                </NativeSelect>
              </Field>
              <Field label={V.maxViews} htmlFor="share-views">
                <NativeSelect id="share-views" value={views} onChange={(e) => setViews(e.target.value)}>
                  <option value="1">{V.views1}</option>
                  <option value="3">3×</option>
                  <option value="10">10×</option>
                  <option value="0">{V.viewsUnlimited}</option>
                </NativeSelect>
              </Field>
            </div>
            <Field label={V.passphraseOptional} htmlFor="share-pass" hint={V.passphraseHint}>
              <Input id="share-pass" type="text" value={passphrase} onChange={(e) => setPassphrase(e.target.value)} autoComplete="off" spellCheck={false} />
            </Field>
            <Field label={V.messageOptional} htmlFor="share-msg">
              <Textarea id="share-msg" value={message} onChange={(e) => setMessage(e.target.value)} rows={2} placeholder={V.messagePlaceholder} />
            </Field>
            <DialogFooter>
              <Button variant="ghost" onClick={() => onOpenChange(false)}>{t.common.cancel}</Button>
              <Button onClick={create} disabled={busy || selected.length === 0}>{busy ? <Loader2 className="animate-spin" /> : <Link2 />}{V.createLink}</Button>
            </DialogFooter>
          </div>
        ) : (
          <div className="grid gap-4">
            <div className="flex gap-2">
              <Input readOnly value={link} className="font-mono text-xs" onFocus={(e) => e.currentTarget.select()} aria-label={V.shareLink} />
              <Button
                onClick={async () => {
                  await navigator.clipboard.writeText(link).catch(() => toast.error(V.copyFailed));
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                }}
              >
                {copied ? <Check /> : <Copy />}{t.common.copy}
              </Button>
            </div>
            {typeof navigator !== "undefined" && "share" in navigator ? (
              <Button variant="outline" onClick={() => navigator.share({ title: V.shareTitlePrefix(source.title), url: link }).catch(() => undefined)}>
                <Share2 />{V.shareViaApp}
              </Button>
            ) : null}
            <div className="grid gap-1.5 rounded-lg border border-success/30 bg-success/5 p-3 text-[13px]">
              <span className="flex items-center gap-2 font-medium text-success"><ShieldCheck className="size-4" />{V.linkCreated}</span>
              <span className="text-muted-foreground">
                {V.linkSummary(expiryLabel(expiry) ?? "", views)}{" "}
                {V.revokeHint}
              </span>
            </div>
            {passphrase ? (
              <div className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/5 p-3 text-[13px]">
                <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" />
                <span>{V.passphraseWarnBefore}<b className="font-mono">{passphrase}</b>{V.passphraseWarnAfter}</span>
              </div>
            ) : null}
            <DialogFooter><Button onClick={() => onOpenChange(false)}>{t.common.done}</Button></DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
