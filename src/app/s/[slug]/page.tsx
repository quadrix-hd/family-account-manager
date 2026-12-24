import type { Metadata } from "next";
import { ShieldCheck } from "lucide-react";
import { ShareView } from "./share-view";
import { timingSafeEqual } from "node:crypto";
import { getShareRaw } from "@/lib/baserow/repository";
import { parseShareSlug } from "@/lib/domain/share";
import { hit } from "@/lib/auth/rate-limit";
import { clientIp } from "@/lib/auth/session";
import { getT } from "@/lib/i18n/server";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return {
    title: t.publicShare.metaTitle,
    robots: { index: false, follow: false, nocache: true },
    // No preview content for messengers
    openGraph: { title: t.publicShare.metaTitle, description: t.publicShare.metaDescription },
  };
}

/**
 * PUBLIC page. On load it only shows WHETHER the link is valid – without counting a view.
 * Only clicking "Show" fetches the ciphertext (POST /api/share/open).
 */
export default async function SharePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const p = parseShareSlug(slug);
  const t = await getT();
  let state: { valid: boolean; hasPassphrase: boolean; expiresAt: string | null; remaining: number | null } = {
    valid: false, hasPassphrase: false, expiresAt: null, remaining: null,
  };
  const allowed = hit(`sharepage:${await clientIp()}`, 120);
  if (p && allowed) {
    try {
      const raw = await getShareRaw(p.id);
      const ok = raw && raw.share.token.length === p.token.length && timingSafeEqual(Buffer.from(raw.share.token), Buffer.from(p.token));
      if (raw && ok && raw.share.active && raw.ciphertext)
        state = {
          valid: true,
          hasPassphrase: !!raw.passSalt,
          expiresAt: raw.share.expiresAt,
          remaining: raw.share.maxViews === null ? null : raw.share.maxViews - raw.share.views,
        };
    } catch {
      /* invalid */
    }
  }
  return (
    <div className="relative grid min-h-dvh place-items-center overflow-clip px-4 py-10">
      <div className="pointer-events-none absolute inset-0 bg-grid opacity-60" />
      <div className="pointer-events-none absolute -top-48 left-1/2 h-[420px] w-[680px] -translate-x-1/2 rounded-full bg-primary/15 blur-[120px]" />
      <div className="relative w-full max-w-md animate-slide-up">
        <div className="mb-6 flex items-center justify-center gap-2.5 text-sm text-muted-foreground">
          <span className="grid size-8 place-items-center rounded-lg bg-gradient-to-br from-primary to-[oklch(0.6_0.2_310)] text-white">
            <ShieldCheck className="size-4" />
          </span>
          {process.env.APP_NAME || "Family Accounts"}
        </div>
        <ShareView slug={slug} {...state} />
        <p className="mt-6 text-center text-xs leading-relaxed text-muted-foreground">
          {t.publicShare.footer}
        </p>
      </div>
    </div>
  );
}
