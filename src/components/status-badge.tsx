"use client";

import { CircleCheck, CircleDashed, CircleAlert, Lock, LockKeyhole, KeyRound, ShieldCheck, ShieldOff, ShieldQuestion, Eye, Ban, Vault, RotateCcw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { useT } from "@/lib/i18n/client";
import { optionLabel } from "@/lib/i18n/dictionary";

type Tone = "neutral" | "success" | "warning" | "danger" | "info" | "muted";
type Style = Record<string, [Tone, React.ElementType]>;

// Keyed by the language-neutral option keys from src/lib/options.ts
const ACCOUNT: Style = {
  active: ["success", CircleCheck],
  inactive: ["muted", CircleDashed],
  locked: ["danger", Ban],
  unknown: ["neutral", CircleAlert],
  review: ["warning", Eye],
};
const PASSWORD: Style = {
  known: ["success", KeyRound],
  unknown: ["danger", CircleAlert],
  reset: ["warning", RotateCcw],
  manager: ["info", Vault],
  vault: ["success", LockKeyhole],
};
const TWOFA: Style = {
  active: ["success", ShieldCheck],
  inactive: ["warning", ShieldOff],
  unknown: ["muted", ShieldQuestion],
};

function Generic({ styles, value, label, empty }: { styles: Style; value: string | null; label: string; empty: string }) {
  if (!value) return <Badge tone="muted">{empty}</Badge>;
  const [tone, Icon] = styles[value] ?? ["neutral", Lock];
  return (
    <Badge tone={tone}>
      <Icon />
      {label}
    </Badge>
  );
}

export function AccountStatusBadge({ value }: { value: string | null }) {
  const t = useT();
  return <Generic styles={ACCOUNT} value={value} label={optionLabel(t, "accountStatus", value)} empty="–" />;
}

export function PasswordStatusBadge({ value, short }: { value: string | null; short?: boolean }) {
  const t = useT();
  return (
    <Generic
      styles={PASSWORD}
      value={value}
      label={optionLabel(t, short ? "passwordStatusShort" : "passwordStatus", value)}
      empty={t.options.passwordStatus.unknown}
    />
  );
}

export function TwoFactorBadge({ value }: { value: string | null }) {
  const t = useT();
  return <Generic styles={TWOFA} value={value} label={`2FA ${optionLabel(t, "twoFactorStatus", value)}`} empty="2FA ?" />;
}
