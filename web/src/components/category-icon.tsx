import {
  Mail, ShoppingCart, Tv, Shield, Landmark, Building2, Smartphone, Wifi, House, Users, Gamepad2, Folder,
  Car, Plane, HeartPulse, GraduationCap, Briefcase, Cloud, Zap, Music, CreditCard, Newspaper, Baby, PawPrint,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

/** Curated icon selection for categories (value of the Baserow field "Icon"). */
export const CATEGORY_ICONS: Record<string, LucideIcon> = {
  mail: Mail, "shopping-cart": ShoppingCart, tv: Tv, shield: Shield, landmark: Landmark, "building-2": Building2,
  smartphone: Smartphone, wifi: Wifi, house: House, users: Users, "gamepad-2": Gamepad2, folder: Folder,
  car: Car, plane: Plane, "heart-pulse": HeartPulse, "graduation-cap": GraduationCap, briefcase: Briefcase,
  cloud: Cloud, zap: Zap, music: Music, "credit-card": CreditCard, newspaper: Newspaper, baby: Baby, "paw-print": PawPrint,
};

/** Accent colours (value of the "Color" field) */
export const CATEGORY_COLORS: Record<string, string> = {
  blue: "oklch(0.65 0.17 250)", sky: "oklch(0.72 0.13 230)", teal: "oklch(0.7 0.12 185)", emerald: "oklch(0.7 0.15 160)",
  lime: "oklch(0.78 0.18 130)", amber: "oklch(0.78 0.16 75)", orange: "oklch(0.72 0.18 50)", rose: "oklch(0.68 0.2 15)",
  pink: "oklch(0.72 0.17 350)", violet: "oklch(0.65 0.2 295)", indigo: "oklch(0.62 0.19 275)", slate: "oklch(0.65 0.03 260)",
  zinc: "oklch(0.62 0.01 270)",
};

export function categoryColor(color?: string) {
  return CATEGORY_COLORS[color ?? ""] ?? CATEGORY_COLORS.zinc;
}

export function CategoryIcon({ icon, color, className, size = "md" }: { icon?: string; color?: string; className?: string; size?: "sm" | "md" | "lg" }) {
  const Icon = CATEGORY_ICONS[icon ?? ""] ?? Folder;
  const c = categoryColor(color);
  const box = { sm: "size-6 rounded-md [&_svg]:size-3.5", md: "size-8 rounded-lg [&_svg]:size-4", lg: "size-11 rounded-xl [&_svg]:size-5" }[size];
  return (
    <span
      className={cn("inline-grid shrink-0 place-items-center border", box, className)}
      style={{ color: c, background: `color-mix(in oklch, ${c} 14%, transparent)`, borderColor: `color-mix(in oklch, ${c} 25%, transparent)` }}
    >
      <Icon />
    </span>
  );
}
