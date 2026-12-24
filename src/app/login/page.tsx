import type { Metadata } from "next";
import { ShieldCheck } from "lucide-react";
import { LoginForm } from "./login-form";
import { readAuthEnv } from "@/lib/env";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session";
import { getT } from "@/lib/i18n/server";
import { LanguageSwitcher } from "@/components/language-switcher";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t.auth.title };
}
export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  if (await getSession()) redirect("/");
  const auth = readAuthEnv();
  const t = await getT();
  return (
    <div className="relative grid min-h-dvh place-items-center overflow-clip px-4">
      <div className="pointer-events-none absolute inset-0 bg-grid opacity-70" />
      <LanguageSwitcher className="absolute top-4 right-4 z-10" />
      <div className="pointer-events-none absolute -top-40 left-1/2 h-[480px] w-[720px] -translate-x-1/2 rounded-full bg-primary/15 blur-[120px]" />
      <div className="relative w-full max-w-sm animate-slide-up">
        <div className="mb-8 flex flex-col items-center text-center">
          <span className="grid size-12 place-items-center rounded-2xl bg-gradient-to-br from-primary to-[oklch(0.6_0.2_310)] text-white shadow-lg shadow-primary/30">
            <ShieldCheck className="size-6" />
          </span>
          <h1 className="mt-5 text-xl font-semibold tracking-tight">{process.env.APP_NAME || "Family Accounts"}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{t.auth.subtitle}</p>
        </div>
        <div className="rounded-xl border bg-card/80 p-6 shadow-xl shadow-black/5 backdrop-blur">
          {auth.ok ? (
            <LoginForm next={next ?? "/"} />
          ) : (
            <div className="text-sm">
              <p className="font-medium text-warning">{t.auth.notConfigured}</p>
              <p className="mt-2 text-muted-foreground">
                {t.auth.setupSet}<code className="font-mono">ADMIN_PASSWORD_HASH</code>{t.auth.setupAnd}<code className="font-mono">SESSION_SECRET</code>
                {t.auth.setupIn}
              </p>
              <pre className="mt-3 overflow-x-auto rounded-md bg-muted p-3 font-mono text-xs">docker compose run --rm dashboard node scripts/hash-password.mjs</pre>
            </div>
          )}
        </div>
        <p className="mt-6 text-center text-xs text-muted-foreground">{t.auth.footer}</p>
      </div>
    </div>
  );
}
