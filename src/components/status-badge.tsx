import { CircleCheck, CircleDashed, CircleAlert, Lock, LockKeyhole, KeyRound, ShieldCheck, ShieldOff, ShieldQuestion, Eye, Ban, Vault, RotateCcw } from "lucide-react";
import { Badge } from "@/components/ui/badge";

type Tone = "neutral" | "success" | "warning" | "danger" | "info" | "muted";

const ACCOUNT: Record<string, [Tone, React.ElementType]> = {
  Aktiv: ["success", CircleCheck],
  Inaktiv: ["muted", CircleDashed],
  Gesperrt: ["danger", Ban],
  Unbekannt: ["neutral", CircleAlert],
  "Wird überprüft": ["warning", Eye],
};
const PASSWORD: Record<string, [Tone, React.ElementType]> = {
  Bekannt: ["success", KeyRound],
  Unbekannt: ["danger", CircleAlert],
  "Muss zurückgesetzt werden": ["warning", RotateCcw],
  "Im Passwortmanager gespeichert": ["info", Vault],
  "Im Tresor gespeichert": ["success", LockKeyhole],
};
const TWOFA: Record<string, [Tone, React.ElementType]> = {
  Aktiv: ["success", ShieldCheck],
  Inaktiv: ["warning", ShieldOff],
  Unbekannt: ["muted", ShieldQuestion],
};

function Generic({ map, value, prefix, empty = "–" }: { map: Record<string, [Tone, React.ElementType]>; value: string | null; prefix?: string; empty?: string }) {
  if (!value) return <Badge tone="muted">{empty}</Badge>;
  const [tone, Icon] = map[value] ?? ["neutral", Lock];
  return (
    <Badge tone={tone}>
      <Icon />
      {prefix}
      {value}
    </Badge>
  );
}

export const AccountStatusBadge = ({ value }: { value: string | null }) => <Generic map={ACCOUNT} value={value} />;
export const PasswordStatusBadge = ({ value, short }: { value: string | null; short?: boolean }) => (
  <Generic map={PASSWORD} value={short && value === "Im Passwortmanager gespeichert" ? "Passwortmanager" : short && value === "Im Tresor gespeichert" ? "Tresor" : value} empty="Unbekannt" />
);
export const TwoFactorBadge = ({ value }: { value: string | null }) => <Generic map={TWOFA} value={value} prefix="2FA " empty="2FA ?" />;

// Kurzform-Mapping für die gekürzte Passwortmanager-Anzeige
PASSWORD["Passwortmanager"] = PASSWORD["Im Passwortmanager gespeichert"];
PASSWORD["Tresor"] = PASSWORD["Im Tresor gespeichert"];
