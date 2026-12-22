/* eslint-disable @next/next/no-img-element */
import { cn, hueFromString, initials } from "@/lib/utils";

/** Avatar für Personen & Anbieter: Bild (über authentifizierten Proxy) oder Initialen mit stabiler Farbe. */
export function EntityAvatar({
  name,
  src,
  size = "md",
  shape = "circle",
  className,
}: {
  name: string;
  src?: string | null;
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  shape?: "circle" | "square";
  className?: string;
}) {
  const dims = { xs: "size-5 text-[9px]", sm: "size-7 text-[11px]", md: "size-9 text-xs", lg: "size-12 text-sm", xl: "size-16 text-lg" }[size];
  const radius = shape === "circle" ? "rounded-full" : size === "xs" || size === "sm" ? "rounded-md" : "rounded-xl";
  const hue = hueFromString(name || "?");
  if (src)
    return (
      <img
        src={src}
        alt=""
        loading="lazy"
        className={cn("shrink-0 border object-cover bg-muted", dims, radius, className)}
      />
    );
  return (
    <span
      aria-hidden
      className={cn(
        "inline-grid shrink-0 place-items-center border font-semibold tracking-tight select-none",
        // Farben über CSS-Variable --h: kräftig im Light Mode, gedeckt im Dark Mode
        "border-[oklch(0.6_0.12_var(--h)/0.3)] bg-[linear-gradient(135deg,oklch(0.9_0.06_var(--h)),oklch(0.85_0.07_var(--h2)))] text-[oklch(0.42_0.14_var(--h))]",
        "dark:bg-[linear-gradient(135deg,oklch(0.42_0.12_var(--h)/0.55),oklch(0.3_0.08_var(--h2)/0.55))] dark:text-[oklch(0.82_0.1_var(--h))]",
        dims,
        radius,
        className,
      )}
      style={{ "--h": hue, "--h2": (hue + 40) % 360 } as React.CSSProperties}
    >
      {initials(name)}
    </span>
  );
}
