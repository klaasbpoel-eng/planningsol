import { Link, useLocation } from "react-router-dom";
import { CalendarDays, Factory, Home, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { openCommandPalette } from "@/lib/command-palette";

const BOTTOM_LINKS = [
  { id: "vandaag", path: "/", label: "Vandaag", icon: Home },
  { id: "productie", path: "/productie", label: "Productie", icon: Factory },
  { id: "kalender", path: "/kalender", label: "Kalender", icon: CalendarDays },
] as const;

export function MobileBottomNav() {
  const { pathname } = useLocation();

  return (
    <nav
      aria-label="Snelle mobiele navigatie"
      className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-border bg-card/95 backdrop-blur-md pb-safe print:hidden"
    >
      <div className="grid grid-cols-4 h-14">
        {BOTTOM_LINKS.map((item) => {
          const active = item.path === "/" ? pathname === "/" : pathname.startsWith(item.path);
          const Icon = item.icon;
          return (
            <Link
              key={item.id}
              to={item.path}
              aria-current={active ? "page" : undefined}
              className={cn(
                "relative flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium touch-manipulation transition-colors duration-150",
                active
                  ? "text-[#1c4a81] font-bold dark:text-[#f2ca48] after:absolute after:inset-x-4 after:top-0 after:h-[2.5px] after:bg-[#f2ca48]"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <span
                className={cn(
                  "flex items-center justify-center rounded-[3px] px-3 py-0.5 transition-colors duration-150",
                  active && "bg-[#1c4a81]/10 dark:bg-white/10"
                )}
              >
                <Icon className="h-4 w-4" />
              </span>
              <span>{item.label}</span>
            </Link>
          );
        })}

        <button
          type="button"
          onClick={openCommandPalette}
          className="flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-muted-foreground hover:text-foreground transition-colors"
        >
          <span className="flex items-center justify-center rounded-[3px] px-3 py-0.5">
            <Search className="h-4 w-4" />
          </span>
          <span>Zoeken</span>
        </button>
      </div>
    </nav>
  );
}
