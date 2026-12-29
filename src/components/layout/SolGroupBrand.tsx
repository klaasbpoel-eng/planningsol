import logoColorSvg from "@/assets/logo_100_anni.svg";
import logoWhiteSvg from "@/assets/logo_white_100_anni.svg";
import { cn } from "@/lib/utils";

interface SolGroupBrandProps {
  /** "adaptive" shows the official full-color SVG in light mode and the white SVG in dark mode; "white" always uses the white SVG (for #1c4a81 surfaces). */
  variant?: "adaptive" | "white";
  compact?: boolean;
  className?: string;
}

/**
 * Exact 1-op-1 SVG-logo van https://www.solgroup.com/en (`logo_100_anni.svg` & `logo-white-100-anni.svg`):
 * SOLGROUP — a breath of life | 100 (1927–2027).
 */
export function SolGroupBrand({
  variant = "adaptive",
  compact = false,
  className,
}: SolGroupBrandProps) {
  const sizeClass = compact
    ? "h-7 sm:h-8 w-auto"
    : "h-9 sm:h-10 w-auto";

  if (variant === "white") {
    return (
      <img
        src={logoWhiteSvg}
        alt="SOL Group — a breath of life"
        width={215}
        height={48}
        decoding="async"
        className={cn(sizeClass, "select-none shrink-0", className)}
      />
    );
  }

  return (
    <>
      <img
        src={logoColorSvg}
        alt="SOL Group — a breath of life"
        width={215}
        height={48}
        decoding="async"
        className={cn(sizeClass, "select-none shrink-0 dark:hidden", className)}
      />
      <img
        src={logoWhiteSvg}
        alt="SOL Group — a breath of life"
        width={215}
        height={48}
        decoding="async"
        className={cn(sizeClass, "hidden select-none shrink-0 dark:block", className)}
      />
    </>
  );
}
